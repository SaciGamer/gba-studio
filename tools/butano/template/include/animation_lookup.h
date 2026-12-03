#ifndef GBA_STUDIO_ANIMATION_LOOKUP_H
#define GBA_STUDIO_ANIMATION_LOOKUP_H

namespace actor_animation {
// Keys describe immutable ROM definitions, never a sprite's mutable frame.
struct LookupKey {
    const void* resource = nullptr;
    const void* animations = nullptr;
    const void* source = nullptr;
    const void* state = nullptr;
    int count = 0, graphics = 0, parts = 0, variant = 0;
    bool operator==(const LookupKey& other) const {
        return resource == other.resource && animations == other.animations && source == other.source && state == other.state &&
            count == other.count && graphics == other.graphics && parts == other.parts && variant == other.variant;
    }
};
template<int Capacity> class LookupCache {
public:
    struct Entry { LookupKey key; const void* result = nullptr; bool flip = false, valid = false; char request[32] = {}, type[32] = {}; };
    const Entry* find(const LookupKey& key, const char* request = "", const char* type = "") const {
        for(const auto& entry : entries)
            if(entry.valid && entry.key == key && same(entry.request, request) && same(entry.type, type)) return &entry;
        return nullptr;
    }
    void remember(const LookupKey& key, const void* result, bool flip = false, const char* request = "", const char* type = "") {
        auto& entry = entries[next];
        entry.valid = false;
        if(!copy(entry.request, request) || !copy(entry.type, type)) return;
        entry.key = key; entry.result = result; entry.flip = flip; entry.valid = true;
        next = (next + 1) % Capacity;
    }
private:
    Entry entries[Capacity];
    int next = 0;
    static bool same(const char* left, const char* right) {
        if(!right) right = "";
        while(*left && *left == *right) { ++left; ++right; }
        return *left == *right;
    }
    static bool copy(char (&output)[32], const char* input) {
        if(!input) input = "";
        for(int index = 0; index < 32; ++index) {
            output[index] = input[index];
            if(!input[index]) return true;
        }
        return false;
    }
};
}
#endif
