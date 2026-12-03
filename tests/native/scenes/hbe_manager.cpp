#include "hbe_manager.h"
#include "script_event_handlers.h"

HbeManager& HbeManager::instance() { static HbeManager manager; return manager; }
bool HbeManager::enable(const char*, int, int, int, int, int) { return false; }
bool HbeManager::enable_position_wave(const HbeEffectEventData&) { return false; }
void HbeManager::update_position_wave() {}
void HbeManager::disable_position_wave() {}
bool HbeManager::spotlight(int, int, int, int, int, bool, int, const char*, int, int) { return false; }
void HbeManager::update_spotlight() {}
void HbeManager::update_spotlight_dialogue() {}
void HbeManager::suspend_spotlight_for_fade() {}
void HbeManager::set_spotlight_window_visible(bool, bool) {}
void HbeManager::commit_spotlight_tiles() {}
void HbeManager::resume_spotlight_after_fade() {}
void HbeManager::set_scene_fade_white(bool) {}
void HbeManager::disable_spotlight() {}
void HbeManager::disable_legacy_spotlight() {}
bool HbeManager::enable(const char*, int, const bn::optional<bn::bg_palette_ptr>&) { return false; }
void HbeManager::disable() {}
bool HbeEventHandler::execute(const HbeEffectEventData&) { return false; }
bool UiEventHandler::animate_image(const void*) { return false; }
