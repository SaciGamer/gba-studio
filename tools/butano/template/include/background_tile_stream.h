#ifndef GBA_STUDIO_BACKGROUND_TILE_STREAM_H
#define GBA_STUDIO_BACKGROUND_TILE_STREAM_H
#include "bn_tile.h"
#include <cstdint>
struct BackgroundTileStream {
    const bn::tile* tiles;
    const uint32_t* cells;
    int tiles_count;
    int width;
    int height;
    int capacity;
    int bpp;
};
#endif
