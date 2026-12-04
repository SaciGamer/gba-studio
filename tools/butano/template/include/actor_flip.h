#ifndef ACTOR_FLIP_H
#define ACTOR_FLIP_H

// Animation/copy provide the base orientation; event flips are an independent overlay.
struct ActorFlipState {
    bool base_x = false;
    bool base_y = false;
    bool horizontal = false;
    bool vertical = false;
    bool effective_x() const { return base_x != horizontal; }
    bool effective_y() const { return base_y != vertical; }
};

#endif
