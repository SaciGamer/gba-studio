#include "dialogue_manager.h"
#include "runtime_name.h"
#include "graphics_manager.h"
#if GBA_STUDIO_FEATURE_UI_IMAGE
#include "bn_sprite_tiles_ptr.h"
#include "graphics_registry.h"
#include "sprite_animation_timing.h"
#endif
#include "resource_registry.h"
#include "variable_manager.h"
#include "bn_sprite_text_generator.h"
#include "bn_sprites.h"
#include "bn_log.h"
#include "bn_blending.h"
#include "ui_animation.h"
#include "common_variable_8x16_sprite_font.h"
#include "common_fixed_8x8_sprite_font.h"
#include "common_fixed_8x16_sprite_font.h"
#include "common_variable_8x8_sprite_font.h"
#include "common_variable_16x16_sprite_font.h"

#ifndef BN_DATA_EWRAM_BSS
#define BN_DATA_EWRAM_BSS __attribute__((section(".sbss")))
#endif
#ifndef BN_DATA_EWRAM
#define BN_DATA_EWRAM __attribute__((section(".ewram")))
#endif

namespace
{
    constexpr int max_dialogue_bytes = 255;
    constexpr int max_dialogue_lines = 256;
    BN_DATA_EWRAM_BSS uint8_t dialogue_line_starts[max_dialogue_lines] = {};
    // The renderer owns fixed-capacity sprite storage. Keep the singleton in
    // EWRAM so it doesn't consume the IWRAM reserved for the GBA stack.
    BN_DATA_EWRAM DialogueManager dialogue_manager_instance;

    int utf8_sequence_size(unsigned char first)
    {
        if((first & 0x80) == 0) return 1;
        if((first & 0xE0) == 0xC0) return 2;
        if((first & 0xF0) == 0xE0) return 3;
        if((first & 0xF8) == 0xF0) return 4;
        return 1;
    }

    template<int MaxSize>
    uint32_t utf8_codepoint(const bn::string<MaxSize>& value, int start, int size)
    {
        const unsigned char first = static_cast<unsigned char>(value[start]);
        if(size == 1) return first;
        uint32_t result = first & (size == 2 ? 0x1F : size == 3 ? 0x0F : 0x07);
        for(int offset = 1; offset < size; ++offset)
            result = (result << 6) | (static_cast<unsigned char>(value[start + offset]) & 0x3F);
        return result;
    }

    bool is_combining_mark(uint32_t value)
    {
        return (value >= 0x0300 && value <= 0x036F) ||
               (value >= 0x0591 && value <= 0x05BD) || value == 0x05BF ||
               (value >= 0x05C1 && value <= 0x05C2) ||
               (value >= 0x0610 && value <= 0x061A) ||
               (value >= 0x064B && value <= 0x065F) || value == 0x0670 ||
               (value >= 0x06D6 && value <= 0x06ED) ||
               (value >= 0x0730 && value <= 0x074A);
    }

    bool utf8_continuation(unsigned char value);

    template<int MaxSize>
    int previous_utf8_start(const bn::string<MaxSize>& value, int end)
    {
        int start = end - 1;
        while(start > 0 && utf8_continuation(static_cast<unsigned char>(value[start]))) --start;
        return start;
    }

    template<int MaxSize>
    void reverse_rtl_line(bn::string<MaxSize>& value)
    {
        bn::string<MaxSize> reversed;
        int end = value.size();
        while(end > 0)
        {
            int character_start = previous_utf8_start(value, end);
            const int character_size = end - character_start;
            if(is_combining_mark(utf8_codepoint(value, character_start, character_size)))
            {
                const int marks_end = end;
                int marks_start = character_start;
                while(marks_start > 0)
                {
                    const int previous_start = previous_utf8_start(value, marks_start);
                    if(!is_combining_mark(utf8_codepoint(value, previous_start, marks_start - previous_start))) break;
                    marks_start = previous_start;
                }
                if(marks_start > 0)
                {
                    const int base_start = previous_utf8_start(value, marks_start);
                    for(int index = base_start; index < marks_start; ++index) reversed.push_back(value[index]);
                    for(int index = marks_start; index < marks_end; ++index) reversed.push_back(value[index]);
                    end = base_start;
                    continue;
                }
            }
            for(int index = character_start; index < end; ++index) reversed.push_back(value[index]);
            end = character_start;
        }
        value = reversed;
    }

    // Offscreen glyphs must not consume OAM/tiles. Keep the advance of the
    // selected font, including spaces, and retain partially visible glyphs.
    bool generate_screen_text(bn::sprite_text_generator& generator, int x, int y,
                              const bn::string_view& text, bn::ivector<bn::sprite_ptr>& output,
                              bool retry_with_shared_glyphs = false, int measured_width = -1)
    {
        const int height = generator.font().item().shape_size().height();
        if(y >= 160 || y + height <= 0 || x >= 240 || text.empty()) return true;
        bn::string<256> clipped;
        bn::string_view visible_text = text;
        int first_x = x;
        if(x < 0 || measured_width < 0 || x + measured_width > 240)
        {
            int position = x;
            const int text_size = text.size();
            for(int index = 0; index < text_size && position < 240;)
            {
                const int size = utf8_sequence_size(static_cast<unsigned char>(text[index]));
                if(index + size > text_size) break;
                const bn::string_view glyph(text.data() + index, size);
                const int advance = generator.width(glyph);
                if(position + advance > 0)
                {
                    if(clipped.empty()) first_x = position;
                    for(char byte : glyph) clipped.push_back(byte);
                }
                position += advance;
                index += size;
            }
            visible_text = clipped;
        }
        const int start = output.size();
        if(visible_text.empty() || generator.generate_top_left_optional(first_x, y, visible_text, output)) return true;
        // Optional generation may leave a partial line behind. Roll it back.
        while(output.size() > start) output.pop_back();
        if(retry_with_shared_glyphs)
        {
            // Packed text needs fresh, contiguous OBJ tiles. Bitmap scenes
            // reserve half of OBJ VRAM, so reuse the font's glyph tiles when
            // the packed allocation fails, at the cost of more OAM entries.
            generator.set_one_sprite_per_character(true);
            const bool generated = generator.generate_top_left_optional(first_x, y, visible_text, output);
            generator.set_one_sprite_per_character(false);
            return generated;
        }
        return false;
    }

    bool utf8_continuation(unsigned char value)
    {
        return (value & 0xC0) == 0x80;
    }

    bn::string<256> sanitize_utf8(const bn::string<256>& source)
    {
        bn::string<256> result;
        for(int index = 0; index < source.size();)
        {
            const unsigned char first = static_cast<unsigned char>(source[index]);
            int sequence_size = 0;
            if(first <= 0x7F) sequence_size = 1;
            else if(first >= 0xC2 && first <= 0xDF) sequence_size = 2;
            else if(first >= 0xE0 && first <= 0xEF) sequence_size = 3;
            else if(first >= 0xF0 && first <= 0xF4) sequence_size = 4;
            else
            {
                ++index;
                continue;
            }

            if(index + sequence_size > source.size()) break;
            bool valid = true;
            for(int offset = 1; offset < sequence_size; ++offset)
            {
                if(!utf8_continuation(static_cast<unsigned char>(source[index + offset])))
                {
                    valid = false;
                    break;
                }
            }
            if(!valid)
            {
                ++index;
                continue;
            }
            if(result.size() + sequence_size > max_dialogue_bytes) break;
            for(int offset = 0; offset < sequence_size; ++offset) result.push_back(source[index + offset]);
            index += sequence_size;
        }
        return result;
    }

    int dialogue_page_count(const bn::string<256>& value)
    {
        constexpr int page_size = 255;
        int pages = 0;
        int start = 0;
        while(start < value.size())
        {
            ++pages;
            int end = bn::min(start + page_size, value.size());
            while(end < value.size() && end > start &&
                  utf8_continuation(static_cast<unsigned char>(value[end])))
                --end;
            if(end <= start) end = bn::min(start + page_size, value.size());
            start = end;
        }
        return bn::max(1, pages);
    }

    void append_utf8_limited(bn::istring& target, const char* value, bool skip_carriage_return)
    {
        if(!value) return;
        for(int index = 0; value[index] != '\0';)
        {
            const int sequence_size = utf8_sequence_size(static_cast<unsigned char>(value[index]));
            if(skip_carriage_return && value[index] == '\r') { ++index; continue; }
            if(sequence_size >= target.available()) return;
            for(int byte_index = 0; byte_index < sequence_size; ++byte_index)
                if(value[index + byte_index] == '\0') return;
            for(int byte_index = 0; byte_index < sequence_size && value[index + byte_index] != '\0'; ++byte_index)
                target.push_back(value[index + byte_index]);
            index += sequence_size;
        }
    }

    void interpolate_into(bn::istring& result, const char* source, bool skip_carriage_return = false)
    {
        result.clear();
        for(int i = 0; source && source[i] != '\0'; ++i)
        {
            if(source[i] == '$' && source[i + 1] == '{')
            {
                int end = i + 2;
                while(source[end] && source[end] != '}') ++end;
                if(source[end] == '}' && end - (i + 2) <= 63)
                {
                    bn::string<64> id;
                    for(int j = i + 2; j < end; ++j) id.push_back(source[j]);
                    const VariableDefinition* definition = VariableManager::instance().find(id.c_str());
                    if(definition)
                    {
                        if(definition->type == VariableType::number) append_utf8_limited(result, bn::to_string<16>(VariableManager::instance().get_number(id.c_str())).c_str(), skip_carriage_return);
                        else if(definition->type == VariableType::boolean) append_utf8_limited(result, VariableManager::instance().get_boolean(id.c_str()) ? "true" : "false", skip_carriage_return);
                        else append_utf8_limited(result, VariableManager::instance().get_string(id.c_str()), skip_carriage_return);
                        i = end;
                        continue;
                    }
                }
                // A complete reference is metadata even when its variable is
                // missing. Never display the reference itself as literal text.
                if(source[end] == '}') { i = end; continue; }
            }
            const int sequence_size = utf8_sequence_size(static_cast<unsigned char>(source[i]));
            if(skip_carriage_return && source[i] == '\r') continue;
            if(sequence_size >= result.available()) break;
            for(int byte_index = 0; byte_index < sequence_size; ++byte_index)
                if(source[i + byte_index] == '\0') return;
            for(int byte_index = 0; byte_index < sequence_size && source[i + byte_index] != '\0'; ++byte_index)
                result.push_back(source[i + byte_index]);
            i += sequence_size - 1;
        }
    }

    bn::string<256> interpolate(const char* source)
    {
        bn::string<256> result;
        interpolate_into(result, source);
        return result;
    }
}

DialogueManager& DialogueManager::instance()
{
    return dialogue_manager_instance;
}

bool DialogueManager::show_variable_text(const VariableTextEventData& data)
{
    if(!data.variable_id || !data.variable_id[0]) return false;
    variable_text = data;
    variable_text_visible = true;
    return true;
}

#if GBA_STUDIO_FEATURE_UI
DialogueManager::UiElementState* DialogueManager::get_or_create_ui(const char* id)
{
    for(UiElementState& state : ui_elements)
        if(state.id && bn::string_view(state.id) == id) return &state;
    for(UiElementState& state : ui_elements)
        if(!state.id) {
            state.id = id;
            return &state;
        }
    BN_LOG("[UI] Element capacity exhausted id=", id);
    return nullptr;
}

#if GBA_STUDIO_FEATURE_UI_IMAGE
namespace {
    int ui_image_parts(const Sprites& image)
    {
        return bn::max(1, image.composite_columns) * bn::max(1, image.composite_rows);
    }

    bool ui_image_clip_fits(const SpriteAnimationDefinition& clip, int parts, int graphics_count)
    {
        if(!clip.frames || clip.frames_count <= 0) return false;
        for(int i = 0; i < clip.frames_count; ++i)
            if(clip.frames[i] < 0 || clip.frames[i] > graphics_count - parts) return false;
        return true;
    }

    const SpriteAnimationDefinition* ui_image_idle(const Sprites& image, int graphics_count)
    {
        const SpriteAnimationDefinition* best = nullptr;
        int best_rank = -1;
        for(int i = 0; image.animations && i < image.animations_count; ++i) {
            const auto& clip = image.animations[i];
            const bn::string_view key(clip.key() ? clip.key() : "");
            const bn::string_view type(clip.animation_type ? clip.animation_type : "");
            if(type != "idle" && key != "idle" && key != "idle-right" && key != "idle-left" && key != "idle-up" && key != "idle-down") continue;
            const bn::string_view default_state(image.animations[0].state_id ? image.animations[0].state_id : "");
            const int rank = (clip.state_id && default_state == clip.state_id ? 3 : 0) + (key == "idle" ? 2 : key == "idle-right" ? 1 : 0);
            if(rank > best_rank && ui_image_clip_fits(clip, ui_image_parts(image), graphics_count)) {
                best = &clip;
                best_rank = rank;
            }
        }
        return best;
    }
}

bool DialogueManager::set_ui_image(const UiSetImageEventData& data)
{
    if(!data.ui_id || !data.sprite_id || !data.sprite_id[0]) return false;
    const auto* image = get_sprite_by_id(bn::string<64>(data.sprite_id));
    if(!image || !image->graphics_name) {
        BN_LOG("[UI] Sprite resource missing id=", data.sprite_id);
        return false;
    }
    const auto item = get_sprite_item_from_name(bn::string<64>(image->graphics_name));
    if(!item) return false;
    auto* state = get_or_create_ui(data.ui_id);
    if(!state) return false;
    // Keep the existing position fields shared with Move UI.
    state->text = {data.ui_id, nullptr, data.x, data.y, nullptr};
    state->image = image;
    state->image_clip = ui_image_idle(*image, item->tiles_item().graphics_count());
    state->image_frame = state->image_elapsed = 0;
    state->image_speed = bn::clamp(image->animation_speed, 0, 60);
    state->image_playback = UiElementState::ImagePlayback::loop;
    state->image_reverse = false;
    state->image_starting = true;
    state->visible = true;
    state->dirty = true;
    last_ui_id = data.ui_id;
    return true;
}

bool DialogueManager::render_ui_image(const UiElementState& state)
{
    const auto& image = *state.image;
    const auto item = get_sprite_item_from_name(bn::string<64>(image.graphics_name));
    const int columns = bn::max(1, image.composite_columns);
    const int rows = bn::max(1, image.composite_rows);
    const int count = columns * rows;
    const int frame = state.image_clip ? state.image_clip->frames[state.image_frame] : image.idle_frame;
    if(!item || count > ui_rendered_sprites.available() ||
       frame < 0 || frame > item->tiles_item().graphics_count() - count)
        return false;
    for(int part = 0; part < count; ++part) {
        // The editor uses screen-space top-left coordinates. Butano positions
        // sprites by their centers relative to the center of the screen.
        const int x = state.text.x - 120 + (part % columns) * image.frame_width + image.frame_width / 2;
        const int y = state.text.y - 80 + (part / columns) * image.frame_height + image.frame_height / 2;
        auto sprite = item->create_sprite_optional(x, y, frame + part);
        if(!sprite) return false;
        sprite->set_bg_priority(0);
        sprite->set_z_order(-2);
        ui_rendered_sprites.push_back(bn::move(*sprite));
    }
    return true;
}

bool DialogueManager::replace_ui_image_tiles(const UiElementState& state, int frame)
{
    if(!state.rendered || state.dirty) return true; // The next render will create the chosen frame.
    const int previous = state.image_clip ? state.image_clip->frames[state.image_frame] : state.image->idle_frame;
    if(frame == previous) return true;
    const auto item = get_sprite_item_from_name(bn::string<64>(state.image->graphics_name));
    const int parts = state.sprite_count;
    if(!item || parts <= 0 || state.sprite_start < 0 || state.sprite_start + parts > ui_rendered_sprites.size() ||
       frame < 0 || frame > item->tiles_item().graphics_count() - parts) return false;
    // Stage only the next tiles. Keep the displayed frame intact if OBJ VRAM is exhausted.
    bn::vector<bn::sprite_tiles_ptr, 128> next_tiles;
    for(int part = 0; part < parts; ++part) {
        auto tiles = item->tiles_item().create_tiles_optional(frame + part);
        if(!tiles) return false;
        next_tiles.push_back(bn::move(*tiles));
    }
    for(int part = 0; part < parts; ++part)
        ui_rendered_sprites[state.sprite_start + part].set_tiles(bn::move(next_tiles[part]));
    return true;
}

bool DialogueManager::animate_ui_image(const UiImageAnimationEventData& data)
{
    if(!data.ui_id || !data.action) return false;
    using Playback = UiElementState::ImagePlayback;
    const bn::string_view action(data.action);
    for(UiElementState& state : ui_elements) if(state.image && state.id && bn::string_view(state.id) == data.ui_id) {
        if(action == "stop") { state.image_playback = Playback::stopped; return true; }
        if(action == "speed") {
            if(data.speed < 0 || data.speed > 60) return false;
            state.image_speed = data.speed;
            state.image_elapsed = 0;
            return true;
        }
        const bool idle = action == "idle", loop = action == "loop", once = action == "once", fixed = action == "frame";
        if(!idle && !loop && !once && !fixed) return false;
        const auto& image = *state.image;
        const auto item = get_sprite_item_from_name(bn::string<64>(image.graphics_name));
        if(!item) return false;
        const int graphics_count = item->tiles_item().graphics_count();
        const SpriteAnimationDefinition* clip = idle ? ui_image_idle(image, graphics_count) : nullptr;
        if(!idle) {
            if(!data.state_id || !data.animation_id) return false;
            for(int i = 0; image.animations && i < image.animations_count; ++i) {
                const auto& candidate = image.animations[i];
                if(candidate.state_id && bn::string_view(candidate.state_id) == data.state_id &&
                   candidate.animation_id && bn::string_view(candidate.animation_id) == data.animation_id) {
                    clip = &candidate;
                    break;
                }
            }
            if(!clip || !ui_image_clip_fits(*clip, ui_image_parts(image), graphics_count)) return false;
        }
        const bool reverse = (loop || once) && data.reverse;
        const int frame = fixed ? data.frame : reverse ? clip->frames_count - 1 : 0;
        if(clip && (frame < 0 || frame >= clip->frames_count)) return false;
        if((loop || once) && (data.speed < 0 || data.speed > 60)) return false;
        if(!replace_ui_image_tiles(state, clip ? clip->frames[frame] : image.idle_frame)) return false;
        state.image_clip = clip;
        state.image_frame = frame;
        state.image_elapsed = 0;
        if(idle) state.image_speed = bn::clamp(image.animation_speed, 0, 60);
        if(loop || once) state.image_speed = data.speed;
        state.image_playback = fixed ? Playback::stopped : once ? Playback::once : Playback::loop;
        state.image_reverse = reverse;
        state.image_starting = true;
        return true;
    }
    BN_LOG("[UI] Image animation target not found: ", data.ui_id);
    return false;
}

void DialogueManager::advance_ui_image(UiElementState& state)
{
    if(!state.visible || state.hidden) return;
    if(state.image_starting) { state.image_starting = false; return; }
    using Playback = UiElementState::ImagePlayback;
    const auto* clip = state.image_clip;
    if(!clip || clip->frames_count <= 1 || state.image_speed == 0 || state.image_playback == Playback::stopped) return;
    if(++state.image_elapsed < sprite_animation::updates_per_frame(state.image_speed)) return;
    state.image_elapsed = 0;
    int next = state.image_frame + (state.image_reverse ? -1 : 1);
    if(next < 0 || next >= clip->frames_count) {
        if(state.image_playback == Playback::once) { state.image_playback = Playback::stopped; return; }
        next = state.image_reverse ? clip->frames_count - 1 : 0;
    }
    if(replace_ui_image_tiles(state, clip->frames[next])) state.image_frame = next;
}
#endif

bool DialogueManager::set_ui_text(const UiSetTextEventData& data)
{
    if(!data.ui_id || !data.text)
    {
        BN_LOG("[UI] Set UI Text missing id/text");
        return false;
    }
    auto* state = get_or_create_ui(data.ui_id);
    if(!state) return false;
#if GBA_STUDIO_FEATURE_UI_IMAGE
    state->image = nullptr;
#endif
    state->text = data;
    state->visible = data.text[0] != '\0';
    state->dirty = true;
    last_ui_id = data.ui_id;
    return true;
}

bool DialogueManager::set_ui_value(const UiSetValueEventData& data)
{
    if(!data.ui_id) return false;
    auto* state = get_or_create_ui(data.ui_id);
    if(!state) return false;
    state->storage.clear();
    if(data.label) state->storage = data.label;
    if(!state->storage.empty()) state->storage += ": ";
    state->storage += bn::to_string<16>(data.value);
    last_ui_id = data.ui_id;
    UiSetTextEventData text_data{ data.ui_id, state->storage.c_str(), data.x, data.y, data.font };
    return set_ui_text(text_data);
}

#if GBA_STUDIO_FEATURE_UI_ANIMATION
bool DialogueManager::animate_ui(const UiAnimateEventData& data)
{
    if(!data.ui_id)
    {
        BN_LOG("[UI] Animate missing target id");
        return false;
    }
    const char* target_id = bn::string<64>(data.ui_id) == "__LAST_UI__" ? last_ui_id : data.ui_id;
    for(UiElementState& state : ui_elements) if(target_id && state.id && bn::string<64>(state.id) == target_id && state.visible)
    {
        const bn::string<8> animation = data.animation ? data.animation : "move";
        if(animation != "move" && animation != "blink" && animation != "wave" && animation != "fade") return false;
        if(animation == "wave")
        {
            state.wave_active = true;
            state.wave_phase = state.wave_elapsed = 0;
            state.wave_speed_units = bn::clamp(data.speed_units, 1, 160);
            state.wave_duration = data.duration_frames;
            state.dirty = true; // Wave requires one sprite per glyph.
        }
        else if(animation == "fade")
        {
            // GBA transparency has one hardware coefficient. Transfer ownership
            // explicitly, returning a previous UI to full opacity.
            for(UiElementState& other : ui_elements) other.fade_active = false;
            state.fade_active = true;
            state.fade_phase = state.fade_elapsed = 0;
            state.fade_speed_units = bn::clamp(data.speed_units, 1, 160);
            state.fade_duration = data.duration_frames;
        }
        else if(animation == "blink")
        {
            state.blink_active = true;
            state.blink_visible = true;
            state.blink_tick = 0;
            state.blink_elapsed = 0;
            state.blink_speed_units = bn::max(1, data.speed_units);
            state.blink_duration = data.duration_frames;
        }
        else
        {
            state.move_active = true;
            state.start_x = state.text.x; state.start_y = state.text.y;
            state.target_x = bn::clamp(data.x, 0, 240); state.target_y = bn::clamp(data.y, 0, 160);
            state.move_elapsed = 0;
            state.move_speed_units = bn::max(1, data.speed_units);
            state.move_speed_accumulator = 0;
        }
        BN_LOG("[UI] Animate started id=", target_id, " type=", data.animation, " speed_units=", data.speed_units);
        return true;
    }
    BN_LOG("[UI] Animate target not found or hidden: ", target_id);
    return false;
}

#endif
bool DialogueManager::set_ui_hidden(const UiTargetEventData& data, bool hidden)
{
    if(!data.ui_id || !data.ui_id[0])
    {
        BN_LOG("[UI] Visibility missing target id");
        return false;
    }
    for(UiElementState& state : ui_elements) if(state.id && bn::string<64>(state.id) == data.ui_id)
    {
        state.hidden = hidden;
        if(hidden) release_ui_sprites(state);
#if GBA_STUDIO_FEATURE_UI_ANIMATION
        apply_ui_animation_sprites();
#endif
        return true;
    }
    BN_LOG("[UI] Visibility target not found: ", data.ui_id);
    return false;
}

void DialogueManager::release_ui_sprites(UiElementState& state)
{
    const int start = state.sprite_start;
    const int count = state.sprite_count;
    const int end = start + count;
    const int cache_size = ui_rendered_sprites.size();
    if(count > 0 && start >= 0 && end <= cache_size)
    {
#if GBA_STUDIO_FEATURE_UI_ANIMATION
        for(int index = end; index < cache_size; ++index) ui_wave_offsets[index - count] = ui_wave_offsets[index];
#endif
        ui_rendered_sprites.erase(ui_rendered_sprites.begin() + start, ui_rendered_sprites.begin() + end);
        for(UiElementState& other : ui_elements)
            if(&other != &state && other.sprite_start >= end) other.sprite_start -= count;
    }
    state.sprite_start = 0;
    state.sprite_count = 0;
    state.sprites_visible = false;
    state.rendered = false;
}

bool DialogueManager::destroy_ui(const UiTargetEventData& data)
{
    if(!data.ui_id || !data.ui_id[0])
    {
        BN_LOG("[UI] Destroy missing target id");
        return false;
    }
    for(UiElementState& state : ui_elements) if(state.id && bn::string<64>(state.id) == data.ui_id)
    {
        release_ui_sprites(state);
        if(last_ui_id && bn::string<64>(last_ui_id) == state.id) last_ui_id = nullptr;
        // Reset text ownership, visibility, both animations, timers and ranges;
        // removing the id also makes this slot reusable by a later Set UI Text.
        state = UiElementState{};
#if GBA_STUDIO_FEATURE_UI_ANIMATION
        apply_ui_animation_sprites();
#endif
        return true;
    }
    BN_LOG("[UI] Destroy target not found: ", data.ui_id);
    return false;
}

#if GBA_STUDIO_FEATURE_UI_ANIMATION
bool DialogueManager::stop_ui_animation(const UiAnimationStopEventData& data)
{
    if(!data.ui_id)
    {
        BN_LOG("[UI] Stop animation missing target id");
        return false;
    }
    for(UiElementState& state : ui_elements) if(state.id && bn::string<64>(state.id) == data.ui_id)
    {
        state.move_active = false;
        state.blink_active = false;
        state.blink_visible = true;
        state.wave_active = false;
        state.fade_active = false;
        apply_ui_animation_sprites();
        BN_LOG("[UI] Animation stopped id=", data.ui_id);
        return true;
    }
    BN_LOG("[UI] Stop animation target not found: ", data.ui_id);
    return false;
}

void DialogueManager::apply_ui_animation_sprites()
{
    int opacity = -1;
    const bool screen_fading = bn::blending::fade_alpha() > 0;
    for(UiElementState& ui : ui_elements)
    {
        if(!ui.id) continue;
        if(ui.fade_active && ui.should_show()) opacity = ui_animation::opacity(ui.fade_phase);
        const int end = ui.sprite_start + ui.sprite_count;
        const int cache_size = ui_rendered_sprites.size();
        if(ui.sprite_start < 0 || ui.sprite_count < 0 || end > cache_size) continue;
        for(int index = ui.sprite_start; index < end; ++index)
        {
            auto& sprite = ui_rendered_sprites[index];
            const int offset = ui.wave_active ? ui_animation::wave_y(ui.wave_phase, index - ui.sprite_start) : 0;
            sprite.set_y(sprite.y() - ui_wave_offsets[index] + offset);
            ui_wave_offsets[index] = int8_t(offset);
            sprite.set_blending_enabled(screen_fading || (ui.fade_active && ui.should_show() && !GraphicsManager::instance().local_fade_running()));
        }
    }
    GraphicsManager::instance().set_ui_fade_opacity(opacity);
}

#endif
void DialogueManager::render_ui_text()
{
    // Reclaim every hidden/changed UI before allocating visible text. Retain
    // logical state (including blink/move phase) for later reconstruction.
    for(UiElementState& ui : ui_elements)
        if(ui.id && (ui.dirty || !ui.should_show())) release_ui_sprites(ui);

    for(UiElementState& ui : ui_elements)
    {
        if(!ui.id) continue;
#if GBA_STUDIO_FEATURE_UI_IMAGE
        if(ui.image) {
            advance_ui_image(ui);
            ui.dirty = false;
            if(ui.should_show() && !ui.rendered) {
                ui.sprite_start = ui_rendered_sprites.size();
                ui.rendered = render_ui_image(ui);
                ui.sprite_count = ui_rendered_sprites.size() - ui.sprite_start;
#if GBA_STUDIO_FEATURE_UI_ANIMATION
                for(int index = ui.sprite_start; index < ui.sprite_start + ui.sprite_count; ++index) ui_wave_offsets[index] = 0;
#endif
                if(!ui.rendered) {
                    release_ui_sprites(ui);
                    BN_LOG("[UI] Sprite generation failed id=", ui.id, " sprite=", ui.image->id);
                }
                ui.sprites_visible = ui.rendered;
            }
#if !GBA_STUDIO_FEATURE_UI_ANIMATION
            const bool screen_fading = bn::blending::fade_alpha() > 0;
            for(int index = ui.sprite_start; index < ui.sprite_start + ui.sprite_count; ++index)
                ui_rendered_sprites[index].set_blending_enabled(screen_fading);
#endif
            continue;
        }
#endif
        const bool should_show = ui.should_show() && ui.text.text && ui.text.text[0];
        ui.dirty = false;
        if(!ui.rendered && should_show)
        {
            // A UI hidden before its first render is generated later, after
            // any existing cached sprites, rather than at its old empty range.
            ui.sprite_start = ui_rendered_sprites.size();
            BN_LOG("[UI] render text begin id=", ui.id, " cache=", ui_rendered_sprites.size());
            const bn::sprite_font* selected_font = &common::fixed_8x16_sprite_font;
            if(ui.text.font && ui.text.font[0] == 'f')
                selected_font = ui.text.font[7] == '8' ? &common::fixed_8x8_sprite_font : &common::fixed_8x16_sprite_font;
            else if(ui.text.font && ui.text.font[8] == '1') selected_font = &common::variable_16x16_sprite_font;
            else if(ui.text.font && ui.text.font[10] == '8') selected_font = &common::variable_8x8_sprite_font;
            else if(ui.text.font) selected_font = &common::variable_8x16_sprite_font;
            BN_LOG("[UI] render font selected id=", ui.id, " font=", ui.text.font ? ui.text.font : "(default)", " pos=", ui.text.x, ",", ui.text.y);
            bn::sprite_text_generator generator(*selected_font);
#if GBA_STUDIO_FEATURE_UI_ANIMATION
            generator.set_one_sprite_per_character(ui.wave_active);
#endif
            generator.set_bg_priority(0);
            generator.set_z_order(-2);
            BN_LOG("[UI] render generator ready id=", ui.id, " cache=", ui_rendered_sprites.size());
            const bn::string<256> render_text = sanitize_utf8(interpolate(ui.text.text));
            // The editor accepts multiline UI text. Butano's text generator handles
            // one line at a time and treats '\n' as an invalid character, so split
            // the text here just like the dialogue renderer does.
            const int line_height = selected_font->item().shape_size().height();
            int line_y = ui.text.y;
            int line_number = 0;
            bool generated = true;
            bn::string<256> render_line;
            for(int text_index = 0; text_index <= render_text.size(); ++text_index)
            {
                const char character = text_index < render_text.size() ? render_text[text_index] : '\n';
                if(character == '\r') continue;
                if(character == '\n')
                {
                    if(!render_line.empty())
                    {
                        BN_LOG("[UI] render line begin id=", ui.id, " line=", line_number, " chars=", render_line.size());
                        BN_LOG("[UI] render line text id=", ui.id, " text=", render_line.c_str(),
                               " graphics=", selected_font->item().tiles_item().graphics_count(),
                               " tiles_per_glyph=", selected_font->item().tiles_item().tiles_count_per_graphic());
                        const int line_width = generator.width(render_line);
                        BN_LOG("[UI] render line measured id=", ui.id, " width=", line_width);
                        generated = generate_screen_text(generator, ui.text.x, line_y, render_line, ui_rendered_sprites) && generated;
                        BN_LOG("[UI] render line generated id=", ui.id, " cache=", ui_rendered_sprites.size());
                    }
                    render_line.clear();
                    line_y += line_height;
                    ++line_number;
                    continue;
                }
                if(static_cast<unsigned char>(character) < 32 && character != '\t') continue;
                render_line.push_back(character);
            }
            ui.sprite_count = ui_rendered_sprites.size() - ui.sprite_start;
#if GBA_STUDIO_FEATURE_UI_ANIMATION
            for(int index = ui.sprite_start; index < ui.sprite_start + ui.sprite_count; ++index) ui_wave_offsets[index] = 0;
#endif
            ui.sprites_visible = ui.sprite_count > 0;
            ui.rendered = generated;
            if(!generated) release_ui_sprites(ui);
            BN_LOG("[UI] render text complete id=", ui.id, " generated=", generated, " lines=", line_number, " sprites=", ui.sprite_count, " cache=", ui_rendered_sprites.size());
            if(!generated) BN_LOG("[UI] Sprite generation failed id=", ui.id, " text=", ui.text.text);
        }
        if(ui.sprites_visible != should_show)
        {
#if GBA_STUDIO_FEATURE_UI_ANIMATION
            if(ui.blink_active)
                BN_LOG("[UI] blink visibility begin id=", ui.id, " visible=", should_show, " sprite_count=", ui.sprite_count);
#endif
            const int cache_size = ui_rendered_sprites.size();
            if(ui.sprite_start >= 0 && ui.sprite_count >= 0 && ui.sprite_start <= cache_size &&
               ui.sprite_count <= cache_size - ui.sprite_start)
            {
                for(int index = ui.sprite_start; index < ui.sprite_start + ui.sprite_count; ++index)
                    ui_rendered_sprites[index].set_visible(should_show);
                ui.sprites_visible = should_show;
            }
            else
            {
                BN_LOG("[UI] skip visibility update with invalid cache range id=", ui.id,
                       " start=", ui.sprite_start, " count=", ui.sprite_count, " cache=", cache_size);
            }
#if GBA_STUDIO_FEATURE_UI_ANIMATION
            if(ui.blink_active) BN_LOG("[UI] blink visibility complete id=", ui.id);
#endif
        }
    }
}

#endif
void DialogueManager::render_variable_text()
{
    if(!variable_text_visible || !variable_text.variable_id) return;
    const VariableDefinition* definition = VariableManager::instance().find(variable_text.variable_id);
    if(!definition) return;

    bn::string<256> value;
    if(definition->type == VariableType::number) value = bn::to_string<16>(VariableManager::instance().get_number(variable_text.variable_id));
    else if(definition->type == VariableType::boolean) value = VariableManager::instance().get_boolean(variable_text.variable_id) ? "true" : "false";
    else value = VariableManager::instance().get_string(variable_text.variable_id);

    const bn::sprite_font* selected_font = &common::variable_8x16_sprite_font;
    if(variable_text.font && variable_text.font[0] == '1') selected_font = &common::variable_16x16_sprite_font;
    else if(variable_text.font && variable_text.font[10] == '8') selected_font = &common::variable_8x8_sprite_font;
    bn::sprite_text_generator generator(*selected_font);
    generator.set_bg_priority(0);
    generator.set_z_order(-2);
    // Variable text coordinates are local to the 240x160 screen, like UI text.
    const int screen_x = variable_text.x;
    const int screen_y = variable_text.y;
    if(!value.empty())
    {
        (void) generate_screen_text(generator, screen_x, screen_y, value, rendered_sprites);
    }
}

void DialogueManager::load_page()
{
    cached_dialogue_reveal_count = -1;
    if(paged_dialogue)
    {
        text.clear();
        int end = bn::min(page_start + max_dialogue_bytes, paged_text.size());
        while(end < paged_text.size() && end > page_start &&
              utf8_continuation(static_cast<unsigned char>(paged_text[end]))) --end;
        for(int index = page_start; index < end; ++index) text.push_back(paged_text[index]);
        reveal_count = animate_text ? 0 : text.size();
        reveal_tick = 0;
        page_break = text.size();
        page_ready = false;
        pause_playback.reset(nullptr);
        return;
    }
    constexpr int page_size = 255;
    text.clear();
    int start = 0;
    for(int page = 0; page < page_index; ++page)
    {
        int page_end = bn::min(start + page_size, full_text.size());
        while(page_end < full_text.size() && page_end > start &&
              utf8_continuation(static_cast<unsigned char>(full_text[page_end])))
            --page_end;
        if(page_end <= start) page_end = bn::min(start + page_size, full_text.size());
        start = page_end;
    }
    int end = bn::min(start + page_size, full_text.size());
    while(end < full_text.size() && end > start &&
          utf8_continuation(static_cast<unsigned char>(full_text[end])))
        --end;
    if(end <= start) end = bn::min(start + page_size, full_text.size());
    for(int index = start; index < end; ++index) text.push_back(full_text[index]);
    reveal_count = animate_text ? 0 : text.size();
    reveal_tick = 0;
}

bool DialogueManager::show(const char* value, const char* font, bool frame, bool rtl, const char* horizontal, const char* vertical, bool animate, const char* speed, bool manual, const char* avatar, int avatar_size_value, const char* avatar_placement_value, const char* avatar_anchor_value, int avatar_x_value, int avatar_y_value, const char* direction, const char* actor_id, bool confirm_every_three_lines, const UiImageAnimationEventData* initial_animation)
{
    if(confirm_every_three_lines) manual = false;
    const bool replacing = visible && manual_close;
    if(!replacing && manual && choice_visible) hide();
    if(close_finished && !manual)
    {
        close_finished = false;
        acknowledged = false;
        return true;
    }
    if(visible && closing) return false;
    if(visible && acknowledged)
    {
        acknowledged = false;
        if(paged_dialogue ? page_start + page_break < paged_text.size() : page_index + 1 < page_count)
        {
            if(paged_dialogue) page_start += page_break;
            ++page_index;
            load_page();
            return false;
        }
        closing = true;
        frame_animation = 8;
        return false;
    }
    if((visible && !replacing) || !value || !value[0]) return false;
    // Stream the ROM template, expanding references before applying the output
    // budget. Template metadata never occupies the 255-byte display buffer.
    paged_dialogue = confirm_every_three_lines;
    if(paged_dialogue) interpolate_into(paged_text, value, true);
    else full_text = sanitize_utf8(interpolate(value));
    page_start = 0;
    dialogue_font = font && font[0] ? font : "fixed8x16";
    avatar_image = avatar && avatar[0] ? avatar : "";
    select_portrait_animation(direction, actor_id);
    if(initial_animation && !portrait_playback.command(*initial_animation))
        BN_LOG("[DIALOGUE] Initial portrait animation is unavailable.");
    avatar_size = avatar_size_value == 32 ? 32 : 16;
    avatar_placement = avatar_placement_value && avatar_placement_value[0] ? avatar_placement_value : "inside";
    avatar_anchor = avatar_anchor_value && avatar_anchor_value[0] ? avatar_anchor_value : "top-left";
    avatar_x = bn::clamp(avatar_x_value, 0, 240 - avatar_size);
    avatar_y = bn::clamp(avatar_y_value, 0, 160 - avatar_size);
    show_frame = frame;
    right_to_left = rtl;
    horizontal_align = horizontal ? horizontal : "center";
    vertical_align = vertical ? vertical : "bottom";
    animate_text = animate;
    animation_interval = speed && speed[0] == 's' ? 4 : (speed && speed[0] == 'f' ? 1 : 2);
    page_index = 0;
    page_count = paged_dialogue ? 1 : dialogue_page_count(full_text);
    load_page();
    closing = false;
    close_finished = false;
    acknowledged = false;
    frame_animation = show_frame && !replacing ? 0 : 8;
    frame_tick = 0;
    visible = true;
    manual_close = manual;
    return manual;
}

bool DialogueManager::set_ui_images(const DialogueSkinEventData& data)
{
    if(data.change_cursor && (!data.cursor_image || !data.cursor_image[0])) return false;
    if(data.change_frame && (!data.frame_image || !data.frame_image[0])) return false;
    if(data.change_cursor) cursor_image_override = data.cursor_image;
    if(data.change_frame) frame_image_override = data.frame_image;
    if(data.change_cursor || data.change_frame) clear_rendered();
    return true;
}

bool DialogueManager::acknowledge()
{
    if(!visible || manual_close || closing || acknowledged) return false;
    if(paged_dialogue && !page_ready) return false;
    const int end = paged_dialogue ? page_break : text.size();
    if(reveal_count < end)
    {
        reveal_count = end;
        return true;
    }
    acknowledged = true;
    return true;
}

#if GBA_STUDIO_FEATURE_CHOICES
bool DialogueManager::show_choice(const DialogueChoiceEventData& data, const void* owner, const char* actor_id)
{
    if(choice_visible && choice_owner != owner) return false;
    if(choice_acknowledged)
    {
        choice_acknowledged = false;
        if(data.result_variable) VariableManager::instance().set_number(data.result_variable, choice_cancelled ? -1 : choice_index);
        choice_cancelled = false;
        choice_visible = false;
        choice_owner = nullptr;
        return true;
    }
    if(choice_visible || !data.prompt || !data.option_a || !data.option_b || !data.result_variable) return false;
    choice_data = data;
    choice_cursor_image = nullptr;
    cursor_playback.reset(nullptr);
    choice_index = 0;
    choice_render_cached = false;
    choice_render_ready = false;
    choice_resource_warning = false;
    choice_cancelled = false;
    const bn::string<256> prompt = sanitize_utf8(interpolate(data.prompt));
    choice_prompt_text.clear();
    const int prompt_width = menu_layout::content_width_for_position(data.menu_position, data.columns);
    const int prompt_characters_per_row = prompt_width / 8;
    choice_prompt_rows = prompt.empty() ? 0 : 1;
    int prompt_column = 0;
    for(int index = 0; index < prompt.size();)
    {
        const int size = utf8_sequence_size(static_cast<unsigned char>(prompt[index]));
        if(index + size > prompt.size()) break;
        if(prompt[index] == '\r') { ++index; continue; }
        if(prompt[index] == '\n' || prompt_column == prompt_characters_per_row)
        {
            if(choice_prompt_rows == menu_layout::max_prompt_rows) break;
            ++choice_prompt_rows;
            prompt_column = 0;
            choice_prompt_text.push_back('\n');
            if(prompt[index] == '\n') { ++index; continue; }
        }
        for(int byte = 0; byte < size; ++byte) choice_prompt_text.push_back(prompt[index++]);
        ++prompt_column;
    }
    visible = false;
    acknowledged = false;
    text.clear();
    dialogue_font = data.dialogue_font ? data.dialogue_font : "fixed8x16";
    show_frame = data.show_frame;
    right_to_left = data.rtl;
    avatar_image = data.avatar_image && data.avatar_image[0] ? data.avatar_image : "";
    select_portrait_animation(data.direction, actor_id);
    avatar_size = data.avatar_size == 32 ? 32 : 16;
    avatar_placement = data.avatar_placement && data.avatar_placement[0] ? data.avatar_placement : "inside";
    avatar_anchor = data.avatar_anchor && data.avatar_anchor[0] ? data.avatar_anchor : "top-left";
    avatar_x = bn::clamp(data.avatar_x, 0, 240 - avatar_size);
    avatar_y = bn::clamp(data.avatar_y, 0, 160 - avatar_size);
    horizontal_align = data.horizontal_align ? data.horizontal_align : "left";
    vertical_align = data.vertical_align ? data.vertical_align : "bottom";
    animate_text = data.animate;
    animation_interval = data.animation_speed && data.animation_speed[0] == 's' ? 4 : (data.animation_speed && data.animation_speed[0] == 'f' ? 1 : 2);
    frame_animation = show_frame && data.menu_position == 0 ? 0 : 8;
    frame_tick = 0;
    closing = false;
    close_finished = false;
    choice_reveal_count = animate_text ? 0 : choice_prompt_text.size();
    choice_reveal_tick = 0;
    choice_options_revealed = 0;
    choice_option_reveal_tick = 0;
    choice_options_visible = false;
    choice_options_count = 0;
    for(bn::string<64>& option : choice_options) option.clear();
    if(data.options && data.options[0])
    {
        // The list can exceed 255 bytes. Stream ROM text into bounded cells.
        const char* source = data.options;
        while(*source && choice_options_count < choice_options.size())
        {
            bn::string<64>& option = choice_options[choice_options_count];
            while(*source && *source != '\n')
            {
                const int size = utf8_sequence_size(static_cast<unsigned char>(*source));
                bool complete = true;
                for(int byte = 0; byte < size; ++byte) if(!source[byte] || source[byte] == '\n') { complete = false; break; }
                if(!complete) { ++source; continue; }
                if(option.size() + size <= 63 && static_cast<unsigned char>(*source) >= 32)
                    for(int byte = 0; byte < size; ++byte) option.push_back(source[byte]);
                source += size;
            }
            if(!option.empty()) ++choice_options_count;
            if(*source == '\n') ++source;
        }
    }
    if(choice_options_count == 0)
    {
        if(data.option_a && data.option_a[0]) choice_options[choice_options_count++] = data.option_a;
        if(data.option_b && data.option_b[0]) choice_options[choice_options_count++] = data.option_b;
    }
    if(choice_options_count == 0) return false;
    if(!animate_text) choice_options_revealed = choice_options_count;
    choice_options_visible = choice_options_revealed >= choice_options_count;
    choice_index = bn::clamp(data.initial_selection, 0, choice_options_count - 1);
    choice_owner = owner;
    choice_visible = true;
    return false;
}

void DialogueManager::dismiss_choice(const void* owner)
{
    if(choice_visible && choice_owner == owner) hide();
}

bool DialogueManager::acknowledge_choice()
{
    if(!choice_visible || choice_acknowledged) return false;
    if(choice_reveal_count < choice_prompt_text.size() || !choice_options_visible)
    {
        choice_reveal_count = choice_prompt_text.size();
        choice_options_revealed = choice_options_count;
        choice_options_visible = true;
        choice_render_ready = false;
        choice_render_cached = false;
        return true;
    }
    if(!choice_render_ready || frame_animation < 8) return false;
    choice_acknowledged = true;
    choice_cancelled = false;
    return true;
}

bool DialogueManager::cancel_choice()
{
    if(!choice_visible || choice_acknowledged || !choice_data.allow_cancel) return false;
    choice_acknowledged = true;
    choice_cancelled = true;
    return true;
}

#endif
void DialogueManager::hide()
{
    manual_close = false;
    visible = false;
    acknowledged = false;
    page_index = 0;
    page_count = 0;
    reveal_count = 0;
    reveal_tick = 0;
    text.clear();
    full_text.clear();
    paged_text.clear();
    paged_dialogue = false;
    page_ready = false;
    pause_playback.reset(nullptr);
    choice_visible = false;
#if GBA_STUDIO_FEATURE_CHOICES
    choice_owner = nullptr;
    choice_acknowledged = false;
    choice_cancelled = false;
    choice_index = 0;
    choice_options_count = 0;
    choice_prompt_text.clear();
    choice_reveal_count = 0;
    choice_reveal_tick = 0;
    choice_options_revealed = 0;
    choice_option_reveal_tick = 0;
    choice_options_visible = false;
    choice_render_cached = false;
    for(bn::string<64>& option : choice_options) option.clear();
#endif
    closing = false;
    close_finished = false;
    frame_animation = 0;
    frame_tick = 0;
    clear_rendered();
}

void DialogueManager::clear_rendered()
{
    dialogue_sprite_count = 0;
    dialogue_frame_sprite_count = 0;
    cached_dialogue_reveal_count = -1;
    rendered_sprites.clear();
#if GBA_STUDIO_FEATURE_CHOICES
    choice_render_cached = false;
#endif
}

void DialogueManager::select_portrait_animation(const char* direction, const char* actor_id)
{
    const auto* sprite = avatar_image && avatar_image[0] ? get_animated_image_sprite(avatar_image, true) : nullptr;
    const char* facing = sprite ? (direction ? direction : GraphicsManager::instance().actor_facing(actor_id)) : nullptr;
    if(sprite && next_portrait_playback.sprite == sprite) {
        portrait_playback = next_portrait_playback;
        portrait_playback.face(facing);
        next_portrait_playback.reset(nullptr);
    } else {
        portrait_playback.reset(sprite, facing);
    }
}

bool DialogueManager::animate_portrait(const UiImageAnimationEventData& data)
{
    const auto* sprite = get_animated_image_sprite(data.ui_id, true);
    if(!sprite) return false;
    if((visible || choice_visible) && portrait_playback.sprite == sprite) {
        const bool changed = portrait_playback.command(data);
        if(changed) cached_dialogue_reveal_count = -1;
#if GBA_STUDIO_FEATURE_CHOICES
        if(changed) choice_render_cached = false;
#endif
        return changed;
    }
    if(next_portrait_playback.sprite != sprite) next_portrait_playback.reset(sprite);
    return next_portrait_playback.command(data);
}

void DialogueManager::render()
{
    bool has_ui = false;
    bool trace_ui_render = false;
    bool reuse_choice = false;
#if GBA_STUDIO_FEATURE_UI
    for(UiElementState& ui : ui_elements)
    {
        has_ui = has_ui || ui.visible || ui.id;
#if GBA_STUDIO_FEATURE_UI_ANIMATION
        if(!ui.move_active && !ui.blink_active && !ui.wave_active && !ui.fade_active) continue;
        const int cached_sprite_count = ui_rendered_sprites.size();
        if(ui.sprite_start < 0 || ui.sprite_count < 0 || ui.sprite_start > cached_sprite_count ||
           ui.sprite_count > cached_sprite_count - ui.sprite_start)
        {
            BN_LOG("[UI] invalid sprite cache range id=", ui.id, " start=", ui.sprite_start,
                   " count=", ui.sprite_count, " cache=", cached_sprite_count);
            ui.move_active = false;
            ui.blink_active = false;
            ui.blink_visible = true;
            ui.wave_active = false;
            ui.fade_active = false;
            ui.sprite_start = 0;
            ui.sprite_count = 0;
            ui.sprites_visible = false;
            ui.rendered = false;
            ui.dirty = true;
            continue;
        }
        trace_ui_render = trace_ui_render || (ui.move_active && ui.move_elapsed < 2) || (ui.blink_active && ui.blink_elapsed < 2);
        if(ui.move_active)
        {
            if(ui.move_elapsed == 0) BN_LOG("[UI] first animation frame id=", ui.id, " type=move pos=", ui.text.x, ",", ui.text.y, " target=", ui.target_x, ",", ui.target_y);
            ++ui.move_elapsed;
            const int dx = ui.target_x - ui.text.x, dy = ui.target_y - ui.text.y;
            if(dx == 0 && dy == 0) ui.move_active = false;
            else
            {
                ui.move_speed_accumulator += ui.move_speed_units;
                const int step = ui.move_speed_accumulator / 16;
                ui.move_speed_accumulator %= 16;
                const int old_x = ui.text.x, old_y = ui.text.y;
                ui.text.x += bn::clamp(dx, -step, step);
                ui.text.y += bn::clamp(dy, -step, step);
                const int move_x = ui.text.x - old_x;
                const int move_y = ui.text.y - old_y;
                if(move_x || move_y) ui.dirty = true;
                if(ui.text.x == ui.target_x && ui.text.y == ui.target_y) ui.move_active = false;
            }
        }
        if(ui.blink_active)
        {
            if(ui.blink_elapsed == 0) BN_LOG("[UI] first animation frame id=", ui.id, " type=blink pos=", ui.text.x, ",", ui.text.y);
            ++ui.blink_elapsed;
            if(++ui.blink_tick >= bn::max(1, (960 + ui.blink_speed_units - 1) / ui.blink_speed_units))
            {
                ui.blink_tick = 0;
                ui.blink_visible = !ui.blink_visible;
                BN_LOG("[UI] blink toggle id=", ui.id, " elapsed=", ui.blink_elapsed, " visible=", ui.blink_visible);
            }
            if(ui.blink_duration > 0 && ui.blink_elapsed >= ui.blink_duration) { ui.blink_active = false; ui.blink_visible = true; }
        }
        if(ui.wave_active)
        {
            ui.wave_phase = (ui.wave_phase + ui.wave_speed_units) % ui_animation::cycle;
            if(ui.wave_duration > 0 && ++ui.wave_elapsed >= ui.wave_duration) ui.wave_active = false;
        }
        if(ui.fade_active && !GraphicsManager::instance().local_fade_running() && bn::blending::fade_alpha() == 0)
        {
            ui.fade_phase = (ui.fade_phase + ui.fade_speed_units) % ui_animation::cycle;
            if(ui.fade_duration > 0 && ++ui.fade_elapsed >= ui.fade_duration) ui.fade_active = false;
        }
#endif
    }
    if(has_ui && trace_ui_render) BN_LOG("[UI] render pass begin has_ui=true");
#endif
#if GBA_STUDIO_FEATURE_CHOICES
    if(choice_visible && !closing)
    {
        const Settings* menu_settings = get_settings();
        const char* cursor_image = menu_settings ? menu_settings->ui_cursor_image : nullptr;
        if(cursor_image_override && !runtime_name_equal(cursor_image_override, "__CONFIGURED__"))
            cursor_image = runtime_name_equal(cursor_image_override, "__ORIGINAL__") ? "common_cursor_original" : cursor_image_override;
        if(cursor_image != choice_cursor_image)
        {
            choice_cursor_image = cursor_image;
            cursor_playback.reset_cursor(cursor_image && cursor_image[0] ? get_animated_image_sprite(cursor_image, false, true) : nullptr);
            choice_render_cached = false;
        }
        else if(choice_options_visible && choice_render_ready)
        {
            const int frame = cursor_playback.frame();
            cursor_playback.advance();
            if(frame != cursor_playback.frame()) choice_render_cached = false;
        }
    }
    reuse_choice = choice_visible && choice_options_visible && choice_render_cached && frame_animation >= 8 && !closing;
#endif
    const int reveal_end = paged_dialogue && page_ready ? page_break : text.size();
    const bool initial_page_layout = paged_dialogue && !page_ready;
    const bool more_to_reveal = reveal_count < reveal_end;
    const bool next_glyph_due = more_to_reveal && reveal_tick + 1 >= animation_interval;
    const bool portrait_unchanged = cached_portrait_frame < 0 || cached_portrait_frame == portrait_playback.frame();
    const bool reuse_dialogue = portrait_unchanged && (reuse_choice ||
        (visible && !choice_visible && !closing && frame_animation >= 8 &&
         cached_dialogue_reveal_count == reveal_count && !next_glyph_due));
    if(reuse_dialogue)
    {
        // Remove dynamic variable text, which follows the cached dialogue.
        while(rendered_sprites.size() > dialogue_sprite_count) rendered_sprites.pop_back();
        if(!reuse_choice && more_to_reveal) ++reveal_tick;
        if(cached_portrait_frame >= 0) portrait_playback.advance();
    }
    else
    {
        // Preserve the frame prefix while replacing its animated content.
        cached_dialogue_reveal_count = -1;
        dialogue_sprite_count = 0;
        while(rendered_sprites.size() > dialogue_frame_sprite_count) rendered_sprites.pop_back();
#if GBA_STUDIO_FEATURE_CHOICES
        choice_render_cached = false;
#endif
    }
    if(!visible && !choice_visible) clear_rendered();
    if(has_ui && trace_ui_render) BN_LOG("[UI] dialogue sprites cleared");
    if(!visible && !choice_visible && !variable_text_visible && !has_ui) return;
#if GBA_STUDIO_FEATURE_UI
    if(has_ui) render_ui_text();
#if GBA_STUDIO_FEATURE_UI_ANIMATION
    apply_ui_animation_sprites();
#endif
    if(has_ui && trace_ui_render) BN_LOG("[UI] render pass complete cache=", ui_rendered_sprites.size());
#endif
    if(reuse_dialogue || (!visible && !choice_visible))
    {
        render_variable_text();
        return;
    }
    if(closing)
    {
        if(!show_frame)
        {
            visible = false;
            closing = false;
            close_finished = true;
            clear_rendered();
            return;
        }
        if(++frame_tick >= animation_interval)
        {
            frame_tick = 0;
            if(frame_animation > 0) --frame_animation;
        }
        if(frame_animation == 0)
        {
            visible = false;
            closing = false;
            close_finished = true;
            clear_rendered();
            return;
        }
    }
    else if(show_frame && frame_animation < 8)
    {
        if(++frame_tick >= animation_interval)
        {
            frame_tick = 0;
            ++frame_animation;
        }
    }
    if(!closing && frame_animation >= 8 && visible && more_to_reveal)
    {
        ++reveal_tick;
        if(reveal_tick >= animation_interval)
        {
            reveal_tick = 0;
            reveal_count += utf8_sequence_size(static_cast<unsigned char>(text[reveal_count]));
            reveal_count = bn::min(reveal_count, reveal_end);
        }
    }
#if GBA_STUDIO_FEATURE_CHOICES
    if(!closing && frame_animation >= 8 && choice_visible && animate_text && choice_reveal_count < choice_prompt_text.size())
    {
        if(++choice_reveal_tick >= animation_interval)
        {
            choice_reveal_tick = 0;
            choice_reveal_count += utf8_sequence_size(static_cast<unsigned char>(choice_prompt_text[choice_reveal_count]));
            choice_reveal_count = bn::min(choice_reveal_count, choice_prompt_text.size());
            choice_render_cached = false;
        }
    }
    if(!closing && frame_animation >= 8 && choice_visible && choice_reveal_count >= choice_prompt_text.size() && choice_options_revealed < choice_options_count)
    {
        if(++choice_option_reveal_tick >= animation_interval)
        {
            choice_option_reveal_tick = 0;
            ++choice_options_revealed;
            choice_options_visible = choice_options_revealed >= choice_options_count;
            choice_render_cached = false;
        }
    }
#endif
    bn::string<256> display;
    if(visible)
    {
        // Keep the original typewriter order: each UTF-8 character is
        // revealed from left to right, while the visible lines stay bottom
        // aligned and scroll upward only when a new line is formed.
        const int layout_end = paged_dialogue && !page_ready ? text.size() : bn::min(reveal_count, text.size());
        for(int index = 0; index < layout_end; ++index)
            if(text[index] != '\r' && display.size() < max_dialogue_bytes) display.push_back(text[index]);
    }
#if GBA_STUDIO_FEATURE_CHOICES
    if(choice_visible)
    {
        display.clear();
        for(int index = 0; index < bn::min(choice_reveal_count, choice_prompt_text.size()); ++index)
            display.push_back(choice_prompt_text[index]);
    }
#endif
    if(frame_animation < 8 || closing) display.clear();
    const bn::sprite_font* selected_font = &common::variable_8x16_sprite_font;
    if(dialogue_font[0] == 'f')
        selected_font = dialogue_font[7] == '8' ? &common::fixed_8x8_sprite_font : &common::fixed_8x16_sprite_font;
    else if(dialogue_font[8] == '1')
        selected_font = &common::variable_16x16_sprite_font;
    else if(dialogue_font[10] == '8')
        selected_font = &common::variable_8x8_sprite_font;
    bn::sprite_text_generator generator(*selected_font);
    // Menu glyphs share their font tiles instead of allocating composed text
    // tiles again while options are revealed or the selection changes.
    if(choice_visible) generator.set_one_sprite_per_character(true);
    // Dialogue must stay above backgrounds and actors on every scene type.
    // GBA priority 0 is drawn above backgrounds. In Butano lower z orders
    // are drawn later, so they appear above sprites with higher z orders.
    generator.set_bg_priority(0);
    generator.set_z_order(-2);

    // Butano's sprite text generator treats newlines as invalid characters.
    // Generate each dialogue-box line independently instead.
    constexpr int line_height = 16;
    constexpr int max_visible_lines = 3;
    const bool has_portrait = avatar_image && avatar_image[0] && (visible
#if GBA_STUDIO_FEATURE_CHOICES
        || (choice_visible && choice_data.menu_position == 0)
#endif
    );
    const int portrait_size = avatar_size == 32 ? 32 : 16;
    const bn::string<16> portrait_placement(avatar_placement ? avatar_placement : "inside");
    const bn::string<16> portrait_anchor(avatar_anchor ? avatar_anchor : "top-left");
    const bool portrait_left_anchor = portrait_anchor == "left" || portrait_anchor == "top-left" || portrait_anchor == "bottom-left";
    const bool portrait_right_anchor = portrait_anchor == "right" || portrait_anchor == "top-right" || portrait_anchor == "bottom-right";
    const bool portrait_bottom_anchor = portrait_anchor == "bottom-left" || portrait_anchor == "bottom-right";
    const int target_frame_top = vertical_align && vertical_align[0] == 't' ? -48 : vertical_align && vertical_align[0] == 'c' ? 0 : 48;
    const bool render_frame = show_frame
#if GBA_STUDIO_FEATURE_CHOICES
        && !(choice_visible && choice_data.menu_position == 1)
#endif
        ;
    const int frame_slide = render_frame ? (8 - frame_animation) * 16 : 0;
    const int frame_y = vertical_align && vertical_align[0] == 't' ? target_frame_top - frame_slide : target_frame_top + frame_slide;
    const int frame_top = frame_y + 48;
    int portrait_x = 0;
    int portrait_y = 0;
    if(portrait_placement == "inside")
    {
        portrait_x = portrait_right_anchor ? 240 - 8 - portrait_size : 8;
        portrait_y = frame_top + (portrait_bottom_anchor ? 64 - 8 - portrait_size : 8);
    }
    else if(portrait_placement == "free")
    {
        portrait_x = portrait_left_anchor ? 8 : portrait_right_anchor ? 240 - 8 - portrait_size : (240 - portrait_size) / 2;
        portrait_y = avatar_y;
    }
    else if(portrait_placement == "above")
    {
        portrait_x = portrait_left_anchor ? 8 : portrait_right_anchor ? 240 - 8 - portrait_size : (240 - portrait_size) / 2;
        portrait_y = frame_top - portrait_size - 4;
    }
    else
    {
        portrait_x = portrait_left_anchor ? 8 : portrait_right_anchor ? 240 - 8 - portrait_size : (240 - portrait_size) / 2;
        portrait_y = frame_top + 4 - portrait_size / 2;
    }
    if(portrait_placement == "free") portrait_x = avatar_x;

    int text_area_left = 8;
    int text_area_right = 232;
    const bool reserve_pause = paged_dialogue && visible && !choice_visible;
    const bool pause_on_left = has_portrait && portrait_x + portrait_size > 216 ? true
        : has_portrait && portrait_x < 24 ? false : right_to_left;
    if(reserve_pause)
    {
        if(pause_on_left) text_area_left += 16;
        else text_area_right -= 16;
    }
#if GBA_STUDIO_FEATURE_CHOICES
    const int side_panel_width = menu_layout::width_for_position(choice_data.menu_position, choice_data.columns);
    if(choice_visible && (choice_data.menu_position == 2 || choice_data.menu_position == 3))
    {
        text_area_left = menu_layout::content_left_for_position(choice_data.menu_position, choice_data.columns);
        text_area_right = text_area_left + menu_layout::content_width_for_position(choice_data.menu_position, choice_data.columns);
    }
#endif
    int first_line_left = text_area_left;
    int first_line_right = text_area_right;
    bool centered_top_portrait = false;
    if(has_portrait && (portrait_placement == "inside" || portrait_placement == "frame-top"))
    {
        if(portrait_placement == "frame-top" && portrait_anchor == "center")
        {
            // Flow the first row through the left and right spaces around the
            // centered portrait; following rows use the full dialogue width.
            centered_top_portrait = true;
            first_line_right = bn::max(text_area_left + 8, portrait_x - 4);
        }
    }
    const int max_line_width = text_area_right - text_area_left;
    const bool portrait_over_text_rows = has_portrait &&
        (portrait_placement == "inside" || portrait_placement == "frame-top");
    int portrait_first_overlap_row = max_visible_lines;
    int portrait_end_overlap_row = -1;
    for(int row = 0; row < max_visible_lines; ++row)
    {
        const int row_top = 8 + row * line_height;
        const int portrait_top_in_frame = portrait_y - frame_top;
        if(portrait_top_in_frame < row_top + line_height &&
           portrait_top_in_frame + portrait_size > row_top)
        {
            portrait_first_overlap_row = bn::min(portrait_first_overlap_row, row);
            portrait_end_overlap_row = row;
        }
    }
    const bool portrait_uses_left_text = portrait_right_anchor ||
        (portrait_anchor == "center" && horizontal_align && horizontal_align[0] == 'r');
    const int portrait_text_left = portrait_uses_left_text
        ? text_area_left
        : bn::min(text_area_right - 8, portrait_x + portrait_size + 4);
    const int portrait_text_right = portrait_uses_left_text
        ? bn::max(text_area_left + 8, portrait_x - 4)
        : text_area_right;
    int line_count = 0;
    const auto push_line_start = [&](int start) {
        if(line_count < max_dialogue_lines)
        {
            dialogue_line_starts[line_count++] = static_cast<uint8_t>(start);
        }
    };
    bn::string<256> wrapped_line;
    int wrapped_line_start = 0;
    int wrapped_line_width = 0;
    const int centered_portrait_flow_width = first_line_right - first_line_left +
        (centered_top_portrait ? text_area_right - (portrait_x + portrait_size + 4) : 0);
    for(int index = 0; index < display.size();)
    {
        const char character = display[index];
        // Text copied from Windows sources can contain CRLF. Butano handles
        // the line split itself here, so never pass the CR byte to the font
        // painter as an invalid character.
        if(character == '\r')
        {
            ++index;
            continue;
        }
        if(character == '\n')
        {
            push_line_start(wrapped_line_start);
            wrapped_line.clear();
            wrapped_line_width = 0;
            ++index;
            wrapped_line_start = index;
            continue;
        }

        const int sequence_size = utf8_sequence_size(static_cast<unsigned char>(character));
        if(index + sequence_size > display.size()) break;
        const bn::string_view glyph(display.data() + index, sequence_size);
        const int glyph_width = generator.width(glyph);
        for(char byte : glyph) wrapped_line.push_back(byte);
        wrapped_line_width += glyph_width;
        index += sequence_size;
        const bool portrait_overlap_row = portrait_over_text_rows &&
            line_count >= portrait_first_overlap_row && line_count <= portrait_end_overlap_row;
        const int current_max_line_width = portrait_overlap_row
            ? centered_top_portrait ? centered_portrait_flow_width : portrait_text_right - portrait_text_left
            : line_count == 0 && centered_top_portrait ? centered_portrait_flow_width : max_line_width;
        if(wrapped_line_width > current_max_line_width)
        {
            int break_index = -1;
            for(int candidate = wrapped_line.size() - 2; !choice_visible && candidate >= 0; --candidate)
            {
                if(wrapped_line[candidate] == ' ')
                {
                    break_index = candidate;
                    break;
                }
            }

            if(break_index >= 0)
            {
                push_line_start(wrapped_line_start);

                bn::string<256> remainder;
                for(int character_index = break_index + 1; character_index < wrapped_line.size(); ++character_index) remainder.push_back(wrapped_line[character_index]);
                wrapped_line = remainder;
                wrapped_line_width = generator.width(wrapped_line);
                wrapped_line_start += break_index + 1;
            }
            else
            {
                int last_sequence_start = wrapped_line.size() - 1;
                while(last_sequence_start > 0 && utf8_continuation(static_cast<unsigned char>(wrapped_line[last_sequence_start])))
                    --last_sequence_start;
                bn::string<256> remainder;
                for(int character_index = last_sequence_start; character_index < wrapped_line.size(); ++character_index)
                    remainder.push_back(wrapped_line[character_index]);
                while(wrapped_line.size() > last_sequence_start) wrapped_line.pop_back();
                push_line_start(wrapped_line_start);
                wrapped_line = remainder;
                wrapped_line_width = glyph_width;
                wrapped_line_start += last_sequence_start;
            }
        }
    }
    if(!wrapped_line.empty() || display.empty() || display[display.size() - 1] == '\n')
        push_line_start(wrapped_line_start);

    if(paged_dialogue && visible && frame_animation >= 8 && !closing && !choice_visible && !page_ready)
    {
        page_break = line_count > max_visible_lines ? dialogue_line_starts[max_visible_lines] : text.size();
        page_count = bn::max(page_count, page_index + 1 + int(page_start + page_break < paged_text.size()));
        reveal_count = bn::min(reveal_count, page_break);
        while(display.size() > reveal_count) display.pop_back();
        while(line_count > 1 && dialogue_line_starts[line_count - 1] >= reveal_count) --line_count;
        page_ready = true;
    }
    if(reserve_pause)
    {
        line_count = bn::min(line_count, max_visible_lines);
        if(page_ready && reveal_count >= page_break && page_start + page_break < paged_text.size())
            while(!display.empty() && (display.back() == '\n' || display.back() == ' ')) display.pop_back();
    }
    const int first_line = bn::max(0, line_count - max_visible_lines);
    // Keep a fixed three-line text area. The typewriter fills line 1, then
    // line 2, then line 3; only the fourth line starts scrolling the oldest
    // line out of the box.
    const int text_height = max_visible_lines * line_height;
    // Text generator top-left coordinates are screen coordinates (0..240,
    // 0..160), while sprites use the centered camera coordinates.
    const int text_top_y =
#if GBA_STUDIO_FEATURE_CHOICES
        choice_visible && choice_data.menu_position == 1 ? 8
        : choice_visible && (choice_data.menu_position == 2 || choice_data.menu_position == 3)
            ? 8
        :
#endif
        vertical_align && vertical_align[0] == 't'
        ? 8
        : vertical_align && vertical_align[0] == 'c'
            ? (160 - text_height) / 2
            : 160 - 8 - text_height;
    int line_y = text_top_y;

    const Settings* settings = get_settings();
    bn::string<64> dialogue_frame_name;
    const char* frame_image = settings ? settings->ui_frame_image : nullptr;
    const char* frame_prefix = "dialogue_frame";
    if(frame_image_override)
    {
        if(runtime_name_equal(frame_image_override, "__CONFIGURED__")) frame_image = settings ? settings->ui_frame_image : nullptr;
        else { frame_prefix = frame_image_override; }
    }
    if(frame_image_override && !runtime_name_equal(frame_image_override, "__CONFIGURED__"))
    {
        dialogue_frame_name.append(frame_prefix);
        dialogue_frame_name.append("_sprite");
        frame_image = dialogue_frame_name.c_str();
    }
    constexpr int frame_piece_count = 4;
    const bool has_frame_asset = render_frame && frame_image && frame_image[0] != '\0';
    const bool show_dialogue_frame = has_frame_asset && frame_y + 32 > -80 && frame_y - 32 < 80
#if GBA_STUDIO_FEATURE_CHOICES
        && (!choice_visible || choice_data.menu_position == 0)
#endif
        ;
    if(!show_dialogue_frame || dialogue_frame_sprite_count != frame_piece_count)
    {
        rendered_sprites.clear();
        dialogue_frame_sprite_count = 0;
    }
    if(has_frame_asset)
    {
#if GBA_STUDIO_FEATURE_CHOICES
        if(choice_visible && choice_data.menu_position != 0)
        {
            const int width = side_panel_width;
            const int height = 160;
            bn::string<64> frame_name_storage;
            frame_name_storage.append(frame_prefix);
            frame_name_storage.append(choice_columns() == 1 ? "_side_1_sprite" : "_side_2_sprite");
            const char* frame_name = frame_name_storage.c_str();
            const int frame_columns = (width + 63) / 64;
            const int frame_rows = (height + 63) / 64;
            const int cell_width = width / frame_columns;
            const int cell_height = height / frame_rows;
            const int panel_left = choice_data.menu_position == 3 ? 240 - width : 0;
            const int panel_top = 0;
            const bool side_panel = choice_data.menu_position == 2 || choice_data.menu_position == 3;
            for(int row = 0; row < frame_rows; ++row)
            {
                for(int column = 0; column < frame_columns; ++column)
                {
                    const int x = panel_left + (side_panel ? column * 64 + 32 : column * cell_width + cell_width / 2) - 120;
                    const int y = panel_top + (side_panel ? row * 64 + 32 : row * cell_height + cell_height / 2) - 80;
                    auto frame = GraphicsManager::instance().create_ui_sprite_frame(frame_name, x, y, row * frame_columns + column);
                    if(frame.has_value())
                    {
                        frame->set_scale(side_panel ? bn::fixed(1) : bn::fixed(cell_width) / 64,
                                         side_panel ? bn::fixed(1) : bn::fixed(cell_height) / 64);
                        frame->set_bg_priority(0);
                        frame->set_z_order(-1);
                        if(!rendered_sprites.full()) rendered_sprites.push_back(*frame);
                    }
                }
            }
        }
        else
#endif
        if(show_dialogue_frame && dialogue_frame_sprite_count == frame_piece_count)
        {
            if(rendered_sprites.front().y() != frame_y)
                for(auto& sprite : rendered_sprites) sprite.set_y(frame_y);
        }
        else if(show_dialogue_frame)
        {
            // Four 64x64 tiles compose the nine-sliced 240x64 dialogue frame.
            constexpr int frame_x[frame_piece_count] = { -96, -32, 32, 96 };
            for(int column = 0; column < frame_piece_count; ++column)
            {
                auto frame = GraphicsManager::instance().create_ui_sprite_frame(frame_image, frame_x[column], frame_y, column);
                if(frame.has_value())
                {
                    frame->set_bg_priority(0);
                    frame->set_z_order(-1);
                    if(!rendered_sprites.full()) rendered_sprites.push_back(*frame);
                }
            }
            dialogue_frame_sprite_count = rendered_sprites.size();
        }
    }

    bool portrait_ready = true;
    cached_portrait_frame = -1;
    if(has_portrait && portrait_x < 240 && portrait_x + portrait_size > 0 && portrait_y < 160 && portrait_y + portrait_size > 0)
    {
        const auto* sprite = portrait_playback.sprite;
        const int frame = portrait_playback.frame();
        auto portrait = GraphicsManager::instance().create_ui_sprite_frame(sprite ? sprite->graphics_name : avatar_image,
            portrait_x + portrait_size / 2 - 120, portrait_y + portrait_size / 2 - 80, frame);
        portrait_playback.advance();
        portrait_ready = portrait.has_value() && !rendered_sprites.full();
        if(portrait_ready)
        {
            cached_portrait_frame = int16_t(frame);
            portrait->set_horizontal_flip(portrait_playback.mirrored);
            portrait->set_bg_priority(0);
            portrait->set_z_order(-3);
            rendered_sprites.push_back(*portrait);
        }
    }

    const bool show_pause = reserve_pause && page_ready && !closing && frame_animation >= 8 &&
        reveal_count >= page_break && page_start + page_break < paged_text.size();
    if(show_pause && !rendered_sprites.full())
    {
        const char* custom = settings ? settings->dialogue_pause_image : nullptr;
        if(custom && !pause_playback.sprite) pause_playback.reset(get_animated_image_sprite(custom, false, true));
        const int x = pause_on_left ? 16 : 224;
        const int y = text_top_y + text_height - 4;
        const auto* sprite = pause_playback.sprite;
        auto& graphics = GraphicsManager::instance();
        auto pause = graphics.create_ui_sprite_frame(sprite ? sprite->graphics_name : custom ? custom : "common_dialogue_pause",
            x - 120, y - 80, pause_playback.frame());
        if(!pause && custom) pause = graphics.create_ui_sprite("common_dialogue_pause", x - 120, y - 80);
        if(pause)
        {
            pause->set_bg_priority(0);
            pause->set_z_order(-3);
            rendered_sprites.push_back(*pause);
        }
        else
        {
            (void) generate_screen_text(generator, x - 4, y - 8, "v", rendered_sprites);
        }
        pause_playback.advance();
    }

    [[maybe_unused]] bool text_generated = true;
    for(int line_index = first_line; line_index < line_count; ++line_index)
    {
        const int line_start = dialogue_line_starts[line_index];
        int line_end = line_index + 1 < line_count ? dialogue_line_starts[line_index + 1] : display.size();
        if(line_index + 1 < line_count && line_end > line_start &&
           (display[line_end - 1] == '\n' || display[line_end - 1] == ' '))
        {
            --line_end;
        }
        // Never pass CR/LF or other control bytes to Butano's painter. The
        // dialogue splitter already handles line breaks structurally.
        bn::string<256> paint_line;
        for(int byte_index = line_start; byte_index < line_end; ++byte_index)
        {
            const unsigned char byte = static_cast<unsigned char>(display[byte_index]);
            if(byte == '\t' || byte >= 32) paint_line.push_back(display[byte_index]);
        }
        if(right_to_left) reverse_rtl_line(paint_line);
        const int line_width = generator.width(paint_line);
        const bool portrait_visible_row = portrait_over_text_rows &&
            portrait_y < line_y + line_height && portrait_y + portrait_size > line_y;
        if(portrait_visible_row && centered_top_portrait)
        {
            int split_index = -1;
            if(line_width > first_line_right - first_line_left)
            {
                int prefix_width = 0;
                for(int candidate = 0; candidate < paint_line.size();)
                {
                    const char character = paint_line[candidate];
                    if(character == ' ' && prefix_width <= first_line_right - first_line_left) split_index = candidate;
                    const int glyph_size = utf8_sequence_size(static_cast<unsigned char>(character));
                    prefix_width += generator.width(bn::string_view(paint_line.data() + candidate, glyph_size));
                    candidate += glyph_size;
                }
            }
            bn::string<256> left_text;
            bn::string<256> right_text;
            if(split_index >= 0)
            {
                for(int character_index = 0; character_index < split_index; ++character_index) left_text.push_back(paint_line[character_index]);
                for(int character_index = split_index + 1; character_index < paint_line.size(); ++character_index) right_text.push_back(paint_line[character_index]);
            }
            else
            {
                if(line_width <= first_line_right - first_line_left) left_text = paint_line;
                else right_text = paint_line;
            }
            const int left_text_width = generator.width(left_text);
            const int left_text_x = horizontal_align && horizontal_align[0] == 'r'
                ? first_line_right - left_text_width
                : horizontal_align && horizontal_align[0] == 'c'
                    ? first_line_left + (first_line_right - first_line_left - left_text_width) / 2
                    : first_line_left;
            if(!left_text.empty()) text_generated = generate_screen_text(generator, left_text_x, line_y, left_text, rendered_sprites, !choice_visible, left_text_width) && text_generated;
            if(!right_text.empty()) text_generated = generate_screen_text(generator, portrait_x + portrait_size + 4, line_y, right_text, rendered_sprites, !choice_visible) && text_generated;
            line_y += line_height;
            continue;
        }
        const int line_area_left = portrait_visible_row
            ? portrait_text_left
            : line_index == 0 && ! centered_top_portrait ? first_line_left : text_area_left;
        const int line_area_right = portrait_visible_row
            ? portrait_text_right
            : line_index == 0 && ! centered_top_portrait ? first_line_right : text_area_right;
        const int left_x = horizontal_align && horizontal_align[0] == 'l'
            ? line_area_left
            : horizontal_align && horizontal_align[0] == 'r'
                ? line_area_right - line_width
                : line_area_left + (line_area_right - line_area_left - line_width) / 2;
        if(!paint_line.empty())
        {
            text_generated = generate_screen_text(generator, left_x, line_y, paint_line, rendered_sprites, !choice_visible, line_width) && text_generated;
        }
        line_y += line_height;
    }

#if GBA_STUDIO_FEATURE_CHOICES
    if(choice_visible && choice_reveal_count >= choice_prompt_text.size() && choice_options_revealed > 0 && frame_animation >= 8)
    {
        const int columns = choice_columns();
        const int rows = choice_rows();
        const int capacity = columns * rows;
        const int position = choice_data.menu_position;
        const int text_width = menu_layout::content_width_for_position(position, choice_data.columns);
        const int cell_width = menu_layout::cell_width(text_width, columns);
        const int origin_x = menu_layout::content_left_for_position(position, choice_data.columns);
        const int max_option_sprite_cost = bn::max(0, bn::sprites::available_items_count() - 1);
        int first = 0;
        int visible_count = 0;
        int visible_sprite_cost = 0;
        const int rendered_option_count = choice_options_visible ? choice_options_count : choice_options_revealed;
        // Revealing off-page options must not switch the visible page and
        // briefly expose it before returning to the initial selection.
        const int target_index = bn::min(choice_index, rendered_option_count - 1);
        for(int index = 0; index < rendered_option_count; ++index)
        {
            int width = 0;
            int sprite_cost = 0;
            const bn::string<64>& option = choice_options[index];
            for(int character_index = 0; character_index < option.size();)
            {
                const int sequence_size = utf8_sequence_size(static_cast<unsigned char>(option[character_index]));
                if(character_index + sequence_size > option.size()) break;
                bn::string<8> glyph;
                for(int byte = 0; byte < sequence_size; ++byte) glyph.push_back(option[character_index + byte]);
                const int advance = generator.width(glyph);
                if(width + advance > cell_width - 16) break;
                width += advance;
                ++sprite_cost;
                character_index += sequence_size;
            }
            sprite_cost = bn::max(1, sprite_cost);
            if(visible_count > 0 && (visible_count >= capacity || visible_sprite_cost + sprite_cost > max_option_sprite_cost))
            {
                if(target_index < index) break;
                first = index;
                visible_count = 0;
                visible_sprite_cost = 0;
            }
            if(index == target_index && sprite_cost > max_option_sprite_cost)
            {
                text_generated = false;
                break;
            }
            if(index >= first)
            {
                ++visible_count;
                visible_sprite_cost += sprite_cost;
            }
        }
        const bool has_cursor = choice_cursor_image && choice_cursor_image[0];
        for(int index = first; index < bn::min(first + visible_count, rendered_option_count); ++index)
        {
            const int local = index - first;
            const bool column_major = choice_data.column_major && columns > 1;
            const int x = origin_x + menu_layout::column(local, columns, rows, column_major) * (cell_width + menu_layout::gap);
            const int y = text_top_y + (choice_prompt_rows + menu_layout::row(local, columns, rows, column_major)) * line_height;
            const int option_text_y = y + (line_height - generator.font().item().shape_size().height()) / 2;
            bn::string<64> visible_option;
            int width = 0;
            const bn::string<64>& source_option = choice_options[index];
            for(int character_index = 0; character_index < source_option.size();)
            {
                const int sequence_size = utf8_sequence_size(static_cast<unsigned char>(source_option[character_index]));
                if(character_index + sequence_size > source_option.size()) break;
                bn::string<8> glyph;
                for(int byte = 0; byte < sequence_size; ++byte) glyph.push_back(source_option[character_index + byte]);
                const int advance = generator.width(glyph);
                if(width + advance > cell_width - 16) break;
                for(int byte = 0; byte < sequence_size; ++byte) visible_option.push_back(source_option[character_index + byte]);
                width += advance;
                character_index += sequence_size;
            }
            const int offset = horizontal_align && horizontal_align[0] == 'r' ? cell_width - 16 - width
                : horizontal_align && horizontal_align[0] == 'c' ? (cell_width - 16 - width) / 2 : 0;
            if(right_to_left) reverse_rtl_line(visible_option);
            bool cursor_rendered = false;
            if(choice_options_visible && index == choice_index)
            {
                if(has_cursor)
                {
                    const int cursor_x = right_to_left ? x + offset + width + 8 : x + 8 + offset;
                    const auto* animated_cursor = cursor_playback.sprite;
                    auto cursor = GraphicsManager::instance().create_ui_sprite_frame(
                        animated_cursor ? animated_cursor->graphics_name : choice_cursor_image,
                        cursor_x - 120, y + 8 - 80, cursor_playback.frame());
                    if(cursor.has_value())
                    {
                        cursor->set_horizontal_flip(right_to_left);
                        cursor->set_bg_priority(0);
                        cursor->set_z_order(-3);
                        if(!rendered_sprites.full())
                        {
                            rendered_sprites.push_back(*cursor);
                            cursor_rendered = true;
                        }
                    }
                }
            }
            const int option_x = x + (right_to_left ? 0 : 16) + bn::max(0, offset);
            text_generated = generate_screen_text(generator, option_x, option_text_y, visible_option, rendered_sprites) && text_generated;
            if(choice_options_visible && index == choice_index && !cursor_rendered)
            {
                const int cursor_glyph_x = right_to_left ? x + offset + width + 8 : x + offset;
                text_generated = generate_screen_text(generator, cursor_glyph_x, option_text_y, right_to_left ? "<" : ">", rendered_sprites) && text_generated;
            }
        }
        choice_render_ready = text_generated;
        choice_render_cached = text_generated && choice_options_visible && portrait_ready;
        if(!text_generated && !choice_resource_warning) BN_LOG("[MENU] Not enough sprite resources for the visible page; confirmation waits until it can be rendered.");
        choice_resource_warning = !text_generated;
    }
    else if(choice_visible) choice_render_ready = false;
#endif
    dialogue_sprite_count = rendered_sprites.size();
    if(visible && !choice_visible && !closing && !initial_page_layout && frame_animation >= 8 && text_generated && portrait_ready &&
       !show_pause && (!show_frame || dialogue_frame_sprite_count == frame_piece_count))
        cached_dialogue_reveal_count = int16_t(reveal_count);
    render_variable_text();
}

void DialogueManager::sync_screen_fade()
{
    const bool fading = GraphicsManager::instance().is_blend_fade_active();
    for(auto& sprite : rendered_sprites) sprite.set_blending_enabled(fading);
}
