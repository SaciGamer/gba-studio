#include "script_trigger_manager.h"
#include "execution_pause.h"
#include "script_command_manager.h"
#include "gba_studio_features.h"
#if GBA_STUDIO_FEATURE_SCENE_CHANGE
#include "event_change_scene.h"
#endif
#include "graphics_manager.h"
#include "runtime_name.h"

namespace {
    bool transition_active() {
#if GBA_STUDIO_FEATURE_SCENE_CHANGE
        return changeScene.active;
#else
        return false;
#endif
    }
}

void ScriptTriggerManager::reset()
{
    scene_id = "";
    states = bn::array<State, 64>();
    for(auto& contact : contacts) contact = 0;
    initialized = false;
}

void ScriptTriggerManager::cancel_scene(const bn::string<64>& id)
{
    if(scene_id == id) reset();
}

void ScriptTriggerManager::advance(State& state)
{
    if(ScriptCommand::instance().execute(scene_id, state.running_program, state.running_count, state.activator_id, state.owner_id))
    {
        // Unlike scene OnInit, completed triggers do not need to retain a
        // scheduler slot: fired/running state controls their next activation.
        ScriptCommand::instance().restart(scene_id, state.running_program, state.activator_id, state.owner_id);
        state.running_program = nullptr;
        state.running_count = 0;
    }
}

void ScriptTriggerManager::update(const Scenes& scene, int player_x, int player_y,
                                  bool interact_pressed, bool input_pressed, bool touch_active)
{
    const uint32_t scene_revision = GraphicsManager::instance().get_scene_revision();
    if(!initialized || scene_id != scene.id) {
        if(initialized) ScriptCommand::instance().cancel_scene(scene_id);
        reset(); scene_id = scene.id ? scene.id : ""; initialized = true;
    }
    const auto interrupted = [&] {
        return transition_active() || GraphicsManager::instance().get_scene_revision() != scene_revision;
    };
    const auto update_trigger = [&](const ScriptTrigger& trigger, State& state, bool inside, bool was_inside,
                                    bool accepts_input, bool player, const char* activator) {
        state.owner_id = trigger.id;
        if(player && state.cooldown > 0) --state.cooldown;
        const bool entered = inside && !was_inside;
        const bool exited = !inside && was_inside;
        if(state.running_program)
        {
            // once, cooldown and region/input conditions gate new activations,
            // not a cooperative program already in flight. Use single-instance
            // semantics: ignore retriggers until completion, with no queue.
            if(player) advance(state);
            return player && interrupted();
        }
        if(!trigger.enabled || state.cooldown > 0 || (trigger.once && state.fired)) return false;
        const bool leave_script_available = trigger.on_leave && trigger.on_leave_count > 0;
        const bool fire_leave = exited && (trigger.activation == TriggerActivation::exit || leave_script_available);
        bool fire = fire_leave;
        if(!fire_leave) {
            switch(trigger.activation) {
                case TriggerActivation::enter: fire = entered; break;
                case TriggerActivation::exit: fire = false; break;
                case TriggerActivation::stay: fire = inside; break;
                case TriggerActivation::interact: fire = player && inside && interact_pressed; break;
                case TriggerActivation::touch: fire = player && inside && touch_active; break;
                case TriggerActivation::input: fire = accepts_input && input_pressed; break;
                case TriggerActivation::timer: fire = inside; break;
                default: break;
            }
        }
        if(fire) {
            const ScriptCommandData* program = fire_leave ? trigger.on_leave : trigger.on_enter;
            const int program_count = fire_leave ? trigger.on_leave_count : trigger.on_enter_count;
            if(program && program_count > 0) {
                // A trigger may be entered and exited repeatedly. Restart the
                // selected program so its complete body runs on every firing.
                state.activator_id = activator;
                ScriptCommand::instance().restart(scene.id, program, activator, state.owner_id);
                state.running_program = program;
                state.running_count = program_count;
                state.fired = true; state.cooldown = trigger.cooldown_frames;
                advance(state);
                return interrupted();
            }
        }
        return false;
    };

    auto& graphics = GraphicsManager::instance();
    const auto update_contacts = [&](int actor, const TriggerActorBody& body) {
        const bool player = actor == 0;
        const char* id = player ? "__PLAYER__" : body.id;
        auto& contact = contacts[actor];
        uint64_t occupied_groups = 0, processed_exits = 0;
        const auto accepts = [&](const ScriptTrigger& trigger) {
            if(trigger.activators == TriggerActivators::player) return player;
            if(trigger.activators == TriggerActivators::any) return true;
            for(int i = 0; i < trigger.activator_count; ++i)
                if(runtime_name_equal(trigger.activator_ids[i], id)) return true;
            return false;
        };
        const auto overlaps = [&](const ScriptTrigger& trigger) {
            return trigger.enabled && accepts(trigger) && (player
                ? graphics.player_overlaps_trigger(trigger, player_x, player_y) : body.overlaps(trigger));
        };
        // Release this actor's group owners before considering new contacts.
        for(int i = 0; i < scene.triggers_count && i < 64; ++i) {
            if(ExecutionPause::paused.triggers) return true;
            const auto& source = scene.triggers[i];
            const int group = source.exclusivity_group;
            const uint64_t bit = uint64_t(1) << i;
            if(group < 0 || group >= 64 || !(contact & bit)) continue;
            ScriptTrigger modified;
            const auto& trigger = graphics.resolve_script_trigger(i, source, modified);
            if(overlaps(trigger)) occupied_groups |= uint64_t(1) << group;
            else {
                processed_exits |= bit;
                contact &= ~bit;
                if(update_trigger(trigger, states[i], false, true, false, player, id)) return true;
            }
        }
        for(int i = 0; i < scene.triggers_count && i < 64; ++i) {
            if(ExecutionPause::paused.triggers) return true;
            const uint64_t bit = uint64_t(1) << i;
            if(processed_exits & bit) continue;
            const auto& source = scene.triggers[i];
            if(!player && !accepts(source)) continue;
            ScriptTrigger modified;
            const auto& trigger = graphics.resolve_script_trigger(i, source, modified);
            const int group = trigger.exclusivity_group;
            const bool grouped = group >= 0 && group < 64;
            auto& state = states[i];
            const bool was_inside = (contact & bit) != 0;
            bool inside = overlaps(trigger);
            if(grouped) {
                const uint64_t group_bit = uint64_t(1) << group;
                if(was_inside) inside = true;
                else if((occupied_groups & group_bit) || (trigger.once && state.fired)) inside = false;
                if(inside) occupied_groups |= group_bit;
            }
            if(inside) contact |= bit;
            else contact &= ~bit;
            if(update_trigger(trigger, state, inside, was_inside,
                player && accepts(trigger) && (!grouped || inside), player, id)) return true;
        }
        return false;
    };

    if(update_contacts(0, {})) return;
    bool has_actor_triggers = false;
    for(int i = 0; i < scene.triggers_count && i < 64; ++i)
        if(scene.triggers[i].activators != TriggerActivators::player) { has_actor_triggers = true; break; }
    if(!has_actor_triggers) return;
    for(int i = 0; i < graphics.trigger_actor_count(); ++i) {
        const auto body = graphics.trigger_actor_body(i);
        if(body.id && update_contacts(i + 1, body)) return;
    }
}
