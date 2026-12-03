#pragma once
#include <cstdint>
#include "resource_types.h"
class GraphicsManager {
public:
    bool copy_actor_properties(const ActorCopyPropertiesEventData&) { std::abort(); }
    bool set_actor_position(const char*, int, int) { std::abort(); }
    bool set_actor_flip(const ActorFlipEventData&) { std::abort(); }
    bool set_actor_blend(const ActorBlendEventData&) { std::abort(); }
    bool set_background_blend(const BackgroundBlendEventData&) { std::abort(); }
    void begin_blend_fade() {}
    void end_blend_fade() {}
    bool write_numeric_actor_property(const char*, int, int) { return false; }
    bool write_numeric_trigger_property(const char*, int, int) { return false; }
    bool set_actor_transform(const char*, int, int, int, int = 0xffffff) { std::abort(); }
    // Default harness body is 1 pixel; geometry is covered by actor-facing-trigger-native.
    bool player_overlaps_trigger(const ScriptTrigger& t, int x, int y) const {
        return x < t.x + t.width && x + 1 > t.x && y < t.y + t.height && y + 1 > t.y;
    }
    TriggerActorBody trigger_actors[2] = {};
    int trigger_actors_count = 0;
    int trigger_actor_count() const { return trigger_actors_count; }
    TriggerActorBody trigger_actor_body(int index) const { return trigger_actors[index]; }
    bool actor_is_facing(const char*, const char*, bool = true, bool = true, int = 0, int = 0) const { return false; }
    void change_default_palettes(const char* const*) { std::abort(); }
    uint32_t revision = 0;
    ScriptTrigger get_script_trigger(int, const ScriptTrigger& source) const { return source; }
    const ScriptTrigger& resolve_script_trigger(int, const ScriptTrigger& source, ScriptTrigger&) const { return source; }
    static GraphicsManager& instance() { static GraphicsManager value; return value; }
    uint32_t get_scene_revision() const { return revision; }
};
