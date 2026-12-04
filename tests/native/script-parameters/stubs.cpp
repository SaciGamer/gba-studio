#include <cstdlib>
#include "script_event_handlers.h"
#include "dialogue_manager.h"

DialogueManager& DialogueManager::instance() { static DialogueManager manager; return manager; }
void DialogueManager::dismiss_choice(const void*) {}
bool DialogueManager::animate_portrait(const UiImageAnimationEventData&) { return false; }
bool HbeEventHandler::execute(const HbeEffectEventData&) { std::abort(); }
bool UiEventHandler::animate_image(const void*) { std::abort(); }
