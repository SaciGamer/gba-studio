#include "runtime_monitor.h"
#if defined(__arm__) && !defined(GBA_STUDIO_NATIVE_SCENE_LIFECYCLE)
#include "graphics_manager.h"
#include "bn_memory.h"
#include "bn_core.h"
#include "bn_log.h"
#include "bn_sprites.h"
#include "bn_sprite_tiles.h"
#include "bn_bg_tiles.h"
#include "bn_bg_maps.h"
#include <cstdint>

extern unsigned BN_IWRAM_TOP;
#ifndef GBA_STUDIO_RUNTIME_MONITOR_DEFAULT
#define GBA_STUDIO_RUNTIME_MONITOR_DEFAULT 0
#endif
namespace
{
    int used_background_blocks()
    {
        // Tiles and maps occupy the same pool of 2 KiB VRAM blocks.
        // Shared tile allocations are already counted once by Butano.
        return bn::bg_tiles::used_blocks_count() + bn::bg_maps::used_blocks_count();
    }

    // EmulatorJS writes only this advertised halfword through the core's
    // CodeBreaker interface. No fixed RAM address or game input is reserved.
    __attribute__((section(".sbss"))) volatile uint16_t enabled;
    struct MonitorState
    {
        int frame = 0;
        int publish_tick = 0;
        int stack = 0;
        int stack_peak = 0;
        int iwram_free = 0;
        int iwram_min = 0;
        int heap_min = 0;
        bool initialized = false;
        int sprites_peak = 0;
        int sprite_tiles_peak = 0;
        int bg_blocks_peak = 0;
        int cpu_usage_sum_tenths = 0;
        int cpu_usage_peak_tenths = 0;
    };
    __attribute__((section(".sbss"))) MonitorState state;
}

void RuntimeMonitor::initialize()
{
    enabled = GBA_STUDIO_RUNTIME_MONITOR_DEFAULT;
    BN_LOG("[GBAS_MONITOR_CONTROL:1]", reinterpret_cast<uintptr_t>(&enabled), ";");
}

void RuntimeMonitor::sample()
{
    if(!enabled) return;
    if(!state.initialized)
    {
        state.iwram_min = 32768;
        state.heap_min = 262144;
        state.initialized = true;
    }
    state.stack = bn::memory::used_stack_iwram();
    state.stack_peak = bn::max(state.stack_peak, state.stack);
    const int stack_top = int(reinterpret_cast<uintptr_t>(&BN_IWRAM_TOP) - 0x03000000);
    const int remaining = stack_top - bn::memory::used_static_iwram() - state.stack;
    state.iwram_free = remaining;
    state.iwram_min = bn::min(state.iwram_min, remaining);
    state.heap_min = bn::min(state.heap_min, bn::memory::available_alloc_ewram());
    state.sprites_peak = bn::max(state.sprites_peak, bn::sprites::used_items_count());
    state.sprite_tiles_peak = bn::max(state.sprite_tiles_peak, bn::sprite_tiles::used_tiles_count());
    state.bg_blocks_peak = bn::max(state.bg_blocks_peak, used_background_blocks());
}

void RuntimeMonitor::update()
{
    if(!enabled) {
        if(state.initialized) state = MonitorState();
        return;
    }
    sample();
    const int cpu_usage_tenths = bn::max(0, bn::core::current_cpu_usage().data() * 1000 / bn::fixed::scale());
    state.cpu_usage_sum_tenths += cpu_usage_tenths;
    state.cpu_usage_peak_tenths = bn::max(state.cpu_usage_peak_tenths, cpu_usage_tenths);
    ++state.frame;
    if(++state.publish_tick < 60) return;
    state.publish_tick = 0;
    // Versioned numeric payload stays well below Butano's 256-byte log limit.
    // No ROM pointers or scene strings are sent to the host.
    const Scenes* scene = GraphicsManager::instance().getScene();
    const bool direct_bitmap = scene && scene->scene_type &&
        (bn::string<64>(scene->scene_type) == "Logo" || bn::string<64>(scene->scene_type) == "Point Click");
    const int cpu_usage_average_tenths = state.cpu_usage_sum_tenths / 60;
    state.cpu_usage_sum_tenths = 0;
    BN_LOG("[GBAS_MONITOR:1]", state.frame, ",", bn::memory::used_static_iwram(), ",",
        state.stack, ",", state.stack_peak, ",", state.iwram_min, ",",
        bn::memory::used_static_ewram(), ",", bn::memory::used_alloc_ewram(), ",",
        bn::memory::available_alloc_ewram(), ",", state.heap_min, ",",
        bn::sprites::used_items_count(), ",", bn::sprites::available_items_count(), ",",
        bn::sprite_tiles::used_tiles_count(), ",", bn::sprite_tiles::available_tiles_count(), ",",
        used_background_blocks(), ",", bn::bg_tiles::available_blocks_count(), ",", state.sprites_peak, ",", state.sprite_tiles_peak, ",", state.bg_blocks_peak, ",", direct_bitmap ? 1 : 0, ",", state.iwram_free, ",", cpu_usage_average_tenths, ",", state.cpu_usage_peak_tenths, ";");
    state.cpu_usage_peak_tenths = 0;
}
#endif
