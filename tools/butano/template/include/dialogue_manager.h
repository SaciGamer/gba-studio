#ifndef DIALOGUE_MANAGER_H
#define DIALOGUE_MANAGER_H

#include "bn_string.h"
#include "bn_sprite_ptr.h"
#include "bn_vector.h"
#include "bn_array.h"
#include "bn_span.h"
#include "resource_types.h"
#include "sprite_animation_timing.h"
#include "menu_layout.h"
#include "gba_studio_features.h"
#include <cstdint>

class DialogueManager {
    bn::string<256> text;
    bn::string<256> full_text;
    bn::string<2048> paged_text;
    sprite_animation::ImagePlayback pause_playback;
    int page_start = 0;
    int page_break = 0;
    bool paged_dialogue = false;
    bool page_ready = false;
    bool visible = false;
    bool acknowledged = false;
    bool manual_close = false;
    bool animate_text = true;
    int animation_interval = 2;
    int reveal_count = 0;
    int reveal_tick = 0;
    int frame_tick = 0;
    int page_index = 0;
    int page_count = 0;
    bool choice_visible = false;
#if GBA_STUDIO_FEATURE_CHOICES
    DialogueChoiceEventData choice_data{};
    const void* choice_owner = nullptr;
    bool choice_acknowledged = false;
    bool choice_cancelled = false;
    bn::string<256> choice_prompt_text;
    int choice_reveal_count = 0;
    int choice_reveal_tick = 0;
    int choice_options_revealed = 0;
    int choice_option_reveal_tick = 0;
    bool choice_options_visible = false;
    bool choice_render_ready = false;
    bool choice_render_cached = false;
    const char* choice_cursor_image = nullptr;
    sprite_animation::ImagePlayback cursor_playback;
    bool choice_resource_warning = false;
#endif
    bool closing = false;
    bool close_finished = false;
    int frame_animation = 0;
#if GBA_STUDIO_FEATURE_CHOICES
    int choice_index = 0;
    bn::array<bn::string<64>, menu_layout::max_options> choice_options{};
    int choice_prompt_rows = 0;
    int choice_options_count = 0;
    int choice_columns() const { return menu_layout::columns_for_position(choice_data.columns, choice_data.menu_position); }
    int choice_rows() const { return menu_layout::visible_rows(choice_data.menu_position, choice_prompt_rows); }
#endif
    const char* horizontal_align = "center";
    const char* vertical_align = "bottom";
    const char* dialogue_font = "fixed8x16";
    const char* avatar_image = "";
    sprite_animation::ImagePlayback portrait_playback;
    sprite_animation::ImagePlayback next_portrait_playback;
    void select_portrait_animation(const char* direction, const char* actor_id);
    const char* avatar_placement = "inside";
    const char* avatar_anchor = "top-left";
    const char* cursor_image_override = nullptr;
    const char* frame_image_override = nullptr;
    int avatar_size = 16;
    int avatar_x = 112, avatar_y = 16;
    bool show_frame = true;
    bool right_to_left = false;
    bool variable_text_visible = false;
    VariableTextEventData variable_text{};
#if GBA_STUDIO_FEATURE_UI
    struct UiElementState {
        const char* id = nullptr;
        UiSetTextEventData text{};
#if GBA_STUDIO_FEATURE_UI_IMAGE
        const Sprites* image = nullptr;
        const SpriteAnimationDefinition* image_clip = nullptr;
        int image_frame = 0;
        uint8_t image_speed = 0, image_elapsed = 0;
        enum class ImagePlayback : uint8_t { stopped, loop, once } image_playback = ImagePlayback::stopped;
        bool image_reverse = false, image_starting = false;
#endif
        bn::string<64> storage;
        int sprite_start = 0, sprite_count = 0;
        bool visible = false;
        bool hidden = false;
        bool sprites_visible = false;
        bool rendered = false;
        bool dirty = true;
#if GBA_STUDIO_FEATURE_UI_ANIMATION
        bool move_active = false;
        bool blink_active = false;
        bool blink_visible = true;
        int start_x = 0, start_y = 0, target_x = 0, target_y = 0;
        int move_speed_units = 16, move_speed_accumulator = 0, move_elapsed = 0;
        int blink_speed_units = 16, blink_elapsed = 0, blink_duration = 0, blink_tick = 0;
        bool wave_active = false, fade_active = false;
        int wave_phase = 0, wave_speed_units = 16, wave_elapsed = 0, wave_duration = 0;
        int fade_phase = 0, fade_speed_units = 16, fade_elapsed = 0, fade_duration = 0;
#endif
        bool should_show() const {
            return visible && !hidden
#if GBA_STUDIO_FEATURE_UI_ANIMATION
                && !(blink_active && !blink_visible)
#endif
                ;
        }
    };
    bn::array<UiElementState, 16> ui_elements{};
    UiElementState* get_or_create_ui(const char* id);
    void release_ui_sprites(UiElementState& state);
#if GBA_STUDIO_FEATURE_UI_IMAGE
    bool render_ui_image(const UiElementState& state);
    bool replace_ui_image_tiles(const UiElementState& state, int frame);
    void advance_ui_image(UiElementState& state);
#endif
    const char* last_ui_id = nullptr;
    bn::vector<bn::sprite_ptr, 128> ui_rendered_sprites;
#if GBA_STUDIO_FEATURE_UI_ANIMATION
    bn::array<int8_t, 128> ui_wave_offsets{};
    void apply_ui_animation_sprites();
#endif
#endif
    bn::vector<bn::sprite_ptr, 256> rendered_sprites;
    int dialogue_sprite_count = 0;
    int dialogue_frame_sprite_count = 0;
    int16_t cached_dialogue_reveal_count = -1;
    int16_t cached_portrait_frame = -1;

    void load_page();
    void clear_rendered();
    void render_variable_text();
    void render_ui_text();
    bool set_ui_hidden(const UiTargetEventData& data, bool hidden);
public:
    bool animate_portrait(const UiImageAnimationEventData& data);
    static DialogueManager& instance();
    bool show(const char* value, const char* font = "fixed8x16", bool frame = true, bool rtl = false, const char* horizontal = "center", const char* vertical = "bottom", bool animate = true, const char* speed = "medium", bool manual = false, const char* avatar = "", int avatar_size = 16, const char* avatar_placement = "inside", const char* avatar_anchor = "top-left", int avatar_x = 112, int avatar_y = 16, const char* direction = nullptr, const char* actor_id = nullptr, bool confirm_every_three_lines = false, const UiImageAnimationEventData* initial_animation = nullptr);
    bool set_ui_images(const DialogueSkinEventData& data);
    bool acknowledge();
    bool manual_reveal_finished() const { return !visible || (manual_close && frame_animation >= 8 && reveal_count >= static_cast<int>(text.size())); }
    void hide();
    const bn::string<256>& current_text() const { return text; }
    bool is_visible() const { return visible; }
    int current_page() const { return page_index; }
    int total_pages() const { return page_count; }
    bool show_choice(const DialogueChoiceEventData& data, const void* owner, const char* actor_id = nullptr);
    void dismiss_choice(const void* owner);
    bool show_variable_text(const VariableTextEventData& data);
    bool set_ui_text(const UiSetTextEventData& data);
#if GBA_STUDIO_FEATURE_UI_IMAGE
    bool set_ui_image(const UiSetImageEventData& data);
    bool animate_ui_image(const UiImageAnimationEventData& data);
#endif
    bool set_ui_value(const UiSetValueEventData& data);
    bool animate_ui(const UiAnimateEventData& data);
    bool destroy_ui(const UiTargetEventData& data);
    bool hide_ui(const UiTargetEventData& data) { return set_ui_hidden(data, true); }
    bool show_ui(const UiTargetEventData& data) { return set_ui_hidden(data, false); }
    bool stop_ui_animation(const UiAnimationStopEventData& data);
#if GBA_STUDIO_FEATURE_CHOICES
    void move_choice(int dx, int dy) {
        if(!choice_visible || !choice_render_ready || !choice_options_visible || frame_animation < 8 || choice_options_count <= 0) return;
        choice_index = menu_layout::move(choice_index, choice_options_count, choice_columns(), choice_rows(), choice_data.column_major && choice_columns() > 1, dx, dy);
        choice_render_ready = false;
        choice_render_cached = false;
    }
    void cycle_choice(int direction = 1) { move_choice(0, direction); }
    bool acknowledge_choice();
    bool cancel_choice();
    int choice_index_value() const { return choice_index; }
#else
    void move_choice(int, int) {}
    void cycle_choice(int = 1) {}
    bool acknowledge_choice() { return false; }
    bool cancel_choice() { return false; }
    int choice_index_value() const { return 0; }
#endif
    bool is_choice_visible() const { return choice_visible; }
    void render();
    void sync_screen_fade();
    [[nodiscard]] bn::span<const bn::sprite_ptr> spotlight_dialogue_sprites() const {
        return { rendered_sprites.data(), rendered_sprites.size() };
    }
    [[nodiscard]] bn::span<const bn::sprite_ptr> spotlight_ui_sprites() const {
#if GBA_STUDIO_FEATURE_UI
        return { ui_rendered_sprites.data(), ui_rendered_sprites.size() };
#else
        return {};
#endif
    }
};

#endif
