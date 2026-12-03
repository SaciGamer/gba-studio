#pragma once
#include <cstdlib>
#include <cstdint>
#include "resource_types.h"
class GraphicsManager {
public:
    ActorFadeState* fade_owner = nullptr;
    bn::string<64> fade_actor_id;
    EventStatus fade_actor(const ActorFadeEventData& data, bool, ActorFadeState& state) {
        if(!fade_owner) {fade_owner=&state;state.frame=0;fade_actor_id=data.actor_id;}
        if(fade_owner!=&state) return EventStatus::running;
        if(++state.frame<=data.duration_frames) return EventStatus::running;
        fade_owner=nullptr;state=ActorFadeState{};return EventStatus::completed;
    }
    void cancel_actor_fade(ActorFadeState* state=nullptr) {
        if(fade_owner && (!state || state==fade_owner)) {*fade_owner=ActorFadeState{};fade_owner=nullptr;}
    }
    EventStatus fade_background(const BackgroundFadeEventData&, bool, BackgroundFadeState&) { std::abort(); }
    void cancel_background_fade(BackgroundFadeState* = nullptr) {}
    int copy_count = 0;
    bool copy_result = true;
    void (*copy_callback)() = nullptr;
    bn::string<64> copy_source, copy_target;
    bool copy_actor_properties(const ActorCopyPropertiesEventData& data) {
        ++copy_count; copy_source = data.source_actor_id ? data.source_actor_id : ""; copy_target = data.actor_id ? data.actor_id : "";
        if(copy_callback) copy_callback();
        return copy_result;
    }
    bool set_actor_position(const char*, int, int) { std::abort(); }
    int sprite_change_count = 0;
    bool change_actor_palette(const char*, const char*) { std::abort(); }
    bool sprite_change_result = true;
    bn::string<64> sprite_change_actor, sprite_change_asset;
    bool change_actor_sprite(const char* actor, const char* sprite) {
        ++sprite_change_count; sprite_change_actor = actor ? actor : ""; sprite_change_asset = sprite ? sprite : "";
        return sprite_change_result;
    }
    int flip_count = 0;
    bn::string<64> flip_actor;
    bool set_actor_flip(const ActorFlipEventData& data) { ++flip_count; flip_actor = data.actor_id ? data.actor_id : ""; return true; }
    bool set_actor_blend(const ActorBlendEventData&) { std::abort(); }
    bool set_background_blend(const BackgroundBlendEventData&) { std::abort(); }
    void begin_blend_fade() {}
    void end_blend_fade() {}
    bn::string<64> direction_actor;
    int direction_value = -1;
    bool write_numeric_actor_property(const char* id, int property, int value) {
        if(!id || property != 2 || value < 0 || value > 3) return false;
        direction_actor = id; direction_value = value; return true;
    }
    bool trigger_enabled = false;
    bool write_numeric_trigger_property(const char* id, int property, int value) {
        if(!id || bn::string<64>(id) != "8d650072-7876-463d-a70d-d2560a9795ad" || property != 4) return false;
        trigger_enabled = value != 0; return true;
    }
    int scale_starts = 0;
    int scale_target = 100;
    bool set_actor_transform(const char* actor, int operation, int value, int duration, int = 0xffffff) {
        if((operation != 1 && operation != 3) || !actor || !actor[0] || duration < 1 || duration > 600) return false;
        if(operation == 1) {
            ++scale_starts;
            scale_target = value;
        }
        return true;
    }
    const ScriptTrigger& resolve_script_trigger(int, const ScriptTrigger& source, ScriptTrigger&) const { return source; }
    bool player_overlaps_trigger(const ScriptTrigger& t, int x, int y) const {
        return x < t.x + t.width && x + 1 > t.x && y < t.y + t.height && y + 1 > t.y;
    }
    int trigger_actor_count() const { return 0; }
    TriggerActorBody trigger_actor_body(int) const { return {}; }
    bool facing_result = false;
    mutable bn::string<64> facing_source, facing_target;
    mutable bool facing_look_x = true, facing_look_y = true;
    mutable int facing_distance_x = 0, facing_distance_y = 0;
    bool actor_is_facing(const char* source, const char* target, bool look_x = true, bool look_y = true, int distance_x = 0, int distance_y = 0) const {
        facing_source = source ? source : ""; facing_target = target ? target : "";
        facing_look_x = look_x; facing_look_y = look_y;
        facing_distance_x = distance_x; facing_distance_y = distance_y;
        return facing_result;
    }
    void change_default_palettes(const char* const*) { std::abort(); }
    bool set_actor_visual_effect(const char*, int, int, int) { std::abort(); }
    void set_global_sprite_blending() {}
    uint32_t revision = 0;
    ScriptTrigger get_script_trigger(int, const ScriptTrigger& source) const { return source; }
    bool show_emote(const char*, const ShowEmoteEventData&) { std::abort(); }
    bool animate_emote(const char*, const UiImageAnimationEventData&) { std::abort(); }
    static GraphicsManager& instance() { static GraphicsManager value; return value; }
    uint32_t get_scene_revision() const { return revision; }
    bool set_actor_visible(const char*, bool) { std::abort(); }
    bool set_all_actors_visible(bool) { std::abort(); }
};
