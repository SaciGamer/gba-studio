#ifndef EVENT_FADE_H
#define EVENT_FADE_H

#include "gba_studio_features.h"
#include "bn_blending.h"
#include "bn_blending_fade_alpha.h"
#include "resource_types.h"
#include <cstdint>

/**
 * Event Fade Manager for {{PROJECT_NAME}}
 * Scripts enum, struct and reference function
 */
enum class FadeType : std::uint8_t { IN, OUT };

struct Fade {
    int speed;          // de 1 a 6
    bool active;
    FadeType type;
    std::uint16_t elapsed_frames = 0;
    bn::fixed start_alpha;
};

EventStatus run_fade_status(const FadeEventData& data, FadeType fadeType, Fade& state);
#if GBA_STUDIO_FEATURE_TRANSITION_MASK
void install_transition_sprite_mask_commit();
void cancel_transition_mask(const Fade* owner = nullptr);
bool transition_mask_active();
#endif
bool run_fade(const FadeEventData& data, FadeType fadeType, Fade& state);
bool run_fade(const int fadeSpeed, FadeType fadeType, Fade& state);
bool run_fade(const void* args, FadeType fadeType, Fade& state);
// Compatibilidade para callers legados; novos scripts devem fornecer estado.
bool run_fade(const int fadeSpeed, FadeType fadeType, bool active);
bool run_fade(const void* args, FadeType fadeType);

#endif // EVENT_FADE_H
