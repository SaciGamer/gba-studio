#pragma once
namespace bn::core {
inline void init() {}
inline void reset() {}
inline void update() {}
inline int skip_frames() { return 0; }
inline int last_missed_frames() { return 0; }
}
