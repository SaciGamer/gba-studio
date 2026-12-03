#ifndef GBA_STUDIO_SPRITE_ANIMATION_TIMING_H
#define GBA_STUDIO_SPRITE_ANIMATION_TIMING_H

#include "resource_types.h"
#include "runtime_name.h"

namespace sprite_animation {
    // Editor speed levels 1–8 represent 0.47, 0.94, 1.88, 3.75,
    // 7.5, 15, 30 and 60 FPS. Larger script values are in FPS.
    constexpr int updates_per_frame(int speed) {
        return speed <= 0 ? 0 : speed <= 8 ? 1 << (8 - speed) : speed >= 60 ? 1 : 60 / speed;
    }

    struct ImagePlayback {
        const Sprites* sprite = nullptr;
        const SpriteAnimationDefinition* clip = nullptr;
        const SpriteAnimationDefinition* requested_clip = nullptr;
        const char* direction = nullptr;
        int index = 0;
        int ticks = 0;
        int speed = 0;
        bool playing = false;
        bool loop = true;
        bool reverse = false;
        bool mirrored = false;

        static const char* idle_direction(const SpriteAnimationDefinition& animation) {
            const char* key = animation.key();
            if(!key) return nullptr;
            for(char ch : "idle-") {
                if(!ch) break;
                if(*key != ch) return nullptr;
                ++key;
            }
            return key;
        }

        void face(const char* facing) {
            direction = facing;
            clip = requested_clip;
            mirrored = false;
            if(!sprite || !clip || !facing || !idle_direction(*clip)) return;
            const bool diagonal = runtime_name_equal(facing, "up-left") || runtime_name_equal(facing, "up-right")
                || runtime_name_equal(facing, "down-left") || runtime_name_equal(facing, "down-right");
            const bool left = runtime_name_equal(facing, "left") || runtime_name_equal(facing, "up-left")
                || runtime_name_equal(facing, "down-left");
            const char* vertical = diagonal ? (facing[0] == 'u' ? "up" : "down") : nullptr;
            const char* opposite = left ? (!diagonal ? "right" : facing[0] == 'u' ? "up-right" : "down-right") : nullptr;
            int best = 0;
            for(int i = 0; i < sprite->animations_count; ++i) {
                const auto& variant = sprite->animations[i];
                const char* suffix = idle_direction(variant);
                if(variant.frames_count <= 0 || !suffix || !runtime_name_equal(variant.state_id, requested_clip->state_id)) continue;
                const bool can_mirror = left && variant.flip_right_to_create_left_frames;
                const int rank = runtime_name_equal(suffix, facing) ? 5
                    : can_mirror && runtime_name_equal(suffix, opposite) ? 4
                    : vertical && runtime_name_equal(suffix, vertical) ? 3
                    : left && runtime_name_equal(suffix, "left") ? 2
                    : runtime_name_equal(suffix, "right") ? 1 : 0;
                if(rank <= best) continue;
                best = rank;
                clip = &variant;
                mirrored = can_mirror && (rank == 4 || rank == 1);
            }
            if(index >= clip->frames_count) index = clip->frames_count - 1;
        }

        void reset(const Sprites* resource, const char* facing = nullptr) {
            *this = ImagePlayback();
            sprite = resource;
            if(!sprite) return;
            speed = sprite->animation_speed;
            for(int i = 0; i < sprite->animations_count; ++i) {
                const auto& animation = sprite->animations[i];
                if(animation.frames_count > 0 && runtime_name_equal(animation.animation_type, "idle")) {
                    requested_clip = &animation;
                    playing = true;
                    break;
                }
            }
            face(facing);
        }

        void reset_cursor(const Sprites* resource) {
            reset(resource);
            if(!sprite) return;
            const SpriteAnimationDefinition* cursor_clip = nullptr;
            for(int i = 0; i < sprite->animations_count; ++i) {
                const auto& animation = sprite->animations[i];
                if(animation.frames_count <= 0) continue;
                if(runtime_name_equal(animation.key(), "hover")) {
                    cursor_clip = &animation;
                    break;
                }
                if(!cursor_clip && runtime_name_equal(animation.key(), "static")) cursor_clip = &animation;
            }
            if(cursor_clip) {
                requested_clip = clip = cursor_clip;
                playing = true;
            }
        }

        int frame() const { return clip ? clip->frames[index] : sprite ? sprite->idle_frame : 0; }

        void advance() {
            const int interval = updates_per_frame(speed);
            if(!playing || !clip || clip->frames_count <= 1 || !interval || ++ticks < interval) return;
            ticks = 0;
            const int next = index + (reverse ? -1 : 1);
            if(next >= 0 && next < clip->frames_count) index = next;
            else if(loop) index = reverse ? clip->frames_count - 1 : 0;
            else playing = false;
        }

        bool command(const UiImageAnimationEventData& data) {
            if(!sprite || !data.action) return false;
            if(runtime_name_equal(data.action, "stop")) { playing = false; return true; }
            if(runtime_name_equal(data.action, "speed")) { speed = data.speed; ticks = 0; return true; }
            const bool fixed = runtime_name_equal(data.action, "frame");
            const bool repeat = runtime_name_equal(data.action, "loop");
            if(!fixed && !repeat && !runtime_name_equal(data.action, "once")) return false;
            for(int i = 0; i < sprite->animations_count; ++i) {
                const auto& animation = sprite->animations[i];
                if(!runtime_name_equal(animation.state_id, data.state_id) || !runtime_name_equal(animation.animation_id, data.animation_id)
                    || animation.frames_count <= 0 || (fixed && (data.frame < 0 || data.frame >= animation.frames_count))) continue;
                requested_clip = &animation;
                face(direction);
                index = fixed ? data.frame : data.reverse ? clip->frames_count - 1 : 0;
                if(index >= clip->frames_count) index = clip->frames_count - 1;
                ticks = 0;
                speed = data.speed;
                reverse = data.reverse;
                loop = repeat;
                playing = !fixed;
                return true;
            }
            return false;
        }
    };
}

#endif
