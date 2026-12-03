#ifndef EXECUTION_PAUSE_H
#define EXECUTION_PAUSE_H

struct ExecutionPauseEventData {
    bool actors;
    bool triggers;
    bool world;
};

namespace ExecutionPause {
    inline ExecutionPauseEventData paused{};

    inline void pause(const ExecutionPauseEventData& selected) {
        paused.actors |= selected.actors;
        paused.triggers |= selected.triggers;
        paused.world |= selected.world;
    }

    inline void resume() {
        paused = {};
    }
}

#endif
