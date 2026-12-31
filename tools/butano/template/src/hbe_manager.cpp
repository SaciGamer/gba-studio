#include "hbe_manager.h"
#include "gba_studio_features.h"
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
#include "event_fade.h"
#endif

#if defined(__arm__) || defined(__thumb__)
#include "graphics_manager.h"
#if GBA_STUDIO_FEATURE_DIALOGUE
#include "dialogue_manager.h"
#endif
#include "bn_array.h"
#include "bn_fixed.h"
#include "bn_string.h"
#include "bn_mosaic_attributes.h"
#include "bn_mosaic_attributes_hbe_ptr.h"
#include "bn_color.h"
#include "bn_backdrop_color_hbe_ptr.h"
#include "bn_bg_palette_color_hbe_ptr.h"
#include "bn_green_swap.h"
#include "bn_blending.h"
#include "bn_memory.h"
#include "bn_rect_window.h"
#include "bn_rect_window_boundaries_hbe_ptr.h"
#include "bn_sprite_affine_mat_ptr.h"
#include "bn_sprite_palette_item.h"
#include "bn_sprite_palette_ptr.h"
#include "bn_sprite_ptr.h"
#include "bn_sprite_shape_size.h"
#include "bn_sprite_tiles_ptr.h"
#include "bn_sprite_tiles.h"
#include "bn_sprites.h"
#include "bn_tile.h"
#include "bn_vector.h"
#include "bn_affine_bg_pivot_position_hbe_ptr.h"
#include "bn_config_hbes.h"
#include "bn_log.h"
#include "bn_math.h"
#include "bn_regular_bg_position_hbe_ptr.h"
#include "bn_sp_direct_bitmap_bg_pivot_position_hbe_ptr.h"
#include "bn_sprite_position_hbe_ptr.h"
#include <new>
#include <utility>

namespace
{
#define HBE_MANAGER_EWRAM_BSS __attribute__((section(".sbss")))
    HBE_MANAGER_EWRAM_BSS bn::array<bn::mosaic_attributes, 160> mosaic_lines;
    HBE_MANAGER_EWRAM_BSS bn::array<bn::color, 160> backdrop_lines;
    bn::optional<bn::mosaic_attributes_hbe_ptr> mosaic_effect;
    bn::optional<bn::backdrop_color_hbe_ptr> backdrop_effect;
    HBE_MANAGER_EWRAM_BSS bn::array<bn::color, 160> palette_lines;
    bn::optional<bn::bg_palette_color_hbe_ptr> palette_effect;
    HBE_MANAGER_EWRAM_BSS bn::array<bn::pair<bn::fixed, bn::fixed>, 160> spotlight_lines;
    bn::optional<bn::rect_window_boundaries_hbe_ptr> spotlight_effect;
    HBE_MANAGER_EWRAM_BSS bn::array<bn::fixed, 160> wave_lines;
    HBE_MANAGER_EWRAM_BSS bn::array<uint8_t, 160> wave_phases;
    bn::vector<bn::sprite_position_hbe_ptr, BN_CFG_HBES_MAX_ITEMS> sprite_waves;
    bn::optional<bn::regular_bg_position_hbe_ptr> regular_wave;
    bn::optional<bn::affine_bg_pivot_position_hbe_ptr> affine_wave;
    bn::optional<bn::sp_direct_bitmap_bg_pivot_position_hbe_ptr> bitmap_wave;
    bn::string<64> wave_actor;
    HbeEffectEventData wave_settings;
    unsigned wave_scene_revision;
    int wave_frame;
    bool wave_active;
    bool wave_started;

    template<typename Effect, typename Target>
    bool bind_bg_wave(bn::optional<Effect>& effect, const Target& bg)
    {
        if(effect && effect->bg() == bg) return true;
        effect.reset();
        effect = wave_settings.vertical ? Effect::create_vertical_optional(bg, wave_lines) :
                                           Effect::create_horizontal_optional(bg, wave_lines);
        return effect.has_value();
    }

    void render_wave_lines()
    {
        bn::fixed amplitude = wave_settings.amplitude;
        if(wave_settings.duration_frames)
        {
            amplitude = amplitude * (wave_settings.duration_frames - wave_frame) / wave_settings.duration_frames;
        }
        const int phase_offset = wave_settings.phase + wave_frame * wave_settings.phase_speed;
        for(int y = wave_settings.start_line; y <= wave_settings.end_line; ++y)
        {
            const int phase = (wave_phases[y] + phase_offset) & 255;
            bn::fixed sample;
            switch(wave_settings.waveform)
            {
            case 1:
                sample = bn::fixed::from_data((phase < 128 ? phase * 2 - 128 : 384 - phase * 2) * 32);
                break;
            case 2:
                sample = bn::fixed::from_data((phase - 128) * 32);
                break;
            case 3:
                sample = phase < 128 ? 1 : -1;
                break;
            default:
                sample = bn::lut_sin(phase * 8);
                break;
            }
            wave_lines[y] = amplitude * sample;
        }
    }

    constexpr int mask_block_size = 32;
    constexpr int mask_tile_count = 16;
    using SpotlightMaskBits = bn::array<uint8_t, mask_tile_count * 8>;
    struct SpotlightMaskUpload
    {
        bn::tile* vram;
        SpotlightMaskBits bits;
    };
    struct SpotlightMaskBlock
    {
        bn::sprite_ptr sprite;
        int16_t x;
        int16_t y;
    };
    HBE_MANAGER_EWRAM_BSS SpotlightMaskBits mask_bits;
    HBE_MANAGER_EWRAM_BSS bn::array<uint8_t, 161> spotlight_half_widths;
    using SpotlightEdgeWidths = bn::array<int16_t, 4>;
    SpotlightEdgeWidths* spotlight_edge_widths;
    // An actor-relative grid can intersect nine columns and six rows of blocks.
    constexpr int max_mask_blocks = 54;
    bn::vector<SpotlightMaskBlock, max_mask_blocks> spotlight_mask;
    SpotlightMaskUpload* spotlight_uploads;
    int spotlight_upload_count;
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
    int released_spotlight_blocks;
#endif

    void discard_spotlight_uploads()
    {
        bn::memory::ewram_free(spotlight_uploads);
        spotlight_uploads = nullptr;
        spotlight_upload_count = 0;
    }
    bn::string<64> spotlight_actor;
    unsigned spotlight_scene_revision;
    int spotlight_world_x, spotlight_world_y;
    int spotlight_dead_zone_width, spotlight_dead_zone_height;
    bool spotlight_follow_position_valid;
    int spotlight_x, spotlight_y, spotlight_rx, spotlight_ry, spotlight_softness;
    int mask_left, mask_top, mask_right, mask_bottom, visible_mask_blocks;

    int block_start(int coordinate)
    {
        return (coordinate >= 0 ? coordinate : coordinate - mask_block_size + 1) /
            mask_block_size * mask_block_size;
    }
    bn::fixed_rect saved_boundaries;
    bn::fixed saved_fade_alpha;
    bn::fixed spotlight_fade_alpha;
    bool spotlight_suspended;
    bn::blending::fade_color_type saved_fade_color;
    bool legacy_spotlight;
    bool saved_internal_blending;
    bool saved_external_blending;
    bool saved_sprite_window_blending;
    bool saved_sprite_window_visible;
#if GBA_STUDIO_FEATURE_DIALOGUE
    using SpotlightUiMask = bn::vector<bn::sprite_ptr, 128>;
    SpotlightUiMask* spotlight_ui_mask;
#endif

    constexpr int dither[4][4] = {
        { 0, 8, 2, 10 }, { 12, 4, 14, 6 }, { 3, 11, 1, 9 }, { 15, 7, 13, 5 }
    };

    bool in_ellipse(int dx, int dy, int rx, int ry)
    {
        if(dx < -rx || dx > rx || dy < -ry || dy > ry) return false;
        // Subtract before comparing to avoid overflowing when adding both squared terms.
        return unsigned(dx * dx) * unsigned(ry * ry) <= unsigned(rx * rx) * unsigned(ry * ry - dy * dy);
    }

    void prepare_spotlight_widths(int rx, int ry)
    {
        int width = rx;
        for(int dy = 0; dy <= ry; ++dy)
        {
            while(!in_ellipse(width, dy, rx, ry)) --width;
            spotlight_half_widths[dy] = uint8_t(width);
        }
    }

    void write_spotlight_lines(int cx, int cy, int ry)
    {
        for(int line = 0; line < 160; ++line)
        {
            const int dy = bn::abs(line - cy);
            int left = 0, right = 0;
            if(dy <= ry)
            {
                const int width = spotlight_half_widths[dy];
                left = bn::clamp(cx - width, 0, 239);
                right = bn::clamp(cx + width + 1, 0, 240);
                if(cx - width >= 240 || left >= right) left = right = 0;
            }
            spotlight_lines[line] = { bn::fixed(left), bn::fixed(right - 240) };
        }
    }

    bool prepare_spotlight_edge_widths(int rx, int ry, int softness, int dither_origin_y)
    {
        const int limit = ry + softness;
        const int rows = 2 * limit + 1;
        spotlight_edge_widths = static_cast<SpotlightEdgeWidths*>(
            bn::memory::ewram_alloc(sizeof(SpotlightEdgeWidths) * rows));
        if(!spotlight_edge_widths) return false;
        for(int row = 0; row < rows; ++row)
            new (spotlight_edge_widths + row) SpotlightEdgeWidths;

        // Each dither phase expands the same ellipse at every actor position.
        // Build its horizontal spans once, including both signed Y phases.
        for(int phase_y = 0; phase_y < 4; ++phase_y)
        {
            for(int phase_x = 0; phase_x < 4; ++phase_x)
            {
                const int expansion = (softness * (31 - 2 * dither[phase_y][phase_x]) + 16) / 32;
                const int outer_rx = rx + expansion;
                const int outer_ry = ry + expansion;
                int width = outer_rx;
                for(int dy = 0; dy <= limit; ++dy)
                {
                    if(dy <= outer_ry)
                        while(!in_ellipse(width, dy, outer_rx, outer_ry)) --width;
                    else width = -1;
                    if(((dither_origin_y + dy) & 3) == phase_y)
                        spotlight_edge_widths[limit + dy][phase_x] = int16_t(width);
                    if(dy && ((dither_origin_y - dy) & 3) == phase_y)
                        spotlight_edge_widths[limit - dy][phase_x] = int16_t(width);
                }
            }
        }
        return true;
    }

    uint32_t spotlight_row_span(int block_x, int width)
    {
        const int first = bn::max(0, -width - block_x);
        const int last = bn::min(mask_block_size - 1, width - block_x);
        return first <= last ? (0xffffffffu << first) & (0xffffffffu >> (mask_block_size - 1 - last)) : 0;
    }

    void write_spotlight_mask_tiles(const SpotlightMaskBits& bits, bn::tile* vram)
    {
        static constexpr auto pixels = []
        {
            bn::array<uint32_t, 256> result{};
            for(int value = 0; value < 256; ++value)
                for(int pixel = 0; pixel < 8; ++pixel)
                    result[value] |= uint32_t((value >> pixel) & 1) << (pixel * 4);
            return result;
        }();
        for(int tile = 0; tile < mask_tile_count; ++tile)
            for(int row = 0; row < 8; ++row)
                vram[tile].data[row] = pixels[bits[tile * 8 + row]];
    }

    bool update_spotlight_mask(int cx, int cy, int rx, int ry, int softness, bool moving,
                               int upload_limit = 0)
    {
        const int origin_x = moving ? cx : 0;
        const int origin_y = moving ? cy : 0;
        const int left = block_start(bn::max(0, cx - rx - softness) - origin_x);
        const int top = block_start(bn::max(0, cy - ry - softness) - origin_y);
        const int right = block_start(bn::min(239, cx + rx + softness) - origin_x);
        const int bottom = block_start(bn::min(159, cy + ry + softness) - origin_y);
        if(moving && left == mask_left && right == mask_right && top == mask_top && bottom == mask_bottom)
        {
            for(int index = 0; index < visible_mask_blocks; ++index)
            {
                auto& sprite = spotlight_mask[index].sprite;
                sprite.set_position(sprite.x() + cx - spotlight_x, sprite.y() + cy - spotlight_y);
            }
            return true;
        }

        mask_left = left;
        mask_right = right;
        mask_top = top;
        mask_bottom = bottom;
        int used = 0;
        bool allocated = true;
        const int columns = (right - left) / mask_block_size + 1;
        const int rows = (bottom - top) / mask_block_size + 1;
        const int edge_limit = ry + softness;
        bn::array<bool, max_mask_blocks> cached{};
        // Actor-relative tile contents stay valid when the viewport clips a
        // different set of blocks. Pack retained sprites before reusing slots.
        for(int index = 0; index < spotlight_mask.size(); ++index)
        {
            const auto& block = spotlight_mask[index];
            if(block.x < left || block.x > right || block.y < top || block.y > bottom) continue;
            cached[((block.y - top) / mask_block_size) * columns + (block.x - left) / mask_block_size] = true;
            if(index != used) std::swap(spotlight_mask[index], spotlight_mask[used]);
            auto& retained = spotlight_mask[used++];
            retained.sprite.set_position(retained.x + origin_x + 16 - 120, retained.y + origin_y + 16 - 80);
            retained.sprite.set_visible(true);
        }
        static constexpr bn::array<bn::color, 16> colors{};
        bn::optional<bn::sprite_palette_ptr> palette;
        if(!spotlight_mask.empty()) palette = spotlight_mask.front().sprite.palette();
        for(int block_y = top; block_y <= bottom && allocated; block_y += mask_block_size)
        {
            for(int block_x = left; block_x <= right; block_x += mask_block_size)
            {
                if(cached[((block_y - top) / mask_block_size) * columns + (block_x - left) / mask_block_size]) continue;
                const int dx0 = block_x + origin_x - cx;
                const int dy0 = block_y + origin_y - cy;
                const int dx1 = dx0 + mask_block_size - 1;
                const int dy1 = dy0 + mask_block_size - 1;
                const int nearest_x = bn::clamp(0, dx0, dx1);
                const int nearest_y = bn::clamp(0, dy0, dy1);
                const int farthest_x = dx0 < -dx1 ? dx0 : dx1;
                const int farthest_y = dy0 < -dy1 ? dy0 : dy1;
                if(!in_ellipse(nearest_x, nearest_y, rx + softness, ry + softness) ||
                    in_ellipse(farthest_x, farthest_y, rx, ry)) continue;

                bool occupied = false;
                for(int y = 0; y < mask_block_size; ++y)
                {
                    const int dy = dy0 + y;
                    const int abs_dy = bn::abs(dy);
                    uint32_t row_bits = 0;
                    if(abs_dy <= edge_limit)
                    {
                        const auto& widths = spotlight_edge_widths[edge_limit + dy];
                        for(int phase = 0; phase < 4; ++phase)
                            row_bits |= spotlight_row_span(dx0, widths[phase]) & (0x11111111u << phase);
                        if(abs_dy <= ry)
                            row_bits &= ~spotlight_row_span(dx0, spotlight_half_widths[abs_dy]);
                    }
                    occupied |= row_bits != 0;
                    for(int column = 0; column < 4; ++column)
                        mask_bits[((y / 8) * 4 + column) * 8 + y % 8] = uint8_t(row_bits >> (column * 8));
                }
                if(!occupied) continue;

                if(upload_limit && !spotlight_uploads)
                {
                    const int capacity = bn::min(upload_limit, rows * columns - used);
                    spotlight_uploads = static_cast<SpotlightMaskUpload*>(
                        bn::memory::ewram_alloc(sizeof(SpotlightMaskUpload) * capacity));
                    if(!spotlight_uploads)
                    {
                        allocated = false;
                        break;
                    }
                }
                const int x = block_x + origin_x + 16 - 120;
                const int y = block_y + origin_y + 16 - 80;
                if(used == spotlight_mask.size())
                {
                    if(!palette) palette = bn::sprite_palette_ptr::create_optional(
                        bn::sprite_palette_item(colors, bn::bpp_mode::BPP_4));
                    if(!palette)
                    {
                        allocated = false;
                        break;
                    }
                    auto tiles = bn::sprite_tiles_ptr::allocate_optional(mask_tile_count, bn::bpp_mode::BPP_4);
                    auto sprite = tiles ? bn::sprite_ptr::create_optional(
                        x, y, bn::sprite_shape_size(mask_block_size, mask_block_size), *tiles, *palette) : bn::nullopt;
                    if(!sprite)
                    {
                        allocated = false;
                        break;
                    }
                    // mGBA evaluates OBJ windows before sprites with higher OAM indices.
                    sprite->set_bg_priority(bn::sprites::min_bg_priority());
                    sprite->set_z_order(bn::sprites::min_z_order());
                    sprite->set_window_enabled(true);
                    spotlight_mask.push_back({*sprite, 0, 0});
                }
                auto& block = spotlight_mask[used++];
                block.x = int16_t(block_x);
                block.y = int16_t(block_y);
                auto& sprite = block.sprite;
                auto tiles = sprite.tiles();
                auto vram = tiles.vram()->data();
                if(upload_limit) new (spotlight_uploads + spotlight_upload_count++) SpotlightMaskUpload{vram, mask_bits};
                else write_spotlight_mask_tiles(mask_bits, vram);
                sprite.set_position(x, y);
                sprite.set_visible(true);
            }
        }
        visible_mask_blocks = used;
        if(!allocated) mask_left = 1000;
        for(int index = visible_mask_blocks; index < spotlight_mask.size(); ++index)
            spotlight_mask[index].sprite.set_visible(false);
        return allocated;
    }

    int follow_spotlight_axis(int center, int target, int zone_size)
    {
        return bn::clamp(center, target - zone_size / 2, target + (zone_size + 1) / 2);
    }

    void read_follow_center(int& x, int& y)
    {
        const auto& graphics = GraphicsManager::instance();
        // Keep tracking offscreen actors, while bounding coordinates beyond the visible penumbra.
        if(!graphics.actor_screen_position(spotlight_actor.data(), x, y))
        {
            x = -300;
            y = -200;
            spotlight_follow_position_valid = false;
            return;
        }
        // Anchor the dead zone in the scene so a separate camera pan does not move the light.
        const int camera_x = graphics.get_camera_x();
        const int camera_y = graphics.get_camera_y();
        const int target_x = x + camera_x;
        const int target_y = y + camera_y;
        if(spotlight_follow_position_valid)
        {
            spotlight_world_x = follow_spotlight_axis(spotlight_world_x, target_x, spotlight_dead_zone_width);
            spotlight_world_y = follow_spotlight_axis(spotlight_world_y, target_y, spotlight_dead_zone_height);
        }
        else
        {
            spotlight_world_x = target_x;
            spotlight_world_y = target_y;
            spotlight_follow_position_valid = true;
        }
        x = bn::clamp(spotlight_world_x - camera_x, -300, 540);
        y = bn::clamp(spotlight_world_y - camera_y, -200, 360);
    }

    bn::fixed stretch(int value)
    {
        return bn::fixed::from_data(value * bn::fixed::scale() / 16);
    }
}
#endif

HbeManager& HbeManager::instance()
{
    static HbeManager manager;
    return manager;
}

bool HbeManager::enable(const char* preset, int intensity, int color_start, int color_end,
                         int start_line, int end_line)
{
#if defined(__arm__) || defined(__thumb__)
    if(!preset || intensity < 0 || intensity > 16 || start_line < 0 || start_line >= 160 ||
       end_line < 0 || end_line >= 160)
        return false;
    disable();
    if(bn::string<32>(preset) == "green_swap")
    {
        mosaic_effect.reset();
        backdrop_effect.reset();
        palette_effect.reset();
        bn::green_swap::set_enabled(intensity > 0);
        return true;
    }
    if(bn::string<32>(preset) == "backdrop_gradient")
    {
        mosaic_effect.reset();
        palette_effect.reset();
        bn::green_swap::set_enabled(false);
        const int span = bn::max(0, end_line - start_line);
        for(int line = 0; line < 160; ++line)
        {
            const int gradient = span ? bn::clamp(line - start_line, 0, span) * intensity / span :
                                        (line >= start_line ? intensity : 0);
            const auto channel = [&](int shift) {
                const int first = (color_start >> shift) & 31;
                const int last = (color_end >> shift) & 31;
                return (first * (16 - gradient) + last * gradient) / 16;
            };
            backdrop_lines[line] = bn::color(channel(19), channel(11), channel(3));
        }
        backdrop_effect = bn::backdrop_color_hbe_ptr::create_optional(backdrop_lines);
        return backdrop_effect.has_value();
    }
    if(bn::string<32>(preset) != "mosaic_wave" && bn::string<32>(preset) != "mosaic_in") return false;
    backdrop_effect.reset();
    palette_effect.reset();
    bn::green_swap::set_enabled(false);
    for(int line = 0; line < 160; ++line)
    {
        const int distance = line >= 80 ? line - 80 : 80 - line;
        const int wave = distance * intensity / 80;
        const int value = bn::min(16, preset[7] == 'i' ? wave : intensity - wave);
        mosaic_lines[line] = bn::mosaic_attributes(stretch(value), stretch(value), stretch(value), stretch(value));
    }
    mosaic_effect = bn::mosaic_attributes_hbe_ptr::create_optional(mosaic_lines);
    return mosaic_effect.has_value();
#else
    (void) preset;
    (void) intensity;
    (void) color_start;
    (void) color_end;
    (void) start_line; (void) end_line;
    return true;
#endif
}

bool HbeManager::enable(const char* preset, int intensity, const bn::optional<bn::bg_palette_ptr>& palette)
{
#if defined(__arm__) || defined(__thumb__)
    if(!preset || intensity < 0 || intensity > 16) return false;
    if(bn::string<32>(preset) == "green_swap") return enable(preset, intensity);
    if(bn::string<32>(preset) != "palette_wave" || !palette.has_value()) return false;
    disable();
    mosaic_effect.reset();
    backdrop_effect.reset();
    bn::green_swap::set_enabled(false);
    const bn::span<const bn::color> colors = palette->colors();
    if(colors.size() < 2) return false;
    const bn::color base = colors[1];
    for(int line = 0; line < 160; ++line)
    {
        const int distance = line >= 80 ? line - 80 : 80 - line;
        const int greenOffset = (80 - distance) * intensity / 80;
        palette_lines[line] = bn::color(base.red(), bn::clamp(base.green() + greenOffset, 0, 31), base.blue());
    }
    palette_effect = bn::bg_palette_color_hbe_ptr::create_optional(*palette, 1, palette_lines);
    return palette_effect.has_value();
#else
    (void) preset;
    (void) intensity;
    (void) palette;
    return true;
#endif
}

bool HbeManager::enable_position_wave(const HbeEffectEventData& data)
{
#if defined(__arm__) || defined(__thumb__)
    if(data.layer_id < 0 || data.layer_id > 3 || data.start_line < 0 || data.start_line >= 160 ||
       data.end_line < 0 || data.end_line >= 160 || data.amplitude < 0 || data.amplitude > 48 ||
       data.wavelength < 2 || data.wavelength > 160 || data.phase < 0 || data.phase > 255 ||
       data.phase_speed < -32 || data.phase_speed > 32 || data.duration_frames < 0 || data.duration_frames > 3600 ||
       data.waveform < 0 || data.waveform > 3 || (data.actor_id && !*data.actor_id))
        return false;
    disable();
    if(!data.amplitude) return true;
    wave_settings = data;
    wave_settings.end_line = bn::max(data.start_line, data.end_line);
    wave_settings.actor_id = nullptr;
    if(data.actor_id && *data.actor_id) wave_actor = data.actor_id;
    wave_scene_revision = GraphicsManager::instance().get_scene_revision();
    wave_frame = 0;
    wave_lines.fill(bn::fixed());
    for(int y = data.start_line; y <= wave_settings.end_line; ++y)
        wave_phases[y] = uint8_t((y - data.start_line) * 256 / data.wavelength);
    render_wave_lines();
    wave_active = true;
    // Actors may gain their hardware sprites after scene initialization.
    if(!bind_position_wave() && (wave_actor.empty() || !wave_active))
    {
        disable_position_wave();
        return false;
    }
#else
    (void) data;
#endif
    return true;
}

bool HbeManager::bind_position_wave()
{
#if defined(__arm__) || defined(__thumb__)
    auto& graphics = GraphicsManager::instance();
    if(!wave_actor.empty())
    {
        int root = -1;
        if(wave_actor == "__PLAYER__") root = graphics.player_slot;
        else for(int index = 0; index < graphics.actor_count; ++index)
        {
            if(graphics.actor_ids[index] == wave_actor)
            {
                root = graphics.actor_slots[index];
                break;
            }
        }
        int count = 0;
        if(root >= 0 && root < graphics.sprite_count)
        {
            const int end = bn::min(root + graphics.sprite_group_parts(root), graphics.sprite_count);
            for(int slot = root; slot < end; ++slot) if(graphics.sprites[slot]) ++count;
        }
        if(!count)
        {
            sprite_waves.clear();
            return false;
        }
        if(count > sprite_waves.max_size())
        {
            BN_LOG("H-Blank position wave: actor has too many sprite parts");
            disable_position_wave();
            return false;
        }
        if(count == sprite_waves.size())
        {
            int part = 0;
            const int end = bn::min(root + graphics.sprite_group_parts(root), graphics.sprite_count);
            for(int slot = root; slot < end; ++slot)
            {
                if(graphics.sprites[slot] && sprite_waves[part++].sprite() != *graphics.sprites[slot]) break;
                if(slot + 1 == end) return true;
            }
        }
        sprite_waves.clear();
        const int end = bn::min(root + graphics.sprite_group_parts(root), graphics.sprite_count);
        for(int slot = root; slot < end; ++slot)
        {
            const auto& sprite = graphics.sprites[slot];
            if(!sprite) continue;
            auto effect = wave_settings.vertical
                ? bn::sprite_position_hbe_ptr::create_vertical_optional(*sprite, wave_lines)
                : bn::sprite_position_hbe_ptr::create_horizontal_optional(*sprite, wave_lines);
            if(!effect)
            {
                BN_LOG("H-Blank position wave: insufficient effects for actor");
                disable_position_wave();
                return false;
            }
            sprite_waves.push_back(*effect);
        }
        return true;
    }
    const int layer = wave_settings.layer_id;
    if(layer == 2 && graphics.current_bitmap_bgs)
    {
        regular_wave.reset();
        affine_wave.reset();
        return bind_bg_wave(bitmap_wave, *graphics.current_bitmap_bgs);
    }
    bitmap_wave.reset();
#if GBA_STUDIO_FEATURE_BACKGROUND_TRANSFORM
    if(graphics.current_affine_bgs[layer])
    {
        regular_wave.reset();
        return bind_bg_wave(affine_wave, *graphics.current_affine_bgs[layer]);
    }
#endif
    affine_wave.reset();
    if(layer < graphics.current_bgs.size() && graphics.current_bgs[layer])
        return bind_bg_wave(regular_wave, *graphics.current_bgs[layer]);
    regular_wave.reset();
#endif
    return false;
}

void HbeManager::update_position_wave()
{
#if defined(__arm__) || defined(__thumb__)
    if(!wave_active) return;
    if(GraphicsManager::instance().get_scene_revision() != wave_scene_revision)
    {
        disable_position_wave();
        return;
    }
    if(!bind_position_wave()) return;
    if(!wave_started)
    {
        wave_started = true;
        return;
    }
    if(wave_settings.duration_frames && ++wave_frame >= wave_settings.duration_frames)
    {
        disable_position_wave();
        return;
    }
    if(!wave_settings.duration_frames) wave_frame = (wave_frame + 1) & 255;
    if(!wave_settings.phase_speed && !wave_settings.duration_frames) return;
    render_wave_lines();
    for(auto& effect : sprite_waves) effect.reload_deltas_ref();
    if(regular_wave) regular_wave->reload_deltas_ref();
    if(affine_wave) affine_wave->reload_deltas_ref();
    if(bitmap_wave) bitmap_wave->reload_deltas_ref();
#endif
}

void HbeManager::disable_position_wave()
{
#if defined(__arm__) || defined(__thumb__)
    wave_active = false;
    wave_started = false;
    sprite_waves.clear();
    regular_wave.reset();
    affine_wave.reset();
    bitmap_wave.reset();
    wave_actor.clear();
#endif
}

bool HbeManager::spotlight(int intensity, int center_x, int center_y, int radius_x, int radius_y, bool legacy,
                           int edge_softness, const char* actor_id, int dead_zone_width, int dead_zone_height)
{
#if defined(__arm__) || defined(__thumb__)
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
    if(transition_mask_active()) return false;
#endif
    if(intensity < 0 || intensity > 16 || center_x < 0 || center_x >= 240 ||
       center_y < 0 || center_y >= 160 || radius_x < 1 || radius_x > 240 || radius_y < 1 || radius_y > 160 ||
       edge_softness < 0 || edge_softness > 32 ||
       dead_zone_width < 0 || dead_zone_width > 240 || dead_zone_height < 0 || dead_zone_height > 160)
        return false;
    disable_spotlight();
    if(!intensity) return true;
    auto inside = bn::rect_window::internal();
    auto outside = bn::window::outside();
    auto sprite_window = bn::inside_window::sprites();
    saved_boundaries = inside.boundaries();
    saved_internal_blending = inside.show_blending();
    saved_external_blending = outside.show_blending();
    saved_sprite_window_blending = sprite_window.show_blending();
    saved_sprite_window_visible = sprite_window.visible();
    saved_fade_alpha = bn::blending::fade_alpha();
    saved_fade_color = bn::blending::fade_color();
    if(actor_id && *actor_id)
    {
        spotlight_actor = actor_id;
        spotlight_scene_revision = GraphicsManager::instance().get_scene_revision();
        spotlight_dead_zone_width = dead_zone_width;
        spotlight_dead_zone_height = dead_zone_height;
        spotlight_follow_position_valid = false;
        read_follow_center(center_x, center_y);
    }
    spotlight_x = center_x;
    spotlight_y = center_y;
    spotlight_rx = radius_x;
    spotlight_ry = radius_y;
    prepare_spotlight_widths(radius_x, radius_y);
    write_spotlight_lines(center_x, center_y, radius_y);
    inside.set_boundaries(-80, -120, 80, 120);
    spotlight_effect = bn::rect_window_boundaries_hbe_ptr::create_horizontal_optional(inside, spotlight_lines);
    if(!spotlight_effect)
    {
        inside.set_boundaries(saved_boundaries);
        spotlight_actor.clear();
        return false;
    }
    if(edge_softness)
    {
        spotlight_softness = edge_softness;
        mask_left = 1000; // Force the first mask rasterization.
        const bool moving = !spotlight_actor.empty();
        if(!prepare_spotlight_edge_widths(radius_x, radius_y, edge_softness, moving ? 0 : center_y) ||
           !update_spotlight_mask(center_x, center_y, radius_x, radius_y, edge_softness, moving))
        {
            disable_spotlight();
            return false;
        }
        sprite_window.set_visible(true);
        sprite_window.set_show_blending(false);
    }
    legacy_spotlight = legacy;
    inside.set_show_blending(false);
    outside.set_show_blending(true);
    spotlight_fade_alpha = stretch(intensity);
    bn::blending::set_black_fade_color();
    bn::blending::set_fade_alpha(spotlight_fade_alpha);
    auto& graphics = GraphicsManager::instance();
    if(graphics.blend_fade_active || saved_fade_alpha == 1)
        suspend_spotlight_for_fade();
    graphics.apply_scene_blend();
#else
    (void) intensity; (void) center_x; (void) center_y; (void) radius_x; (void) radius_y; (void) legacy;
    (void) edge_softness; (void) actor_id;
    (void) dead_zone_width; (void) dead_zone_height;
#endif
    return true;
}

void HbeManager::set_spotlight_window_visible(bool visible, bool release_tiles)
{
#if defined(__arm__) || defined(__thumb__)
    if(spotlight_effect) spotlight_effect->set_visible(visible);
    if(!visible) clear_spotlight_ui_mask();
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
    if(!visible && release_tiles && !spotlight_mask.empty())
    {
        discard_spotlight_uploads();
        released_spotlight_blocks = spotlight_mask.size();
        spotlight_mask.clear();
        visible_mask_blocks = 0;
        bn::sprite_tiles::reclaim_unused();
    }
#else
    (void) release_tiles;
#endif
    for(int index = 0; index < visible_mask_blocks; ++index) spotlight_mask[index].sprite.set_visible(visible);
#else
    (void) visible; (void) release_tiles;
#endif
}

void HbeManager::commit_spotlight_tiles()
{
#if defined(__arm__) || defined(__thumb__)
    if(!spotlight_uploads) return;
    for(int index = 0; index < spotlight_upload_count; ++index)
        write_spotlight_mask_tiles(spotlight_uploads[index].bits, spotlight_uploads[index].vram);
    discard_spotlight_uploads();
#endif
}

void HbeManager::suspend_spotlight_for_fade()
{
#if defined(__arm__) || defined(__thumb__)
    if(!spotlight_effect || spotlight_suspended) return;
    clear_spotlight_ui_mask();
    spotlight_suspended = true;
    bn::rect_window::internal().set_show_blending(true);
    if(spotlight_softness) bn::inside_window::sprites().set_show_blending(true);
    bn::blending::set_fade_color(saved_fade_color);
    bn::blending::set_fade_alpha(saved_fade_alpha);
#endif
}

void HbeManager::resume_spotlight_after_fade()
{
#if defined(__arm__) || defined(__thumb__)
    if(!spotlight_suspended) return;
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
    if(released_spotlight_blocks)
    {
        const int upload_capacity = spotlight_actor.empty() ? released_spotlight_blocks : max_mask_blocks;
        released_spotlight_blocks = 0;
        if(!spotlight_actor.empty())
        {
            read_follow_center(spotlight_x, spotlight_y);
            write_spotlight_lines(spotlight_x, spotlight_y, spotlight_ry);
            spotlight_effect->reload_deltas_ref();
        }
        // The last transition frame still uses the released tile contents until
        // Butano commits the new window. Upload the penumbra in that same VBlank.
        bn::sprite_tiles::reclaim_unused();
        mask_left = 1000;
        if(!update_spotlight_mask(spotlight_x, spotlight_y, spotlight_rx, spotlight_ry, spotlight_softness,
                                  !spotlight_actor.empty(), upload_capacity))
        {
            discard_spotlight_uploads();
            spotlight_mask.clear();
            visible_mask_blocks = 0;
            mask_left = 1000;
            BN_LOG("Spotlight edge resources unavailable after transition; using hard edge");
        }
    }
#endif
    spotlight_suspended = false;
    saved_fade_alpha = 0;
    saved_fade_color = bn::blending::fade_color();
    bn::rect_window::internal().set_show_blending(false);
    if(spotlight_softness) bn::inside_window::sprites().set_show_blending(false);
    bn::blending::set_black_fade_color();
    bn::blending::set_fade_alpha(spotlight_fade_alpha);
#endif
}

void HbeManager::set_scene_fade_white(bool white)
{
#if defined(__arm__) || defined(__thumb__)
    const auto color = white ? bn::blending::fade_color_type::WHITE : bn::blending::fade_color_type::BLACK;
    if(spotlight_effect) saved_fade_color = color;
    if(!spotlight_effect || spotlight_suspended) bn::blending::set_fade_color(color);
#else
    (void) white;
#endif
}

void HbeManager::update_spotlight()
{
#if defined(__arm__) || defined(__thumb__)
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
    if(transition_mask_active()) return;
#endif
    if(!spotlight_effect || spotlight_actor.empty() || spotlight_uploads) return;
    if(GraphicsManager::instance().get_scene_revision() != spotlight_scene_revision)
    {
        disable_spotlight();
        return;
    }
    int x, y;
    read_follow_center(x, y);
    if(x == spotlight_x && y == spotlight_y) return;

    write_spotlight_lines(x, y, spotlight_ry);
    spotlight_effect->reload_deltas_ref();
    if(spotlight_softness
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
       && !released_spotlight_blocks
#endif
    )
        update_spotlight_mask(x, y, spotlight_rx, spotlight_ry, spotlight_softness, true, max_mask_blocks);
    spotlight_x = x;
    spotlight_y = y;
#endif
}

void HbeManager::clear_spotlight_ui_mask()
{
#if (defined(__arm__) || defined(__thumb__)) && GBA_STUDIO_FEATURE_DIALOGUE
    if(spotlight_ui_mask && !spotlight_ui_mask->empty())
    {
        spotlight_ui_mask->clear();
        if(!spotlight_softness)
        {
            auto window = bn::inside_window::sprites();
            window.set_visible(saved_sprite_window_visible);
            window.set_show_blending(saved_sprite_window_blending);
        }
    }
#endif
}

void HbeManager::update_spotlight_dialogue()
{
#if (defined(__arm__) || defined(__thumb__)) && GBA_STUDIO_FEATURE_DIALOGUE
    if(!spotlight_effect || !spotlight_effect->visible() || spotlight_suspended) return;
    const auto& dialogue = DialogueManager::instance();
    const auto dialogue_sprites = dialogue.spotlight_dialogue_sprites();
    const auto ui_sprites = dialogue.spotlight_ui_sprites();
    if(dialogue_sprites.empty() && ui_sprites.empty()) return;
    if(!spotlight_ui_mask)
    {
        auto* allocation = bn::memory::ewram_alloc(sizeof(SpotlightUiMask));
        if(!allocation) return;
        spotlight_ui_mask = new (allocation) SpotlightUiMask;
    }
    // Mask sprites share the rendered tiles and palette. Color index zero
    // remains transparent in OBJ-window mode, so padding cannot cut holes.
    const auto add_masks = [](bn::span<const bn::sprite_ptr> sprites) {
        for(const auto& sprite : sprites)
        {
            if(!sprite.visible()) continue;
            if(spotlight_ui_mask->full()) return false;
            auto mask = bn::sprite_ptr::create_optional(sprite.position(), sprite.shape_size(), sprite.tiles(), sprite.palette());
            if(!mask) return false;
            if(sprite.affine_mat())
            {
                mask->set_affine_mat(sprite.affine_mat());
                mask->set_double_size_mode(sprite.double_size_mode());
            }
            else
            {
                mask->set_horizontal_flip(sprite.horizontal_flip());
                mask->set_vertical_flip(sprite.vertical_flip());
            }
            mask->set_mosaic_enabled(sprite.mosaic_enabled());
            mask->set_bg_priority(bn::sprites::min_bg_priority());
            mask->set_z_order(bn::sprites::min_z_order());
            mask->set_window_enabled(true);
            spotlight_ui_mask->push_back(bn::move(*mask));
        }
        return true;
    };
    // Scene UI must remain above the spotlight even when a choice menu has
    // already used most of the available sprite slots for its text and frame.
    // Add it first, then spend only the remaining capacity on dialogue/menu.
    add_masks(ui_sprites);
    add_masks(dialogue_sprites);
    if(!spotlight_ui_mask->empty())
    {
        auto window = bn::inside_window::sprites();
        window.set_show_blending(false);
        window.set_visible(true);
    }
#endif
}

void HbeManager::disable_spotlight()
{
#if defined(__arm__) || defined(__thumb__)
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
    if(transition_mask_active()) return;
#endif
    if(spotlight_effect)
    {
        discard_spotlight_uploads();
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
        released_spotlight_blocks = 0;
#endif
#if GBA_STUDIO_FEATURE_DIALOGUE
        if(spotlight_ui_mask)
        {
            spotlight_ui_mask->~SpotlightUiMask();
            bn::memory::ewram_free(spotlight_ui_mask);
            spotlight_ui_mask = nullptr;
        }
#endif
        if(spotlight_softness)
        {
            bn::memory::ewram_free(spotlight_edge_widths);
            spotlight_edge_widths = nullptr;
            spotlight_mask.clear();
            spotlight_softness = 0;
            visible_mask_blocks = 0;
        }
        auto sprite_window = bn::inside_window::sprites();
        sprite_window.set_show_blending(saved_sprite_window_blending);
        sprite_window.set_visible(saved_sprite_window_visible);
        spotlight_effect.reset();
        auto inside = bn::rect_window::internal();
        inside.set_boundaries(saved_boundaries);
        inside.set_show_blending(saved_internal_blending);
        bn::window::outside().set_show_blending(saved_external_blending);
        if(!spotlight_suspended)
        {
            bn::blending::set_fade_color(saved_fade_color);
            bn::blending::set_fade_alpha(saved_fade_alpha);
        }
        spotlight_suspended = false;
        GraphicsManager::instance().apply_scene_blend();
    }
    spotlight_actor.clear();
    legacy_spotlight = false;
#endif
}

void HbeManager::disable_legacy_spotlight()
{
#if defined(__arm__) || defined(__thumb__)
    if(legacy_spotlight) disable_spotlight();
#endif
}

void HbeManager::disable()
{
#if defined(__arm__) || defined(__thumb__)
    disable_position_wave();
    mosaic_effect.reset();
    backdrop_effect.reset();
    palette_effect.reset();
    bn::green_swap::set_enabled(false);
#endif
}
