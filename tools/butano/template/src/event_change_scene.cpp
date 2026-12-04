#include "event_change_scene.h"

#include "bn_log.h"
#include "bn_core.h"
#include "event_fade.h"
#include "graphics_manager.h"
#include "script_command_manager.h"

ChangeScene changeScene;

#if GBA_STUDIO_FEATURE_TRANSITION_MASK
static Fade scene_mask_fade;
static const TransitionMaskData* scene_mask;
#endif

bool run_change_scene(const void* args)
{
    if(!args) return true;
    return run_change_scene(*static_cast<const SceneChangeEventData*>(args));
}

bool run_change_scene(const SceneChangeEventData& data)
{
    if(changeScene.active)
    {
        const bool faded =
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
            scene_mask ? run_fade(FadeEventData{changeScene.fadeSpeed, scene_mask}, FadeType::OUT, scene_mask_fade) :
#endif
            run_fade(changeScene.fadeSpeed, FadeType::OUT, true);
        if(faded)
        {
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
            scene_mask = nullptr;
#endif
            if(const Scenes* currentScene = GraphicsManager::instance().getScene())
            {
                ScriptCommand::instance().cancel_scene(currentScene->id);
            }
            const Scenes* nextScene = GraphicsManager::instance().load_next_scene_by_id(changeScene.next_scene_id);
            if(nextScene)
            {
                GraphicsManager::instance().spawn_player(*nextScene, changeScene.x, changeScene.y,
                                                          changeScene.direction.data(), true);
                BN_LOG("runChangeScene sceneName: ", nextScene->name);
            }
            else
            {
                BN_LOG("runChangeScene: scene not found");
            }
            changeScene.active = false;
            return true;
        }
    }
    else
    {
        changeScene.next_scene_id = data.scene_id ? data.scene_id : "";
        changeScene.x = data.x;
        changeScene.y = data.y;
        changeScene.direction = data.direction ? data.direction : "right";
        changeScene.fadeSpeed = data.fade_speed < 0 ? 1 : data.fade_speed;
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
        scene_mask = changeScene.fadeSpeed > 0 ? data.mask : nullptr;
        if(scene_mask)
        {
            cancel_transition_mask();
            scene_mask_fade = {};
        }
#endif
        changeScene.countFixed = bn::fixed(0);
        changeScene.active = true;
    }
    return false;
}
