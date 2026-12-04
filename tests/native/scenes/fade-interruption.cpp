#include <iostream>
#include "game.h"
#include "graphics_manager.h"
#include "event_change_scene.h"
#include "event_fade.h"
#include "bn_blending.h"
#include "hooks.h"

int main() {
    auto& graphics = GraphicsManager::instance();
    ScriptCommand::instance().resetIndex();
    changeScene = ChangeScene{};
    const FadeEventData fade_in{2};
    const VariableSetValueData mark{"", VariableType::number, 7, false, nullptr, nullptr};
    const ScriptCommandData init[] = {
        {"EVENT_FADE_IN", &fade_in, 1, -1, -1},
        {"EVENT_VARIABLE", &mark, -1, -1, -1},
    };
    const SceneChangeEventData transition{"next", 0, 0, "right", 1};
    const ScriptCommandData change[] = {{"EVENT_CHANGE_SCENE", &transition, -1, -1, -1}};
    ScriptTrigger trigger{0, 0, 8, 8, TriggerActivation::enter, false, false, 0, change, 1, nullptr, 0};
    Scenes source{}, destination{};
    source.id = "source"; source.name = "Source";
    source.onInitScripts = init; source.onInitCount = 2;
    source.triggers = &trigger; source.triggers_count = 1;
    destination.id = "next"; destination.name = "Next";
    destination.onInitScripts = init; destination.onInitCount = 2;
    graphics.setScene(&source);
    graphics.destination = &destination;
    bn::blending::set_fade_alpha(1);
    Game game;
    for(int frame = 0; frame < 25; ++frame) game.update();
    if(!(bn::blending::fade_alpha() > 0 && bn::blending::fade_alpha() < 1)) return 1;
    trigger.enabled = true;
    game.update();
    if(!changeScene.active) return 2;
    bn::fixed previous = bn::blending::fade_alpha();
    for(int frame = 0; frame < 150 && graphics.loads == 0; ++frame) {
        game.update();
        if(bn::blending::fade_alpha() < previous) {
            std::cerr << "Fade In fought the scene transition Fade Out\n";
            return 3;
        }
        previous = bn::blending::fade_alpha();
    }
    if(graphics.loads != 1 || graphics.spawns != 1 || changeScene.active || !trace.empty()) return 4;
    if(bn::blending::fade_alpha() != 1) return 5;
    for(int frame = 0; frame < 160; ++frame) game.update();
    if(bn::blending::fade_alpha() != 0 || trace != std::vector<int>{7}) return 6;
    std::cout << "Scene change interrupts Fade In: monotonic Fade Out, one load, old scripts cancelled and destination Fade In completed.\n";
}
