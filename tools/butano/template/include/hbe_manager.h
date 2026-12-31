#ifndef HBE_MANAGER_H
#define HBE_MANAGER_H

#include "bn_optional.h"
#include "bn_bg_palette_ptr.h"

struct HbeEffectEventData;

class HbeManager
{
public:
    static HbeManager& instance();
    bool enable(const char* preset, int intensity, int color_start = 0x0000ff, int color_end = 0xff0000,
                int start_line = 0, int end_line = 159);
    bool enable_position_wave(const HbeEffectEventData& data);
    void update_position_wave();
    void disable_position_wave();
    bool spotlight(int intensity, int center_x, int center_y, int radius_x, int radius_y,
                   bool legacy = false, int edge_softness = 0, const char* actor_id = nullptr,
                   int dead_zone_width = 0, int dead_zone_height = 0);
    void update_spotlight();
    void clear_spotlight_ui_mask();
    void update_spotlight_dialogue();
    void suspend_spotlight_for_fade();
    void set_spotlight_window_visible(bool visible, bool release_tiles = false);
    void commit_spotlight_tiles();
    void resume_spotlight_after_fade();
    void set_scene_fade_white(bool white);
    void disable_spotlight();
    void disable_legacy_spotlight();
    bool enable(const char* preset, int intensity, const bn::optional<bn::bg_palette_ptr>& palette);
    void disable();

private:
    bool bind_position_wave();
};

#endif
