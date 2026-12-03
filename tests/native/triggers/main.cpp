#include <cstdlib>
#include <iostream>
#include "script_trigger_manager.h"
#include "script_command_manager.h"
#include "event_change_scene.h"
#include "graphics_manager.h"

ChangeScene changeScene;

void require(bool condition, const char* message) {
    if(!condition) { std::cerr << message << '\n'; std::exit(1); }
}

const ScriptCommandData programs[2] = {
    {"TEST", nullptr, -1, -1, -1},
    {"TEST", nullptr, -1, -1, -1}
};

ScriptTrigger make_trigger(TriggerActivation activation, int index = 0) {
    return {0, 0, 10, 10, activation, true, false, 0,
            &programs[index], 1, &programs[index], 1};
}

Scenes make_scene(const ScriptTrigger* triggers, int count = 1) {
    Scenes scene{};
    scene.id = "scene";
    scene.triggers = triggers;
    scene.triggers_count = count;
    return scene;
}

void tick(ScriptTriggerManager& manager, const Scenes& scene, bool inside = true,
          bool interact = false, bool input = false, bool touch = false) {
    manager.update(scene, inside ? 5 : 20, 5, interact, input, touch);
}

int main() {
    auto& scheduler = ScriptCommand::instance();
    {
        scheduler = ScriptCommand();
        ScriptTriggerManager manager;
        auto trigger = make_trigger(TriggerActivation::enter);
        trigger.enabled = false;
        const auto scene = make_scene(&trigger);
        tick(manager, scene);
        require(scheduler.records.empty(), "Initially disabled trigger must not activate");
        trigger.enabled = true;
        tick(manager, scene);
        require(scheduler.records[programs].starts == 1, "Enabling inside the region must count as entry");
        trigger.enabled = false;
        tick(manager, scene); tick(manager, scene);
        require(scheduler.records[programs].completions == 1, "Disabling must let an already running program finish");
        tick(manager, scene);
        require(scheduler.records[programs].starts == 1, "Disabled trigger must prevent new activations");
    }
    {
        scheduler = ScriptCommand();
        ScriptTriggerManager manager;
        auto trigger = make_trigger(TriggerActivation::enter);
        trigger.once = true;
        trigger.cooldown_frames = 100;
        const auto scene = make_scene(&trigger);
        tick(manager, scene);
        tick(manager, scene, false);
        tick(manager, scene, false);
        const auto& record = scheduler.records[programs];
        require(record.completions == 1, "once/enter script must resume outside region during cooldown");
        require(!record.occupied, "completed trigger must release its scheduler slot");
        for(int i = 0; i < 110; ++i) tick(manager, scene, i % 2 == 0);
        require(record.starts == 1, "once trigger must not restart after completion");
    }
    for(auto activation : {TriggerActivation::stay, TriggerActivation::timer,
                          TriggerActivation::touch, TriggerActivation::interact,
                          TriggerActivation::input}) {
        scheduler = ScriptCommand();
        ScriptTriggerManager manager;
        auto trigger = make_trigger(activation);
        const auto scene = make_scene(&trigger);
        for(int i = 0; i < 3; ++i) tick(manager, scene, true, true, true, true);
        require(scheduler.records[programs].starts == 1, "held activation must not restart a running script");
        require(scheduler.records[programs].completions == 1, "held activation must finish its script");
        tick(manager, scene, true, true, true, true);
        require(scheduler.records[programs].starts == 2, "trigger can fire again on a later frame");
    }
    {
        scheduler = ScriptCommand();
        ScriptTriggerManager manager;
        auto trigger = make_trigger(TriggerActivation::exit);
        trigger.on_enter = programs;
        trigger.on_leave = programs + 1;
        const auto scene = make_scene(&trigger);
        tick(manager, scene);
        require(scheduler.records.empty(), "exit script must not fire on entry");
        for(int i = 0; i < 3; ++i) tick(manager, scene, false);
        require(scheduler.records[programs + 1].completions == 1, "exit must resume the leave program");
        require(scheduler.records[programs].visits == 0, "exit must not execute the enter program");
    }
    {
        scheduler = ScriptCommand();
        ScriptTriggerManager manager;
        auto trigger = make_trigger(TriggerActivation::stay);
        trigger.cooldown_frames = 5;
        const auto scene = make_scene(&trigger);
        for(int i = 0; i < 5; ++i) tick(manager, scene);
        require(scheduler.records[programs].starts == 1, "cooldown must gate new firings, not execution");
        tick(manager, scene);
        require(scheduler.records[programs].starts == 2, "cooldown expires relative to activation");
    }
    {
        scheduler = ScriptCommand();
        ScriptTriggerManager manager;
        ScriptTrigger triggers[] = {make_trigger(TriggerActivation::enter), make_trigger(TriggerActivation::enter, 1)};
        const auto scene = make_scene(triggers, 2);
        for(int i = 0; i < 3; ++i) tick(manager, scene);
        require(scheduler.records[programs].completions == 1 && scheduler.records[programs + 1].completions == 1,
                "independent triggers must both progress once per frame");
        auto next_scene = make_scene(nullptr, 0);
        next_scene.id = "next";
        tick(manager, next_scene);
        require(scheduler.cancellations == 1 && scheduler.cancelled_scene == "scene", "scene switch must cancel old scheduler instances");
    }
    {
        scheduler = ScriptCommand();
        ScriptTriggerManager manager;
        auto trigger = make_trigger(TriggerActivation::enter);
        const auto scene = make_scene(&trigger);
        tick(manager, scene);
        tick(manager, scene, false);
        tick(manager, scene);
        require(scheduler.records[programs].starts == 1, "entry while running must not queue or restart");
        tick(manager, scene);
        require(scheduler.records[programs].starts == 1, "entry consumed while running must not fire later");
        tick(manager, scene, false);
        tick(manager, scene);
        require(scheduler.records[programs].starts == 2, "new entry after completion must restart the entire body");
        const int visits = scheduler.records[programs].visits;
        auto next_scene = make_scene(nullptr, 0);
        next_scene.id = "next";
        tick(manager, next_scene);
        tick(manager, next_scene);
        require(scheduler.records[programs].visits == visits && !scheduler.records[programs].occupied,
                "scene change must cancel a running trigger without resuming it");
    }
    {
        scheduler = ScriptCommand();
        ScriptTriggerManager manager;
        auto trigger = make_trigger(TriggerActivation::enter);
        const auto scene = make_scene(&trigger);
        tick(manager, scene);
        trigger.enabled = false;
        tick(manager, scene);
        tick(manager, scene);
        require(scheduler.records[programs].completions == 1, "disable gates activation, not a program already running");
    }
    {
        scheduler = ScriptCommand();
        scheduler.durations[programs] = 1;
        ScriptTriggerManager manager;
        auto trigger = make_trigger(TriggerActivation::stay);
        const auto scene = make_scene(&trigger);
        tick(manager, scene);
        require(scheduler.records[programs].completions == 1 && !scheduler.records[programs].occupied,
                "instant completion must release its slot in the same frame");
        trigger.enabled = false;
        tick(manager, scene);
        require(scheduler.records[programs].starts == 1, "disabled trigger must not start a script");
    }
    {
        scheduler = ScriptCommand();
        const ScriptCommandData leave{"TEST", nullptr, -1, -1, -1};
        scheduler.durations = {{programs, 1}, {programs + 1, 1}, {&leave, 1}};
        ScriptTriggerManager manager;
        ScriptTrigger triggers[] = {make_trigger(TriggerActivation::enter, 1), make_trigger(TriggerActivation::enter)};
        triggers[0].x = 5;
        triggers[1].on_leave = &leave;
        triggers[0].exclusivity_group = triggers[1].exclusivity_group = 0;
        const auto scene = make_scene(triggers, 2);
        manager.update(scene, 2, 5, false, false, false);
        manager.update(scene, 7, 5, false, false, false);
        require(scheduler.activations == std::vector<const ScriptCommandData*>{programs},
                "the earlier entry must own the group even when it is listed later");
        manager.update(scene, 12, 5, false, false, false);
        require(scheduler.activations == std::vector<const ScriptCommandData*>{programs, &leave, programs + 1},
                "the previous owner's exit must run before the waiting entry in the same frame");
        manager.reset();
        scheduler.activations.clear();
        manager.update(scene, 7, 5, false, false, false);
        require(scheduler.activations == std::vector<const ScriptCommandData*>{programs + 1},
                "simultaneous entries must use scene order");
        manager.reset();
        scheduler.activations.clear();
        triggers[1].exclusivity_group = 1;
        manager.update(scene, 7, 5, false, false, false);
        require(scheduler.activations == std::vector<const ScriptCommandData*>{programs + 1, programs},
                "separate groups must activate independently");
    }
    {
        scheduler = ScriptCommand();
        scheduler.durations = {{programs, 1}, {programs + 1, 1}};
        auto& graphics = GraphicsManager::instance();
        const char* actor = "a18f93fa-a437-4246-ae81-ec80e198a63e";
        const char* selected[] = {actor};
        graphics.trigger_actors_count = 2;
        graphics.trigger_actors[0] = {actor, 12, 5, 1, 1};
        graphics.trigger_actors[1] = {"ad5d95f1-8d75-4ee8-b598-6e664bacd1e1", 12, 5, 1, 1};
        ScriptTriggerManager manager;
        ScriptTrigger triggers[] = {make_trigger(TriggerActivation::enter), make_trigger(TriggerActivation::enter, 1)};
        triggers[0].exclusivity_group = triggers[1].exclusivity_group = 0;
        triggers[1].x = 5;
        const auto scene = make_scene(triggers, 2);
        manager.update(scene, 2, 5, false, false, false);
        require(scheduler.activators == std::vector<std::string>{"__PLAYER__"}, "legacy trigger ignores NPC overlap");
        triggers[1].activators = TriggerActivators::selected;
        triggers[1].activator_ids = selected;
        triggers[1].activator_count = 1;
        manager.update(scene, 7, 5, false, false, false);
        require(scheduler.activators == std::vector<std::string>{"__PLAYER__", actor},
                "selected actor can enter its own group while the player owns another trigger");
        manager.update(scene, 12, 5, false, false, false);
        require(scheduler.activators == std::vector<std::string>{"__PLAYER__", actor, "__PLAYER__"},
                "player exit retains player context and selected trigger excludes the player");
        graphics.trigger_actors[0].width = 0;
        manager.update(scene, 12, 5, false, false, false);
        require(scheduler.activators == std::vector<std::string>{"__PLAYER__", actor, "__PLAYER__", actor},
                "actor exit keeps its identity when its collider is removed");
        triggers[1].activators = TriggerActivators::any;
        manager.reset();
        scheduler.activators.clear();
        manager.update(scene, 12, 5, false, false, false);
        require(scheduler.activators == std::vector<std::string>{"__PLAYER__", graphics.trigger_actors[1].id},
                "any actor accepts both player and NPC");
    }
    std::cout << "Native trigger behavior passed (production manager, scheduler test double).\n";
}
