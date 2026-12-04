#pragma once
#include "resource_types.h"
class DialogueManager {
public:
    int renders = 0;
    static DialogueManager& instance() { static DialogueManager value; return value; }
    bool is_visible() const { return false; }
    bool is_choice_visible() const { return false; }
    void move_choice(int, int) {}
    void cycle_choice(int = 1) {}
    void acknowledge_choice() {}
    void cancel_choice() {}
    void acknowledge() {}
    void dismiss_choice(const void*) {}
    bool animate_portrait(const UiImageAnimationEventData&) { return false; }
    void render() { ++renders; }
};
