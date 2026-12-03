#ifndef GBA_STUDIO_ACTOR_COPY_H
#define GBA_STUDIO_ACTOR_COPY_H

namespace actor_copy {
inline int inverted_direction(int direction, int axes = 2) {
    if((axes & 2) && (direction == 0 || direction == 2)) return 2 - direction;
    if((axes & 1) && (direction == 1 || direction == 3)) return 4 - direction;
    return direction;
}

// Compare semantic clip keys, replacing only complete up/down direction tokens.
// No temporary strings or heap allocations in an On Update copy.
inline bool inverted_key_matches(const char* candidate, const char* source, int axes = 2)
{
    if(!candidate || !source) return false;
    bool token_start = true;
    while(*source) {
        const char* replacement = nullptr;
        int consumed = 0;
        if((axes & 2) && token_start && source[0] == 'u' && source[1] == 'p' && (source[2] == '-' || !source[2])) {
            replacement = "down"; consumed = 2;
        } else if((axes & 2) && token_start && source[0] == 'd' && source[1] == 'o' && source[2] == 'w' && source[3] == 'n' && (source[4] == '-' || !source[4])) {
            replacement = "up"; consumed = 4;
        }
        if((axes & 1) && token_start && source[0] == 'l' && source[1] == 'e' && source[2] == 'f' && source[3] == 't' && (source[4] == '-' || !source[4])) {
            replacement = "right"; consumed = 4;
        } else if((axes & 1) && token_start && source[0] == 'r' && source[1] == 'i' && source[2] == 'g' && source[3] == 'h' && source[4] == 't' && (source[5] == '-' || !source[5])) {
            replacement = "left"; consumed = 5;
        }
        if(replacement) {
            while(*replacement) if(*candidate++ != *replacement++) return false;
            source += consumed; token_start = false;
        } else {
            if(*candidate++ != *source) return false;
            token_start = *source++ == '-';
        }
    }
    return !*candidate;
}
}
#endif
