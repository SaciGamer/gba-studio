#include <iostream>
#include "game.h"
#include "graphics_manager.h"
#include "event_change_scene.h"
#include "input_manager.h"
#include "hooks.h"
#include "execution_pause.h"
#include "camera_manager.h"
#include "dialogue_manager.h"

extern ChangeScene changeScene;
int failures = 0;
void require(bool value, const char* message) {
    if(!value) { std::cerr << message << '\n'; ++failures; }
}
ScriptCommandData command(const char* name, const void* args) {
    return {name, args, -1, -1, -1};
}
enum class Origin { init, actor, trigger, button };

void transition_case(Origin origin, bool same_scene, const char* id) {
    auto& graphics = GraphicsManager::instance();
    ScriptCommand::instance().resetIndex();
    InputManager::instance() = InputManager();
    graphics = GraphicsManager();
    changeScene = ChangeScene{};
    trace.clear();

    const VariableSetValueData old_mark{"", VariableType::number, 1, false, nullptr, nullptr};
    const VariableSetValueData new_mark{"", VariableType::number, 2, false, nullptr, nullptr};
    const SceneChangeEventData transition{same_scene ? id : "next", 0, 0, "right", 1};
    const ScriptCommandData change[] = {command("EVENT_CHANGE_SCENE", &transition)};
    const char* buttons[] = {"START"};
    const ButtonWaitEventData binding{buttons, 1, true};
    const ScriptCommandData attached[] = {
        {"EVENT_WAIT_FOR_BUTTON", &binding, 2, 1, -1},
        {"EVENT_CHANGE_SCENE", &transition, 2, -1, -1},
    };
    const ScriptCommandData old_marker[] = {command("EVENT_VARIABLE", &old_mark)};
    const ScriptCommandData new_marker[] = {command("EVENT_VARIABLE", &new_mark)};
    ScriptTrigger triggers[] = {
        {0, 0, 8, 8, TriggerActivation::stay, origin == Origin::trigger, false, 0, change, 1, nullptr, 0},
        {0, 0, 8, 8, TriggerActivation::stay, true, same_scene, 0, old_marker, 1, nullptr, 0}
    };
    Scenes old_scene{}, new_scene{}, same_scene_target{};
    old_scene.id = id; old_scene.name = id;
    old_scene.triggers = triggers; old_scene.triggers_count = 2;
    if(origin == Origin::init) { old_scene.onInitScripts = change; old_scene.onInitCount = 1; }
    if(origin == Origin::button) {
        old_scene.onInitScripts = attached; old_scene.onInitCount = 2;
        old_scene.triggers_count = 0;
        InputManager::instance().pressed_buttons.insert("START");
    }
    new_scene.id = "next"; new_scene.name = "next";
    new_scene.onInitScripts = new_marker; new_scene.onInitCount = 1;
    same_scene_target.id = id; same_scene_target.name = id;
    same_scene_target.onInitScripts = new_marker; same_scene_target.onInitCount = 1;
    graphics.setScene(&old_scene);
    graphics.destination = same_scene ? &same_scene_target : &new_scene;
    if(origin == Origin::actor) { graphics.actor_program = change; graphics.actor_count = 1; }
    {
        Game game;
        game.update(); // Starts the transition; source scene is still current.
        require(graphics.loads == 0 && trace.empty(), "first transition visit must yield before loading");
        const int actor_updates = graphics.actor_updates;
        if(origin == Origin::button) {
            require(!InputManager::instance().pressed("START"), "attached override must suppress the default button action");
            old_scene.triggers_count = 2;
        }
        game.update(); // Fade completes and the production handler loads the target.
        require(graphics.loads == 1 && graphics.spawns == 1, "transition must load and spawn exactly once");
        require(trace.empty(), "no source trigger may execute after scene load in the same frame");
        if(origin == Origin::init || origin == Origin::button)
            require(graphics.actor_updates == actor_updates, "OnInit scene change must skip source actor interaction");
        game.update();
        if(same_scene)
            require(trace == std::vector<int>({2}), "same-scene reload must reset once triggers for the new visit");
        else
            require(trace == std::vector<int>({2}), "target OnInit must start next frame and remain registered");
        if(!same_scene) {
            InputManager::instance().pressed_buttons.insert("menu");
            game.update();
            require(game.is_running(), "the legacy menu action for Select must not quit the game");
            require(trace == std::vector<int>({2}), "target OnInit must not be cancelled by stale trigger state");
        }
    }
}

void world_pause_case() {
    auto& graphics = GraphicsManager::instance();
    auto& scheduler = ScriptCommand::instance();
    auto& input = InputManager::instance();
    auto& camera = CameraManager::instance();
    auto& ui = DialogueManager::instance();
    scheduler.resetIndex();
    graphics = GraphicsManager();
    input = InputManager();
    changeScene = ChangeScene{};
    camera.updates = 0;
    ui.renders = 0;
    const char* keys[] = {"START"};
    const ButtonWaitEventData binding{keys, 1, true};
    const ExecutionPauseEventData pause{true, true, true};
    const ScriptCommandData program[] = {
        {"EVENT_WAIT_FOR_BUTTON", &binding, 2, 1, -1},
        {"EVENT_RESUME_EXECUTION", nullptr, 2, -1, -1},
        command("EVENT_PAUSE_EXECUTION", &pause),
    };
    Scenes scene{};
    scene.id = "1eabdb5e-eef0-41c8-a9b6-815e19fdecdd";
    scene.name = "Pause test";
    scene.onInitScripts = program;
    scene.onInitCount = 3;
    graphics.setScene(&scene);
    Game game;
    game.update();
    const int movement_at_pause = graphics.movement_updates;
    const int camera_at_pause = camera.updates;
    for(int frame = 0; frame < 3; ++frame) {
        game.update();
        game.render();
    }
    require(graphics.movement_updates == movement_at_pause && camera.updates == camera_at_pause &&
            graphics.sprite_updates == 0 && ui.renders == 3,
            "World pause freezes movement, camera and sprite updates while rendering UI");
    input.pressed_buttons.insert("START");
    game.update();
    input.pressed_buttons.clear();
    require(!ExecutionPause::paused.world, "Start binding can resume a world pause");
    game.update();
    game.render();
    require(graphics.getScene() == &scene && graphics.loads == 0 &&
            graphics.movement_updates == movement_at_pause + 1 && camera.updates == camera_at_pause + 1 &&
            graphics.sprite_updates == 1 && ui.renders == 4, "Resume updates the same scene without reloading it");
}

int main() {
    transition_case(Origin::init, false, "init-source");
    transition_case(Origin::actor, false, "actor-source");
    transition_case(Origin::trigger, false, "trigger-source");
    transition_case(Origin::init, true, "self-init");
    transition_case(Origin::actor, true, "self-actor");
    transition_case(Origin::trigger, true, "self-trigger");
    transition_case(Origin::button, false, "button-source");
    transition_case(Origin::button, true, "self-button");
    world_pause_case();
    if(failures) return 1;
    std::cout << "Scene frame lifecycle passed (production game loop, scheduler, triggers and transition handler).\n";
}
