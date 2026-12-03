#include "graphics_registry.h"
#include "graphics_items.h"
#include "gba_studio_features.h"
#include "bn_log.h"

bn::optional<bn::regular_bg_item> get_bg_item_from_name(const bn::string<64>& name)
{
    BN_LOG("..: get_bg_item_from_name, name: ", name.data(), " :..");

    {{BACKGROUND_CONDITIONALS_FROM_NAME}}
    /* Example if
    if(name == bn::string<64>("castle_novo"))
        return bn::regular_bg_items::castle_novo;
    */
    return bn::nullopt;
}

#if GBA_STUDIO_FEATURE_BACKGROUND_TRANSFORM
bn::optional<bn::affine_bg_item> get_affine_bg_item_from_name(const bn::string<64>& name)
{
    (void) name;
    {{AFFINE_BACKGROUND_CONDITIONALS_FROM_NAME}}
    return bn::nullopt;
}
#endif

bn::optional<bn::direct_bitmap_item> get_bitmap_bg_item_from_name(const bn::string<64>& name)
{
    BN_LOG("..: get_bitmap_bg_item_from_name, name: ", name.data(), " :..");

    {{BITMAP_BACKGROUND_CONDITIONALS_FROM_NAME}}
    /* Exemplo:
    if(name == bn::string<64>("logo_bg"))
        return bn::direct_bitmap_items::logo_bg;
    */

    return bn::nullopt;
}

bn::optional<bn::sprite_item> get_sprite_item_from_name(const bn::string<64>& name)
{
    (void) name;
    (void) name;
    (void) name;
    {{SPRITE_CONDITIONALS_FROM_NAME}}
    return bn::nullopt;
}

