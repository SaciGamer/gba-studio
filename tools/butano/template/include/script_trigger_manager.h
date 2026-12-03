#ifndef SCRIPT_TRIGGER_MANAGER_H
#define SCRIPT_TRIGGER_MANAGER_H

#include "bn_array.h"
#include "bn_string.h"
#include "resource_types.h"
#include "runtime_capacity.h"

class ScriptTriggerManager {
    struct State {
        bool fired = false;
        int cooldown = 0;
        const ScriptCommandData* running_program = nullptr;
        int running_count = 0;
        const char* owner_id = nullptr;
        const char* activator_id = nullptr;
    };
    void advance(State& state);
    bn::string<64> scene_id;
    bn::array<State, 64> states;
    uint64_t contacts[GBA_STUDIO_MAX_ACTOR_DEFINITIONS + 1] = {};
    bool initialized = false;
public:
    void reset();
    void cancel_scene(const bn::string<64>& id);
    void update(const Scenes& scene, int player_x, int player_y,
                bool interact_pressed, bool input_pressed, bool touch_active);
};

#endif
