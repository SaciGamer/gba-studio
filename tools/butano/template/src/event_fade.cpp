/**
 * {{PROJECT_NAME}} - GBA Game
 * Author: {{AUTHOR}}
 * Version: {{VERSION}}
 * 
 * Built with GBA Studio engine for Butano
 */

#include "event_fade.h"
#include "graphics_manager.h"
#if GBA_STUDIO_FEATURE_HBE
#include "hbe_manager.h"
#endif

#include "bn_log.h"
#include "bn_core.h"
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
#include "bn_array.h"
#include "bn_inside_window.h"
#include "bn_memory.h"
#include "bn_optional.h"
#include "bn_rect_window.h"
#include "bn_rect_window_boundaries_hbe_ptr.h"
#include "bn_sprite_palette_item.h"
#include "bn_sprite_palette_ptr.h"
#include "bn_sprite_ptr.h"
#include "bn_sprite_shape_size.h"
#include "bn_sprite_tiles_ptr.h"
#include "bn_sprites.h"
#include "bn_tile.h"
#include "bn_vector.h"
#include "bn_window.h"
#endif
#include <algorithm>

Fade fade;

#if GBA_STUDIO_FEATURE_TRANSITION_MASK
namespace
{
    constexpr int mask_height = 160;
    constexpr int mask_levels = 256;
    constexpr int block_width = 64;
    constexpr int block_height = 32;
    constexpr int block_columns = 4;
    constexpr int block_count = 20;
    constexpr int block_tiles = block_width * block_height / 64;
    __attribute__((section(".sbss"))) bn::array<bn::pair<bn::fixed, bn::fixed>, mask_height> mask_rows;
    __attribute__((section(".sbss"))) bn::vector<bn::sprite_ptr, block_count> sprite_masks;
    __attribute__((section(".sbss"))) bn::array<bn::tile*, block_count> sprite_vram;
    const uint32_t* sprite_dictionary = nullptr;
    const uint16_t* pending_sprite_map = nullptr;
    const uint16_t* committed_sprite_map = nullptr;
    bn::optional<bn::rect_window_boundaries_hbe_ptr> mask_effect;
    const Fade* mask_owner = nullptr;
    bn::fixed_rect mask_saved_bounds;
    bn::fixed mask_saved_alpha;
    bool mask_saved_visible, mask_saved_inside, mask_saved_external, mask_saved_outside, mask_saved_sprites;
    bool mask_saved_external_visible, mask_saved_sprites_visible;
    bool mask_had_blend_fade;

    void commit_sprite_mask()
    {
        HbeManager::instance().commit_spotlight_tiles();
        if(!pending_sprite_map || pending_sprite_map == committed_sprite_map) return;
        for(int block = 0; block < block_count; ++block)
        {
            const int start = block * block_tiles;
            for(int tile = 0; tile < block_tiles; ++tile)
            {
                const uint16_t id = pending_sprite_map[start + tile];
                if(!committed_sprite_map || id != committed_sprite_map[start + tile])
                    bn::memory::copy(sprite_dictionary[id * 8], 8, sprite_vram[block][tile].data[0]);
            }
        }
        committed_sprite_map = pending_sprite_map;
    }

    bool allocate_sprite_mask(const uint32_t* dictionary)
    {
        alignas(4) static const bn::color colors[16] = {};
        auto palette = bn::sprite_palette_ptr::create_optional(bn::sprite_palette_item(colors, bn::bpp_mode::BPP_4));
        if(!palette) return false;
        for(int index = 0; index < block_count; ++index)
        {
            auto tiles = bn::sprite_tiles_ptr::allocate_optional(block_tiles, bn::bpp_mode::BPP_4);
            const int x = (index % block_columns) * block_width + block_width / 2 - 120;
            const int y = (index / block_columns) * block_height + block_height / 2 - 80;
            auto sprite = tiles ? bn::sprite_ptr::create_optional(x, y, bn::sprite_shape_size(block_width, block_height), *tiles, *palette) : bn::nullopt;
            if(!sprite) return false;
            // mGBA checks the OBJ window before drawing sprites with higher OAM indices.
            sprite->set_bg_priority(bn::sprites::min_bg_priority());
            sprite->set_z_order(bn::sprites::min_z_order());
            sprite->set_window_enabled(true);
            sprite->set_visible(false);
            sprite_vram[index] = tiles->vram()->data();
            sprite_masks.push_back(*sprite);
        }
        sprite_dictionary = dictionary;
        return true;
    }

    void schedule_sprite_mask(const uint16_t* map)
    {
        if(map == pending_sprite_map) return;
        for(int block = 0; block < block_count; ++block)
        {
            const uint16_t* tiles = map + block * block_tiles;
            sprite_masks[block].set_visible(std::any_of(tiles, tiles + block_tiles, [](uint16_t id) { return id != 0; }));
        }
        pending_sprite_map = map;
    }

    void release_mask_window()
    {
        mask_effect.reset();
        pending_sprite_map = committed_sprite_map = nullptr;
        sprite_dictionary = nullptr;
        sprite_masks.clear();
        auto inside = bn::rect_window::internal();
        inside.set_boundaries(mask_saved_bounds);
        inside.set_visible(mask_saved_visible);
        inside.set_show_blending(mask_saved_inside);
        bn::rect_window::external().set_show_blending(mask_saved_external);
        bn::rect_window::external().set_visible(mask_saved_external_visible);
        bn::window::outside().set_show_blending(mask_saved_outside);
        bn::inside_window::sprites().set_show_blending(mask_saved_sprites);
        bn::inside_window::sprites().set_visible(mask_saved_sprites_visible);
        HbeManager::instance().set_spotlight_window_visible(true);
        mask_owner = nullptr;
    }

    EventStatus advance_mask(const FadeEventData& data, FadeType type, Fade& state)
    {
        auto& graphics = GraphicsManager::instance();
        const bool reveal = type == FadeType::IN;
        const bool first = !state.active;
        if(first)
        {
            auto inside = bn::rect_window::internal();
            mask_saved_alpha = bn::blending::fade_alpha();
            mask_had_blend_fade = graphics.is_blend_fade_active();
            graphics.begin_blend_fade();
            mask_saved_bounds = inside.boundaries();
            mask_saved_visible = inside.visible();
            mask_saved_inside = inside.show_blending();
            mask_saved_external = bn::rect_window::external().show_blending();
            mask_saved_external_visible = bn::rect_window::external().visible();
            mask_saved_outside = bn::window::outside().show_blending();
            mask_saved_sprites = bn::inside_window::sprites().show_blending();
            mask_saved_sprites_visible = bn::inside_window::sprites().visible();
            HbeManager::instance().set_spotlight_window_visible(false, !data.mask->rows);
            mask_owner = &state;
            bn::rect_window::external().set_visible(false);
            const bool outside_blending = reveal != data.mask->outside;
            bn::window::outside().set_show_blending(outside_blending);
            if(data.mask->rows)
            {
                inside.set_boundaries(-80, -120, 80, 120);
                inside.set_visible(true);
                inside.set_show_blending(!outside_blending);
                bn::inside_window::sprites().set_visible(false);
                mask_effect = bn::rect_window_boundaries_hbe_ptr::create_horizontal_optional(inside, mask_rows);
            }
            else
            {
                inside.set_visible(false);
                bn::inside_window::sprites().set_visible(true);
                bn::inside_window::sprites().set_show_blending(!outside_blending);
            }
            if(!(data.mask->rows ? bool(mask_effect) : allocate_sprite_mask(data.mask->sprite_tiles)))
            {
                cancel_transition_mask(&state);
                return EventStatus::failed;
            }
            bn::blending::set_fade_alpha(1);
            state.speed = data.speed;
            state.active = true;
            state.elapsed_frames = 0;
        }
        const int duration = std::clamp(state.speed, 1, 6) * 60;
        const int elapsed = state.elapsed_frames + bn::core::skip_frames() + 1 + (first ? 0 : bn::core::last_missed_frames());
        if(elapsed >= duration)
        {
            release_mask_window();
            state.active = false;
            state.elapsed_frames = 0;
            bn::blending::set_fade_alpha(reveal ? 0 : 1);
            if(reveal) graphics.end_blend_fade();
            return EventStatus::completed;
        }
        state.elapsed_frames = elapsed;
        const int step = (elapsed - 1) * mask_levels / duration;
        const int index = data.mask->indices[step];
        if(data.mask->rows)
        {
            const uint16_t* rows = data.mask->rows + index * mask_height;
            for(int y = 0; y < mask_height; ++y)
                mask_rows[y] = {bn::fixed(rows[y] >> 8), bn::fixed((rows[y] & 255) - 240)};
            mask_effect->reload_deltas_ref();
        }
        else schedule_sprite_mask(data.mask->sprite_maps + index * block_count * block_tiles);
        return EventStatus::running;
    }
}

void install_transition_sprite_mask_commit()
{
    bn::core::set_vblank_callback(commit_sprite_mask);
}

bool transition_mask_active()
{
    return mask_owner != nullptr;
}

void cancel_transition_mask(const Fade* owner)
{
    if(!mask_owner || (owner && owner != mask_owner)) return;
    release_mask_window();
    bn::blending::set_fade_alpha(mask_saved_alpha);
    if(!mask_had_blend_fade) GraphicsManager::instance().end_blend_fade();
}
#endif

static bool advance_fade(int seconds, FadeType type, Fade& state, bool full_range)
{
    if(!state.active) return false;
    const bool first_step = state.elapsed_frames == 0;
    if(first_step)
    {
        GraphicsManager::instance().begin_blend_fade();
        if(full_range) bn::blending::set_fade_alpha(type == FadeType::IN ? 1 : 0);
        state.start_alpha = bn::blending::fade_alpha();
    }
    const bool reveal = type == FadeType::IN;
    const bn::fixed target = reveal ? 0 : 1;
    const int distance = reveal ? state.start_alpha.data() - target.data() : target.data() - state.start_alpha.data();
    const int frames = seconds == 0 ? 1 : std::clamp(seconds, 1, 6) * 60;
    const int duration = full_range || seconds == 0 ? frames :
        std::max(1, (frames * distance + bn::fixed::scale() - 1) / bn::fixed::scale());
    // Missed refreshes belong to the preceding update. The first step
    // excludes missed refreshes from the previous scene or event.
    const int elapsed = bn::core::skip_frames() + 1 + (first_step ? 0 : bn::core::last_missed_frames());
    state.elapsed_frames = std::uint16_t(std::min(duration, state.elapsed_frames + elapsed));
    if(distance > 0 && state.elapsed_frames < duration)
    {
        const int progress = distance * state.elapsed_frames / duration;
        bn::blending::set_fade_alpha(bn::fixed::from_data(state.start_alpha.data() + (reveal ? -progress : progress)));
        return false;
    }

    // Commit the fade endpoint and the next script event in the same frame.
    state.active = false;
    state.elapsed_frames = 0;
    bn::blending::set_fade_alpha(target);
    if(reveal) GraphicsManager::instance().end_blend_fade();
    BN_LOG("runFade: fade end");
    return true;
}

bool run_fade(const int fadeSpeed, FadeType fadeType, Fade& state)
{
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
    cancel_transition_mask();
#endif
    return advance_fade(fadeSpeed, fadeType, state, false);
}

EventStatus run_fade_status(const FadeEventData& data, FadeType fadeType, Fade& state)
{
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
    if(mask_owner && mask_owner != &state) return EventStatus::running;
    if(mask_owner == &state || (!state.active && data.mask && data.speed > 0))
    {
        const EventStatus status = advance_mask(data, fadeType, state);
        if(status != EventStatus::failed) return status;
        BN_LOG("Transition mask resources unavailable; using standard fade");
    }
#endif
    if(!state.active)
    {
        state.speed = data.speed;
        state.active = true;
        state.elapsed_frames = 0;
    }
    return advance_fade(state.speed, fadeType, state, true)
        ? EventStatus::completed : EventStatus::running;
}

bool run_fade(const FadeEventData& data, FadeType fadeType, Fade& state)
{
    return run_fade_status(data, fadeType, state) == EventStatus::completed;
}

bool run_fade(const void* args, FadeType fadeType, Fade& state) {
    if(!args) return true;
    return run_fade(*static_cast<const FadeEventData*>(args), fadeType, state);
}

bool run_fade(const int fadeSpeed, FadeType fadeType, bool active)
{
    if(!active || !fade.active || fade.type != fadeType || fade.speed != fadeSpeed)
        fade = {fadeSpeed, active, fadeType, 0, 0};
    return run_fade(fadeSpeed, fadeType, fade);
}

bool run_fade(const void* args, FadeType fadeType)
{
    return run_fade(args, fadeType, fade);
}
