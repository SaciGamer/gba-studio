#ifndef GBA_STUDIO_GRAPHICS_REGISTRY_H
#define GBA_STUDIO_GRAPHICS_REGISTRY_H
#include "bn_optional.h"
#include "bn_string.h"
#include "bn_regular_bg_item.h"
#include "bn_affine_bg_item.h"
#include "bn_direct_bitmap_item.h"
#include "bn_sprite_item.h"
bn::optional<bn::regular_bg_item> get_bg_item_from_name(const bn::string<64>& name);
bn::optional<bn::affine_bg_item> get_affine_bg_item_from_name(const bn::string<64>& name);
bn::optional<bn::direct_bitmap_item> get_bitmap_bg_item_from_name(const bn::string<64>& name);
bn::optional<bn::sprite_item> get_sprite_item_from_name(const bn::string<64>& name);
#endif
