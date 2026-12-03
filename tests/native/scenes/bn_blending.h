#pragma once
#include <algorithm>
#include "bn_fixed.h"
namespace bn { inline fixed blending_fade_alpha(int value) { return value; } }
namespace bn::blending {
inline bn::fixed alpha = 0;
inline bn::fixed fade_alpha() { return alpha; }
inline void set_fade_alpha(bn::fixed value) { alpha = value; }
inline void set_transparency_alpha(bn::fixed) {}
inline void set_white_fade_color() {}
inline void set_black_fade_color() {}
}
