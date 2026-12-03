#ifndef GBA_STUDIO_UI_ANIMATION_H
#define GBA_STUDIO_UI_ANIMATION_H

namespace ui_animation {
    constexpr int cycle = 1920; // 120 frames at speed 1 (16 units/frame).
    constexpr int wave_y(int phase, int glyph) {
        constexpr int offsets[] = {0, 1, 2, 2, 3, 3, 4, 4, 4, 4, 4, 3, 3, 2, 2, 1,
                                   0, -1, -2, -2, -3, -3, -4, -4, -4, -4, -4, -3, -3, -2, -2, -1};
        return offsets[((phase * 32 / cycle) + glyph * 4) % 32];
    }
    constexpr int opacity(int phase) {
        return phase <= cycle / 2 ? 16 - phase * 32 / cycle : (phase - cycle / 2) * 32 / cycle;
    }
}

#endif
