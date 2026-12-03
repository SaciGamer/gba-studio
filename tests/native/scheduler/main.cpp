#include <iostream>
#include "local_variables.h"
#include "script_command_manager.h"
#include "execution_pause.h"
#include "script_trigger_manager.h"
#include "variable_manager.h"
#include "input_manager.h"
#include "resources.h"
#include "bn_log.h"
#include "hooks.h"
#include "event_change_scene.h"
#include "graphics_manager.h"

ChangeScene changeScene;

int failures = 0;
void require(bool condition, const char* message) {
    if(!condition) { std::cerr << message << '\n'; ++failures; }
}
ScriptCommandData command(const char* name, const void* args = nullptr, int next = -1, int branch = -1, int loop = -1) {
    return {name, args, next, branch, loop};
}
const VariableSetValueData mark1{"", VariableType::number, 1, false, nullptr, nullptr};
const VariableSetValueData mark2{"", VariableType::number, 2, false, nullptr, nullptr};
const VariableSetValueData mark3{"", VariableType::number, 3, false, nullptr, nullptr};
const VariableSetValueData mark4{"", VariableType::number, 4, false, nullptr, nullptr};
const VariableSetValueData read_loop{"", VariableType::number, 0, false, nullptr, "index"};
const VariableSetValueData read_child_loop{"", VariableType::number, 0, false, nullptr, "child_index"};
const VariableDefinition variables[] = {
    {"index", VariableType::number, 0, false, ""}, {"child_index", VariableType::number, 0, false, ""}
};
const WaitEventData wait2{0, 2, "frames"};
void reset() {
    ScriptCommand::instance().resetIndex();
    InputManager::instance() = InputManager();
    VariableManager::instance().initialize(variables, 2);
    SCRIPT_DEFINITIONS_COUNT = 0;
    trace.clear(); scheduler_logs.clear();
}

int main() {
    auto& scheduler = ScriptCommand::instance();
    auto& input = InputManager::instance();
    {
        reset();
        const char* scene = "3e060841-d43e-42da-8ab8-fe77eabfb888";
        const char* actor = "7f86b626-5cfb-41a5-abdb-b6a5f29aef2f";
        const char* trigger = "af505a82-bf64-471c-a06b-3296fc770ec2";
        const char* keys[] = {"START"};
        const ButtonWaitEventData binding{keys, 1, true};
        const ExecutionPauseEventData pause{true, false, true};
        const ScriptCommandData program[] = {
            command("EVENT_WAIT_FOR_BUTTON", &binding, 3, 1),
            command("EVENT_RESUME_EXECUTION", nullptr, 2),
            command("EVENT_VARIABLE", &mark2, 3),
            command("EVENT_PAUSE_EXECUTION", &pause, 4),
            command("EVENT_WAIT", &wait2, 5),
            command("EVENT_VARIABLE", &mark3),
        };
        const ScriptCommandData other[] = {command("EVENT_VARIABLE", &mark1)};
        require(!scheduler.execute(scene, program, 6, actor) && trace.empty(),
                "Self-pause must yield before the actor's next event");
        require(ExecutionPause::paused.actors && ExecutionPause::paused.world && !ExecutionPause::paused.triggers,
                "Only selected groups are paused");
        for(int frame = 0; frame < 5; ++frame)
            require(!scheduler.execute(scene, program, 6, actor), "Paused actor cannot advance");
        require(scheduler.execute(scene, other, 1, nullptr, trigger), "An unpaused trigger can still execute");
        input.pressed_buttons.insert("START");
        scheduler.update_button_bindings(scene);
        input.pressed_buttons.clear();
        require(trace == std::vector<int>({1, 2}) && !ExecutionPause::paused.world,
                "The same actor's button branch can resume during world pause");
        require(!scheduler.execute(scene, program, 6, actor) && trace == std::vector<int>({1, 2}),
                "The actor starts its next wait only after resuming");
        require(!scheduler.execute(scene, program, 6, actor) && trace == std::vector<int>({1, 2}),
                "The actor's wait must keep its full duration");
        require(scheduler.execute(scene, program, 6, actor) && trace == std::vector<int>({1, 2, 3}),
                "The actor resumes at its saved instruction without restarting");
    }
    {
        reset();
        ScriptTriggerManager manager;
        const ExecutionPauseEventData pause{false, true, false};
        const ScriptCommandData first[] = {
            command("EVENT_PAUSE_EXECUTION", &pause, 1), command("EVENT_VARIABLE", &mark1),
        };
        const ScriptCommandData second[] = {command("EVENT_VARIABLE", &mark2)};
        const ScriptCommandData resume[] = {command("EVENT_RESUME_EXECUTION")};
        const ScriptTrigger triggers[] = {
            {0, 0, 8, 8, TriggerActivation::enter, true, false, 0, first, 2, nullptr, 0, "d74ba0b1-0950-4b1d-8981-be9af193093f"},
            {0, 0, 8, 8, TriggerActivation::enter, true, false, 0, second, 1, nullptr, 0, "edacb1e6-cb8e-47e0-afbb-effca6f5f4fc"},
        };
        Scenes scene{};
        scene.id = "4b250bdf-4beb-4d16-be54-ef82316f0fd0";
        scene.triggers = triggers;
        scene.triggers_count = 2;
        manager.update(scene, 1, 1, false, false, false);
        manager.update(scene, 1, 1, false, false, false);
        require(trace.empty(), "Self-pausing trigger and later trigger must both freeze");
        require(scheduler.execute(scene.id, resume, 1, "e6a89865-c73d-4291-bf14-1c25642f68aa"), "An actor can resume the trigger group");
        manager.update(scene, 1, 1, false, false, false);
        require(trace == std::vector<int>({1, 2}), "Resume continues the first trigger and detects the second entry");
    }
    {
        reset();
        auto& graphics = GraphicsManager::instance();
        graphics.scale_starts = 0;
        const ActorTransformEventData scale[] = {{"__PLAYER__",120,0,25},{"__PLAYER__",80,0,25},{"__PLAYER__",100,0,25}};
        const ScriptCommandData program[] = {
            command("EVENT_ACTOR_SET_SCALE",&scale[0],1),
            command("EVENT_ACTOR_SET_SCALE",&scale[1],2),
            command("EVENT_ACTOR_SET_SCALE",&scale[2],3),
            command("EVENT_VARIABLE",&mark1),
        };
        for(int frame = 0; frame < 75; ++frame) {
            require(!scheduler.execute("scale",program,4), "Scale sequence must yield during its transitions");
            require(graphics.scale_starts == frame / 25 + 1 && graphics.scale_target == scale[frame / 25].value,
                    "Each scale target must start once and keep its full 25 frames");
        }
        require(scheduler.execute("scale",program,4) && trace == std::vector<int>({1}),
                "Scale sequence must advance after the last transition");
    }
    {
        reset();
        const char* scene="3b7cb3fb-1d6e-49d9-8e38-c83a6d1ee083";
        const char* owner="0596c207-0457-438b-9e90-69bd9e251034";
        const ActorFadeEventData fade{"__SELF__",2};
        const ScriptCommandData program[]={command("EVENT_ACTOR_FADE_OUT",&fade,1),command("EVENT_VARIABLE",&mark1)};
        require(!scheduler.execute(scene,program,2,owner) && trace.empty(),"Actor fade must yield before next");
        require(GraphicsManager::instance().fade_actor_id==owner,"Actor fade must bind Self");
        require(!scheduler.execute(scene,program,2,owner),"Actor fade must remain running for its duration");
        require(scheduler.execute(scene,program,2,owner) && trace==std::vector<int>({1}),"Actor fade must complete and advance next once");
        scheduler.restart(scene,program,owner);
        scheduler.execute(scene,program,2,owner);
        require(GraphicsManager::instance().fade_owner!=nullptr,"Actor fade restart must acquire channel");
        scheduler.cancel_actor(scene,owner);
        require(!GraphicsManager::instance().fade_owner,"Actor cancellation must release fade channel");
        scheduler.execute(scene,program,2,owner);
        scheduler.cancel_scene(scene);
        require(!GraphicsManager::instance().fade_owner,"Scene cancellation must release fade channel");
    }
    {
        reset();
        auto& graphics = GraphicsManager::instance(); graphics.sprite_change_count = 0;
        const char* scene = "6114a8c2-7e42-4b89-a7ad-6173a476a64a";
        const char* owner = "0ed0e3c2-fe1c-4bc9-927c-2f34b4d0494b";
        const ActorChangeSpriteEventData change{"__SELF__", "014d3235-1e03-4ffd-9073-8e8e1fc30221"};
        const ScriptCommandData program[] = {command("EVENT_ACTOR_CHANGE_SPRITE", &change, 1), command("EVENT_VARIABLE", &mark1)};
        require(scheduler.execute(scene, program, 2, owner), "Sprite change must complete and follow next");
        require(graphics.sprite_change_count == 1 && graphics.sprite_change_actor == owner && trace == std::vector<int>({1}), "Sprite change must bind Self and advance exactly once");
        reset(); graphics.sprite_change_result = false;
        scheduler.execute(scene, program, 2, owner);
        require(trace == std::vector<int>({1}) && !scheduler_logs.empty(), "Failed sprite replacement must report failure and advance without blocking the scheduler");
        graphics.sprite_change_result = true;
    }
    {
        reset();
        auto& graphics = GraphicsManager::instance(); graphics.flip_count = 0;
        const char* scene = "23671b1e-e225-4973-a45a-64fa97006cd1";
        const char* owner = "4dc28ae2-06b2-4f30-bada-258aa92a746c";
        const ActorFlipEventData flip{"__SELF__", 2, 2};
        const ScriptCommandData program[] = {command("EVENT_ACTOR_SET_FLIP", &flip, 1), command("EVENT_WAIT", &wait2, 2), command("EVENT_ACTOR_SET_FLIP", &flip)};
        for(int cycle = 0; cycle < 100; ++cycle) {
            require(!scheduler.execute(scene, program, 3, owner), "Restarted update must yield at a fresh WAIT");
            int frames = 0; while(!scheduler.execute(scene, program, 3, owner) && ++frames < 5) {}
            require(frames < 5 && graphics.flip_count == (cycle + 1) * 2, "Cached restart must execute both flips exactly once per update");
            require(graphics.flip_actor == owner, "Flip Self must resolve to the current actor");
            scheduler.restart(scene, program, owner);
        }
        const ScriptCommandData waiting[8][1] = {{command("EVENT_WAIT", &wait2)}, {command("EVENT_WAIT", &wait2)}, {command("EVENT_WAIT", &wait2)}, {command("EVENT_WAIT", &wait2)}, {command("EVENT_WAIT", &wait2)}, {command("EVENT_WAIT", &wait2)}, {command("EVENT_WAIT", &wait2)}, {command("EVENT_WAIT", &wait2)}};
        for(const auto& pending : waiting) require(!scheduler.execute(scene, pending, 1, owner), "Cached completed update must leave all eight active slots available");
        require(scheduler_logs.empty(), "Reusing a completed update must not leak scope or scheduler capacity");
    }
    {
        reset();
        auto& graphics = GraphicsManager::instance();
        graphics.copy_count = 0;
        const char* scene = "c282d417-fc8e-4ec9-acd2-4f3fa7088a81";
        const char* owner = "1dff50cf-01fc-4233-b71f-15b15dc0ed08";
        const ActorCopyPropertiesEventData copy{"__PLAYER__", "__SELF__", ACTOR_COPY_POSITION};
        const ActorCopyPropertiesEventData reverse{"__SELF__", "__PLAYER__", ACTOR_COPY_BLEND};
        const ForEventData loop{"index", 1, 3, 1};
        ScriptConditionData condition{}; condition.left.boolean_value = true;
        const ScriptCommandData script[] = {
            command("EVENT_IF", &condition, 1, 5),
            command("EVENT_FOR", &loop, 2, 4, 0),
            command("EVENT_ACTOR_COPY_PROPERTIES", &copy, 3),
            command("EVENT_CONTINUE", nullptr, 1, -1, 0),
            command("EVENT_VARIABLE", &mark1),
            command("EVENT_ACTOR_COPY_PROPERTIES", &reverse)
        };
        require(scheduler.execute(scene, script, 6, owner), "Copy within IF/FOR must complete cooperatively");
        require(graphics.copy_count == 3 && trace == std::vector<int>({1}), "Copy must follow then, next and continue indices");
        require(graphics.copy_target == owner && graphics.copy_source == "__PLAYER__", "Copy destination Self must bind to the script owner");
        scheduler.restart(scene, script, owner); condition.left.boolean_value = false;
        scheduler.execute(scene, script, 6, owner);
        require(graphics.copy_count == 4 && graphics.copy_source == owner && graphics.copy_target == "__PLAYER__", "Copy source Self and else branch must bind correctly");
        const ScriptCommandData with_break[] = {
            command("EVENT_FOR", &loop, 1, 3, 0), command("EVENT_ACTOR_COPY_PROPERTIES", &copy, 2),
            command("EVENT_BREAK", nullptr, 3, -1, 0)
        };
        scheduler.execute(scene, with_break, 3, owner);
        require(graphics.copy_count == 5, "Break must stop additional copies");
        const ScriptCommandData failed[] = {command("EVENT_ACTOR_COPY_PROPERTIES", &copy, 1), command("EVENT_VARIABLE", &mark2)};
        trace.clear(); graphics.copy_result = false;
        scheduler.execute(scene, failed, 2, owner);
        require(trace == std::vector<int>({2}) && !scheduler_logs.empty(), "Failed copy must report failure and preserve the scheduler's failure continuation behavior");
        graphics.copy_result = true;
        graphics.copy_callback = [] { ScriptCommand::instance().cancel_scene("c282d417-fc8e-4ec9-acd2-4f3fa7088a81"); };
        scheduler.restart(scene, failed, owner); trace.clear();
        scheduler.execute(scene, failed, 2, owner);
        require(trace.empty(), "Cancellation during a copy must skip the old continuation");
        graphics.copy_callback = nullptr;
    }
    {
        reset();
        auto& vm = VariableManager::instance();
        const char* actor = "519d2d20-ff1c-4c08-b147-686a1fda743f";
        const char* other = "dfcf5f39-71b8-4fa2-82fa-bab42072e019";
        const uint32_t a = local_owner_key("scene", actor);
        const uint32_t b = local_owner_key("scene", other);
        const uint32_t t = local_owner_key("scene", actor, true);
        require(!vm.set_number("__LOCAL__:A", 1), "Scene scripts cannot write owner locals");
        vm.local_owner = a;
        for(int i = 0; i < 8; ++i) {
            char id[] = "__LOCAL__:A"; id[10] = char('A' + i);
            require(vm.set_number(id, i + 1), "All eight local slots are writable");
        }
        require(!vm.set_number("__LOCAL__:I", 9), "A ninth slot is rejected");
        vm.local_owner = b; require(vm.get_number("local_A") == 0, "New instance locals start at zero");
        vm.set_number("local_A", 50);
        vm.local_owner = t; vm.set_number("local_A", 70);
        vm.local_owner = a; require(vm.get_number("local_H") == 8, "Local values remain between owner tabs");
        vm.reset_all(); require(vm.get_number("local_A") == 1, "Global reset leaves locals unchanged");
        const ScriptCommandData local_reset[] = {command("EVENT_LOCAL_VARIABLE_RESET")};
        scheduler.execute("scene", local_reset, 1, actor);
        require(vm.get_number("local_A") == 0 && vm.get_number("local_H") == 0, "Local reset clears every slot of its owner");
        vm.local_owner = b; require(vm.get_number("local_A") == 50, "Local reset preserves other actors");
        vm.local_owner = t; require(vm.get_number("local_A") == 70, "Local reset preserves triggers");
        vm.release_local_owner(b); vm.local_owner = b; require(vm.get_number("local_A") == 0, "Removed owner loses local storage");
        vm.clear_locals(); vm.local_owner = t; require(vm.get_number("local_A") == 0, "Scene transition clears all local banks");
        reset();
        const VariableSetValueData write_local{"__LOCAL__:A", VariableType::number, 19, false, nullptr, nullptr};
        const ScriptCommandData shared[] = {command("EVENT_WAIT", &wait2, 1), command("EVENT_VARIABLE", &write_local)};
        scheduler.execute("scene", shared, 2, actor);
        scheduler.execute("scene", shared, 2, other);
        for(int frame = 0; frame < 3; ++frame) { scheduler.execute("scene", shared, 2, actor); scheduler.execute("scene", shared, 2, other); }
        vm.local_owner = a; require(vm.get_number("local_A") == 19, "Actor local context survives Wait");
        vm.local_owner = b; require(vm.get_number("local_A") == 19, "Shared prefab program has independent scheduler owners");
        reset();
    }
    for(int direction=0;direction<4;++direction) {
        reset();
        const ActorDirectionEventData args{"__SELF__",direction};
        const ScriptCommandData script[] = {command("EVENT_ACTOR_SET_DIRECTION",&args,1),command("EVENT_VARIABLE",&mark1)};
        require(scheduler.execute("scene",script,2,"7cb5fc5f-6220-4dd4-8db9-2a956d00d767"),"Direction event must complete immediately");
        const auto& graphics=GraphicsManager::instance();
        require(graphics.direction_actor=="7cb5fc5f-6220-4dd4-8db9-2a956d00d767"&&graphics.direction_value==direction,"Direction event must resolve Self and write the requested direction property");
        require(trace==std::vector<int>({1}),"Direction event must continue to the next command");
    }
    for(bool enabled : {true, false}) {
        reset();
        const TriggerEnabledEventData args{"8d650072-7876-463d-a70d-d2560a9795ad",enabled};
        const ScriptCommandData script[] = { command("EVENT_TRIGGER_SET_ENABLED", &args, 1), command("EVENT_VARIABLE", &mark1) };
        require(scheduler.execute("scene", script, 2), "Trigger state event must complete immediately");
        require(GraphicsManager::instance().trigger_enabled == enabled, "Trigger state event must write the requested enabled flag");
        require(trace == std::vector<int>({1}), "Trigger state event must continue to the next event");
    }
    {
        reset();
        const TriggerEnabledEventData args{"de82ab93-5e4d-4883-824c-93034a537cca",true};
        const ScriptCommandData script[] = { command("EVENT_TRIGGER_SET_ENABLED", &args, 1), command("EVENT_VARIABLE", &mark1) };
        scheduler.execute("scene", script, 2);
        require(trace == std::vector<int>({1}), "A missing trigger must preserve the scheduler's failure continuation behavior");
        require(!scheduler_logs.empty(), "A missing trigger must report a visible failure");
    }
    for(bool facing : {false, true}) {
        reset();
        auto& graphics = GraphicsManager::instance();
        graphics.facing_result = facing;
        const ActorFacingEventData args{"__SELF__", "__PLAYER__", true, false, 64, 32};
        const ScriptCommandData script[] = {
            command("EVENT_IF_ACTOR_FACING", &args, 1, 2),
            command("EVENT_VARIABLE", &mark1, 3),
            command("EVENT_VARIABLE", &mark2, 3),
            command("EVENT_VARIABLE", &mark3)
        };
        require(scheduler.execute("scene", script, 4, "f5c0e569-3dab-4447-9f40-db5a5c39ca4a"), "Facing condition should complete synchronously");
        require(trace == std::vector<int>({facing ? 1 : 2, 3}), "Facing selects exactly one branch then resumes its continuation");
        require(graphics.facing_source == "f5c0e569-3dab-4447-9f40-db5a5c39ca4a" && graphics.facing_target == "__PLAYER__", "Facing resolves Self to the owning actor");
        require(graphics.facing_look_x && !graphics.facing_look_y && graphics.facing_distance_x == 64 && graphics.facing_distance_y == 32, "Facing forwards axis switches and distances to the runtime");
    }
    reset();
    {
        const ScriptCommandData a[] = {command("EVENT_WAIT", &wait2, 1), command("EVENT_VARIABLE", &mark1)};
        const ScriptCommandData b[] = {command("EVENT_WAIT", &wait2, 1), command("EVENT_VARIABLE", &mark2)};
        require(!scheduler.execute("scene", a, 2), "WAIT must yield on its first frame");
        require(!scheduler.execute("scene", b, 2), "second WAIT must have independent state");
        require(!scheduler.execute("scene", a, 2) && !scheduler.execute("scene", b, 2), "WAIT must not finish early");
        require(trace.empty(), "commands after WAIT must not execute before completion");
        require(scheduler.execute("scene", a, 2) && scheduler.execute("scene", b, 2), "both WAIT scripts must finish");
        require(trace == std::vector<int>({1, 2}), "independent WAIT scripts must reach their own continuations");
        scheduler.execute("scene", a, 2);
        require(trace.size() == 2, "completed OnInit must not repeat");
        scheduler.restart("scene", a);
        require(!scheduler.execute("scene", a, 2), "restart must reset WAIT state");
    }
    reset();
    {
        ScriptConditionData condition{};
        condition.left.boolean_value = true;
        const ScriptCommandData script[] = {
            command("EVENT_IF", &condition, 1, 2), command("EVENT_VARIABLE", &mark1), command("EVENT_VARIABLE", &mark2)
        };
        require(scheduler.execute("scene", script, 3) && trace == std::vector<int>({1}), "IF true branch must select nextIndex");
        scheduler.restart("scene", script); trace.clear(); condition.left.boolean_value = false;
        require(scheduler.execute("scene", script, 3) && trace == std::vector<int>({2}), "IF false branch must select falseIndex");
    }
    reset();
    {
        const ScriptCommandData child[] = {command("EVENT_WAIT", &wait2, 1), command("EVENT_VARIABLE", &mark1)};
        const CallScriptEventData child_id{"child"};
        const ScriptCommandData middle[] = {command("EVENT_CALL_SCRIPT", &child_id)};
        const CallScriptEventData middle_id{"middle"};
        const ScriptCommandData parent[] = {command("EVENT_CALL_SCRIPT", &middle_id)};
        SCRIPT_DEFINITIONS[0] = {"child", child, 2};
        SCRIPT_DEFINITIONS[1] = {"middle", middle, 1};
        SCRIPT_DEFINITIONS_COUNT = 2;
        require(!scheduler.execute("scene", parent, 1), "nested call must yield at child WAIT");
        scheduler.execute("scene", parent, 1);
        require(scheduler.execute("scene", parent, 1), "tail calls must unwind all completed parents");
        require(trace == std::vector<int>({1}) && scheduler_logs.empty(), "tail return must not report an invalid index or rerun child");
    }
    reset();
    {
        const ForEventData loop{"index", 1, 3, 1};
        const ScriptCommandData script[] = {
            command("EVENT_FOR", &loop, 1, 3, 0), command("EVENT_VARIABLE", &read_loop, 2), command("EVENT_CONTINUE", nullptr, 0, -1, 0)
        };
        require(scheduler.execute("scene", script, 3), "finite FOR must terminate");
        require(trace == std::vector<int>({1, 2, 3}), "FOR body must observe start through end, not incremented values");
    }
    reset();
    {
        const ForEventData loop{"index", 3, 1, -1};
        const ScriptCommandData script[] = {
            command("EVENT_FOR", &loop, 1, 3, 0), command("EVENT_VARIABLE", &read_loop, 2), command("EVENT_BREAK", nullptr, 3, -1, 0)
        };
        require(scheduler.execute("scene", script, 3) && trace == std::vector<int>({3}), "BREAK must exit descending FOR after its initial value");
        scheduler.restart("scene", script); trace.clear();
        require(scheduler.execute("scene", script, 3) && trace == std::vector<int>({3}), "restart must reinitialize loop state");
    }
    reset();
    {
        std::vector<ScriptCommandData> script;
        for(int i = 0; i < 20; ++i) script.push_back(command("EVENT_VARIABLE", &mark1, i + 1));
        require(!scheduler.execute("scene", script.data(), 20) && trace.size() == 16, "instant commands must respect instruction budget");
        require(scheduler.execute("scene", script.data(), 20) && trace.size() == 20, "budget exhaustion must resume from the next instruction");
    }
    reset();
    {
        const char* buttons[] = {"A"};
        const ButtonWaitEventData binding{buttons, 1, true};
        const CallScriptEventData child_id{"child"};
        const ScriptCommandData child[] = {
            command("EVENT_VARIABLE", &mark1, 1), command("EVENT_VARIABLE", &mark2, 2),
            command("EVENT_VARIABLE", &mark3, 3), command("EVENT_VARIABLE", &mark4)
        };
        const ScriptCommandData parent[] = {
            command("EVENT_WAIT_FOR_BUTTON", &binding, 2, 1), command("EVENT_CALL_SCRIPT", &child_id, 2),
            command("EVENT_VARIABLE", &mark4)
        };
        SCRIPT_DEFINITIONS[0] = {"child", child, 4}; SCRIPT_DEFINITIONS_COUNT = 1;
        scheduler.execute("scene", parent, 3);
        require(trace == std::vector<int>({4}), "attach must skip its branch in the parent");
        InputManager::instance().pressed_buttons.insert("A");
        scheduler.update_button_bindings("scene");
        require(trace == std::vector<int>({4, 1, 2, 3, 4}), "button branch stop index must not truncate a called script");
        scheduler.cancel_scene("unrelated");
        require(InputManager::instance().overrides.count("A") == 1, "cancel unrelated scene must preserve live button overrides");
        scheduler.cancel_scene("scene");
        require(InputManager::instance().overrides.empty(), "cancel owning scene must release its overrides");
    }
    reset();
    {
        const ScriptCommandData script[] = {command("EVENT_CHANGE_SCENE", nullptr, 1), command("EVENT_VARIABLE", &mark1)};
        cancel_during_handler = "scene";
        scheduler.execute("scene", script, 2);
        require(trace.empty(), "cancellation inside handler must not execute old scene continuation");
    }
    reset();
    {
        const char* keys[] = {"START"};
        const ButtonWaitEventData binding{keys, 1, true};
        const WaitEventData wait{0, 2, "frames"};
        const ScriptCommandData parent[] = {
            command("EVENT_WAIT_FOR_BUTTON", &binding, 3, 1), command("EVENT_WAIT", &wait, 2),
            command("EVENT_VARIABLE", &mark1, 3), command("EVENT_VARIABLE", &mark4, 4),
        };
        scheduler.execute("scene", parent, 4);
        InputManager::instance().pressed_buttons.insert("START");
        scheduler.update_button_bindings("scene", false);
        require(trace == std::vector<int>({4}), "transition updates must not start idle bindings");
        scheduler.update_button_bindings("scene");
        require(!InputManager::instance().pressed("START"), "override must suppress default input only");
        InputManager::instance().pressed_buttons.clear();
        for(int frame = 0; frame < 4; ++frame) scheduler.update_button_bindings("scene", false);
        require(trace == std::vector<int>({4, 1}), "running button WAIT must resume without launching new bindings");
    }
    reset();
    {
        const ForEventData outer{"index", 1, 2, 1}, inner{"child_index", 3, 4, 1};
        const ScriptCommandData child[] = {
            command("EVENT_FOR", &inner, 1, 3, 0), command("EVENT_VARIABLE", &read_child_loop, 2),
            command("EVENT_CONTINUE", nullptr, 0, -1, 0)
        };
        const CallScriptEventData child_id{"child"};
        const ScriptCommandData parent[] = {
            command("EVENT_FOR", &outer, 1, 4, 0), command("EVENT_VARIABLE", &read_loop, 2),
            command("EVENT_CALL_SCRIPT", &child_id, 3), command("EVENT_CONTINUE", nullptr, 0, -1, 0)
        };
        SCRIPT_DEFINITIONS[0] = {"child", child, 3}; SCRIPT_DEFINITIONS_COUNT = 1;
        bool completed = false;
        for(int frame = 0; frame < 10 && !completed; ++frame) completed = scheduler.execute("scene", parent, 4);
        require(completed && trace == std::vector<int>({1, 3, 4, 2, 3, 4}), "called scripts must isolate loop slots and restore caller state");
    }
    reset();
    {
        ScriptTriggerManager manager;
        const ScriptCommandData program[] = {command("EVENT_WAIT", &wait2, 1), command("EVENT_VARIABLE", &mark1)};
        const ScriptTrigger trigger{0, 0, 8, 8, TriggerActivation::enter, true, true, 100, program, 2, nullptr, 0};
        Scenes scene{}; scene.id = "scene"; scene.triggers = &trigger; scene.triggers_count = 1;
        manager.update(scene, 1, 1, false, false, false);
        manager.update(scene, 20, 1, false, false, false);
        manager.update(scene, 20, 1, false, false, false);
        require(trace == std::vector<int>({1}), "real trigger plus real WAIT must finish outside its region");
    }
    reset();
    {
        const UiTargetEventData ui{"ui"}, missing{"missing"};
        const ScriptCommandData script[] = {
            command("EVENT_UI_HIDE", &ui, 1), command("EVENT_UI_SHOW", &ui, 2),
            command("EVENT_UI_DESTROY", &ui, 3), command("EVENT_VARIABLE", &mark1)
        };
        require(scheduler.execute("scene", script, 4), "UI lifecycle commands must complete immediately");
        require(trace == std::vector<int>({10, 11, 12, 1}), "UI lifecycle must preserve the next script event");
        reset();
        const ScriptCommandData failed[] = {command("EVENT_UI_DESTROY", &missing, 1), command("EVENT_VARIABLE", &mark2)};
        require(scheduler.execute("scene", failed, 2) && trace == std::vector<int>({2}), "missing UI must fail visibly and not hang script execution");
    }
    reset();
    {
        const char* aButtons[] = {"A"};const char* bButtons[] = {"B"};
        const ButtonWaitEventData attachA{aButtons,1,true},attachB{bButtons,1,true};
        const ButtonActionEventData runB{"B",true};
        const ScriptCommandData script[] = {
            command("EVENT_WAIT_FOR_BUTTON",&attachB,3,1),command("EVENT_WAIT",&wait2,2),command("EVENT_VARIABLE",&mark2,3),
            command("EVENT_WAIT_FOR_BUTTON",&attachA,6,4),command("EVENT_RUN_BUTTON_ACTION",&runB,5),command("EVENT_VARIABLE",&mark1,6),
            command("EVENT_VARIABLE",&mark3)
        };
        require(scheduler.execute("scene",script,7),"Attach setup must finish");
        trace.clear();input.pressed_buttons.insert("A");scheduler.update_button_bindings("scene");input.pressed_buttons.clear();
        require(trace==std::vector<int>({1}),"Custom action is scheduled cooperatively after the caller");
        for(int frame=0;frame<4;++frame)scheduler.update_button_bindings("scene");
        require(trace==std::vector<int>({1,2}),"Custom action must execute the source button script including WAIT");
        require(input.queued_action.empty(),"Custom action must not also trigger default input");
    }
    reset();
    {
        const char* buttons[]={"A"};const ButtonWaitEventData attach{buttons,1,true};const ButtonActionEventData runB{"B",false};
        const ScriptCommandData script[]={command("EVENT_WAIT_FOR_BUTTON",&attach,2,1),command("EVENT_RUN_BUTTON_ACTION",&runB,2),command("EVENT_VARIABLE",&mark3)};
        scheduler.execute("scene",script,3);input.pressed_buttons.insert("A");scheduler.update_button_bindings("scene");input.pressed_buttons.clear();
        require(input.queued_action=="B" && input.queued_trigger=="A","Default button actions must retain the physical triggering button for held movement");
        scheduler.cancel_scene("scene");
        input.queued_action.clear();scheduler.update_button_bindings("scene");
        require(input.queued_action.empty(),"Scene cancellation removes action assignments");
    }
    reset();
    {
        const char* aButtons[]={"A"};const char* bButtons[]={"B"};
        const ButtonWaitEventData attachA{aButtons,1,true},attachB{bButtons,1,true};
        const ButtonActionEventData runA{"A",true},runB{"B",true};
        const ScriptCommandData script[]={
            command("EVENT_WAIT_FOR_BUTTON",&attachA,3,1),command("EVENT_RUN_BUTTON_ACTION",&runB,2),command("EVENT_VARIABLE",&mark1,3),
            command("EVENT_WAIT_FOR_BUTTON",&attachB,6,4),command("EVENT_RUN_BUTTON_ACTION",&runA,5),command("EVENT_VARIABLE",&mark2,6),
            command("EVENT_VARIABLE",&mark3)};
        scheduler.execute("scene",script,7);trace.clear();input.pressed_buttons.insert("A");scheduler.update_button_bindings("scene");input.pressed_buttons.clear();
        for(int frame=0;frame<8;++frame)scheduler.update_button_bindings("scene");
        require(trace==std::vector<int>({1,2}),"A custom A-to-B-to-A cycle must fail visibly without infinite retriggering");
    }
    reset();
    {
        const char* buttons[] = {"LEFT"};
        const ButtonWaitEventData attach{buttons, 1, true};
        const ScriptCommandData first[] = {
            command("EVENT_WAIT_FOR_BUTTON", &attach, 2, 1), command("EVENT_VARIABLE", &mark1, 2)
        };
        const ScriptCommandData second[] = {
            command("EVENT_WAIT_FOR_BUTTON", &attach, 2, 1), command("EVENT_VARIABLE", &mark2, 2)
        };
        scheduler.execute("scene", first, 2);
        input.held_buttons.insert("LEFT");
        scheduler.update_button_bindings("scene");
        for(int frame = 0; frame < 120; ++frame) scheduler.update_button_bindings("scene");
        require(trace == std::vector<int>({1}), "A held button must not restart its completed branch every frame");
        scheduler.execute("scene", second, 2);
        scheduler.update_button_bindings("scene");
        require(trace == std::vector<int>({1, 2}), "The replacement must start on a key already being held");
        for(int iteration = 0; iteration < 24; ++iteration) {
            const auto* assignment = iteration % 2 == 0 ? first : second;
            scheduler.restart("scene", assignment);
            scheduler.execute("scene", assignment, 2);
            scheduler.update_button_bindings("scene");
        }
        require(trace.size() == 26, "Repeated held reassignments must not consume binding capacity");
        require(input.cleared_actions == 26, "Each replacement must release its previous generated input");
        const int cleared = input.cleared_actions;
        scheduler.restart("scene", second);
        scheduler.execute("scene", second, 2);
        scheduler.update_button_bindings("scene");
        require(input.cleared_actions == cleared && trace.size() == 26,
                "An unchanged On Update assignment must retain its held latch and generated action");
    }
    reset();
    {
        const char* directions[] = {"LEFT", "RIGHT"};
        const char* left[] = {"LEFT"};
        const ButtonWaitEventData both{directions, 2, true}, one{left, 1, true};
        const ScriptCommandData original[] = {
            command("EVENT_WAIT_FOR_BUTTON", &both, 2, 1), command("EVENT_VARIABLE", &mark1, 2)
        };
        const ScriptCommandData replacement[] = {
            command("EVENT_WAIT_FOR_BUTTON", &one, 2, 1), command("EVENT_VARIABLE", &mark2, 2)
        };
        input.held_buttons.insert("LEFT");
        scheduler.execute("scene", original, 2);
        scheduler.update_button_bindings("scene");
        scheduler.execute("scene", replacement, 2);
        scheduler.update_button_bindings("scene");
        scheduler.restart("scene", original);
        scheduler.execute("scene", original, 2);
        scheduler.update_button_bindings("scene");
        require(trace == std::vector<int>({1, 2, 1}),
                "Restoring a partially replaced assignment must reclaim the button exclusively");
        input.held_buttons.clear();
        scheduler.update_button_bindings("scene");
        input.held_buttons.insert("LEFT");
        scheduler.update_button_bindings("scene");
        require(trace == std::vector<int>({1, 2, 1, 1}), "The replaced branch must not remain active beside the restored assignment");
    }
    reset();
    {
        const char* buttons[] = {"A"};
        const ButtonWaitEventData binding{buttons, 1, false};
        const WaitEventData wait{0, 2, "frames"};
        const ScriptCommandData script[] = {
            command("EVENT_WAIT_FOR_BUTTON", &binding, -1, 1),
            command("EVENT_VARIABLE", &mark1, 2),
            command("EVENT_WAIT", &wait)
        };
        scheduler.execute("scene", script, 3);
        input.pressed_buttons.insert("A");
        input.held_buttons.insert("A");
        scheduler.update_button_bindings("scene");
        input.pressed_buttons.clear();
        input.held_buttons.clear();
        scheduler.update_button_bindings("scene");

        // A can confirm the menu on the frame the attached branch finishes.
        input.pressed_buttons.insert("A");
        input.held_buttons.insert("A");
        scheduler.update_button_bindings("scene");
        input.pressed_buttons.clear();
        scheduler.update_button_bindings("scene");
        require(trace == std::vector<int>({1}), "input held when an attached branch completes must not restart it");

        input.held_buttons.clear();
        scheduler.update_button_bindings("scene");
        input.pressed_buttons.insert("A");
        input.held_buttons.insert("A");
        scheduler.update_button_bindings("scene");
        require(trace == std::vector<int>({1, 1}), "a fresh press must restart the completed attached branch");
    }
    reset();
    {
        const char* buttons[] = {"A"};
        const ButtonWaitEventData attach{buttons, 1, true};
        const ScriptCommandData script[] = {
            command("EVENT_WAIT_FOR_BUTTON", &attach, 4, 1),
            command("EVENT_WAIT_FOR_BUTTON", &attach, 3, 2),
            command("EVENT_VARIABLE", &mark2, 3), command("EVENT_VARIABLE", &mark1, 4)
        };
        scheduler.execute("scene", script, 4);
        input.held_buttons.insert("A");
        scheduler.update_button_bindings("scene");
        scheduler.update_button_bindings("scene");
        require(trace == std::vector<int>({2}), "A running button branch can replace itself without losing its scene or resuming cancelled events");
    }
    VariableManager::instance().initialize(nullptr, 0);
    if(failures) return 1;
    std::cout << "Native scheduler behavior passed (production scheduler, WAIT, variables and triggers).\n";
}
