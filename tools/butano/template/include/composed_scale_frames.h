#ifndef COMPOSED_SCALE_FRAMES_H
#define COMPOSED_SCALE_FRAMES_H

#include "bn_tile.h"

struct ComposedScalePart
{
    int x;
    int y;
    int graphics_index;
};

struct ComposedScaleFrame
{
    int source_frame;
    int percent;
    int percent_y;
    int first_part;
    int parts_count;
};

struct ComposedScaleAsset
{
    const char* sprite_id;
    const bn::tile* graphics;
    const ComposedScalePart* parts;
    const ComposedScaleFrame* frames;
    int frames_count;
    int bits_per_pixel;
};

#endif
