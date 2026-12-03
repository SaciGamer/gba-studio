#ifndef GBA_STUDIO_BACKGROUND_TILE_STREAM_STATE_H
#define GBA_STUDIO_BACKGROUND_TILE_STREAM_STATE_H
#include "background_tile_stream.h"
#include "bn_regular_bg_ptr.h"
#include "bn_regular_bg_map_ptr.h"
#include "bn_regular_bg_tiles_ptr.h"
#include "bn_assert.h"
#include "bn_memory.h"
#include "bn_regular_bg_item.h"
#include "bn_bg_palette_ptr.h"
#include "bn_bpp_mode.h"
#include "bn_size.h"

/** Heap-owned EWRAM state. ROM source data and fixed VRAM allocations survive camera movement. */
class BackgroundTileStreamState {
    void* storage = nullptr;
    uint32_t* keys = nullptr;
    uint16_t* values = nullptr;
    uint16_t* resident = nullptr;
    uint16_t* references = nullptr;
    bn::regular_bg_map_cell* map_cells = nullptr;
    int hash_capacity = 1;
    int animation_targets[32] = {};
    int animation_sources[32] = {};
    bool animation_dirty[32] = {};
    int animation_count = 0;
    int origin_x = 0, origin_y = 0;
    int ring_x = 0, ring_y = 0;
    int last_camera_x = 0, last_camera_y = 0;
    bool initialized = false;
    bool position_initialized = false;
    static int floor_tile(int pixel) { return pixel >= 0 ? pixel / 8 : (pixel - 7) / 8; }
    static int wrap(int value, int size) { value %= size; return value < 0 ? value + size : value; }
    int bucket(int tile) const {
        int at = int((unsigned(tile) * 2654435761u) >> 21) & (hash_capacity - 1);
        while(keys[at] && keys[at] != unsigned(tile + 1)) at = (at + 1) & (hash_capacity - 1);
        return at;
    }
    int source(int tile) const {
        for(int index = 0; index < animation_count; ++index)
            if(animation_targets[index] == tile) return animation_sources[index];
        return tile;
    }
public:
    const BackgroundTileStream* descriptor;
    explicit BackgroundTileStreamState(const BackgroundTileStream& item) : descriptor(&item) {
        BN_ASSERT(item.capacity > 0 && item.capacity <= 1024, "Invalid tile stream capacity");
        while(hash_capacity < item.capacity * 2) hash_capacity *= 2;
        // One bounded EWRAM allocation, sized by the build-time cache capacity.
        storage = bn::memory::ewram_calloc(1, hash_capacity * 6 + item.capacity * 4 + 2051);
        BN_ASSERT(storage, "Not enough EWRAM for background tile streaming");
        keys = static_cast<uint32_t*>(storage);
        values = reinterpret_cast<uint16_t*>(keys + hash_capacity);
        resident = values + hash_capacity;
        references = resident + item.capacity;
        const uintptr_t map_address = reinterpret_cast<uintptr_t>(references + item.capacity);
        map_cells = reinterpret_cast<bn::regular_bg_map_cell*>((map_address + 3) & ~uintptr_t(3));
    }
    ~BackgroundTileStreamState() { bn::memory::ewram_free(storage); }
    BackgroundTileStreamState(const BackgroundTileStreamState&) = delete;
    BackgroundTileStreamState& operator=(const BackgroundTileStreamState&) = delete;
    bn::regular_bg_ptr create(const bn::regular_bg_item& item) {
        const auto bpp = descriptor->bpp == 8 ? bn::bpp_mode::BPP_8 : bn::bpp_mode::BPP_4;
        auto tiles = bn::regular_bg_tiles_ptr::allocate(descriptor->capacity * (descriptor->bpp == 8 ? 2 : 1), bpp);
        auto palette = item.palette_item().create_palette();
        auto map = bn::regular_bg_map_ptr::create(bn::regular_bg_map_item(map_cells[0], bn::size(32, 32)), tiles, palette);
        return bn::regular_bg_ptr::create(map);
    }
    void animate(int target, int frame) {
        BN_ASSERT(target >= 0 && target < descriptor->tiles_count && frame >= 0 && frame < descriptor->tiles_count, "Invalid streamed animation tile");
        for(int index = 0; index < animation_count; ++index) if(animation_targets[index] == target) {
            if(animation_sources[index] != frame) { animation_sources[index] = frame; animation_dirty[index] = true; }
            return;
        }
        BN_ASSERT(animation_count < 32, "Too many streamed animations");
        animation_targets[animation_count] = target; animation_sources[animation_count] = frame; animation_dirty[animation_count++] = true;
    }
    void update(bn::regular_bg_ptr& background, int camera_x, int camera_y) {
        const int next_x = floor_tile(camera_x), next_y = floor_tile(camera_y);
        const bool moved = !initialized || next_x != origin_x || next_y != origin_y;
        bool animation_dirty_pending = false;
        for(int index = 0; index < animation_count; ++index)
            animation_dirty_pending = animation_dirty_pending || animation_dirty[index];
        if(!moved && !animation_dirty_pending && position_initialized &&
           camera_x == last_camera_x && camera_y == last_camera_y) return;
        auto tiles = background.tiles();
        const int stride = descriptor->bpp == 8 ? 2 : 1;
        auto map = background.map();
        if(moved) {
            const int delta_x = initialized ? next_x - origin_x : 0;
            const int delta_y = initialized ? next_y - origin_y : 0;
            const bool full_map_update = !initialized || delta_x > 8 || delta_x < -8 || delta_y > 8 || delta_y < -8;
            const int previous_ring_x = ring_x, previous_ring_y = ring_y;
            const int start_x = wrap(next_x, descriptor->width), start_y = wrap(next_y, descriptor->height);
            for(int at = 0; at < hash_capacity; ++at) keys[at] = 0;
            if(full_map_update) {
                ring_x = ring_y = 0;
                for(int slot = 0; slot < descriptor->capacity; ++slot) references[slot] = 0;
            } else {
                ring_x = wrap(ring_x + delta_x, 32);
                ring_y = wrap(ring_y + delta_y, 32);
                // Decrement only cells leaving the old window. The circular map
                // keeps overlap in place, so cache liveness comes from these
                // per-slot references instead of rescanning all visible cells.
                const int old_left = delta_x > 0 ? 0 : delta_x < 0 ? 32 + delta_x : 0;
                const int old_right = delta_x > 0 ? delta_x : delta_x < 0 ? 32 : 0;
                const int old_top = delta_y > 0 ? 0 : delta_y < 0 ? 24 + delta_y : 0;
                const int old_bottom = delta_y > 0 ? delta_y : delta_y < 0 ? 24 : 0;
                for(int y = old_top; y < old_bottom; ++y) for(int x = 0; x < 32; ++x) {
                    const int slot = int(map_cells[((previous_ring_y + y) & 31) * 32 + ((previous_ring_x + x) & 31)]) & 1023;
                    if(slot < descriptor->capacity && references[slot]) --references[slot];
                }
                const int overlap_top = delta_y > 0 ? delta_y : 0;
                const int overlap_bottom = delta_y < 0 ? 24 + delta_y : 24;
                for(int y = overlap_top; y < overlap_bottom; ++y) {
                    for(int x = old_left; x < old_right; ++x) {
                        const int slot = int(map_cells[((previous_ring_y + y) & 31) * 32 + ((previous_ring_x + x) & 31)]) & 1023;
                        if(slot < descriptor->capacity && references[slot]) --references[slot];
                    }
                }
                // Rebuild lookup only from cache slots still referenced by the
                // new window, then add virtual tiles from the entering strips.
                for(int slot = 0; slot < descriptor->capacity; ++slot) if(references[slot]) {
                    const int tile = resident[slot];
                    const int at = bucket(tile);
                    keys[at] = tile + 1;
                    values[at] = slot;
                }
            }
            const auto for_entering_cells = [&](auto&& callback) {
                if(full_map_update) {
                    for(int y = 0; y < 24; ++y) for(int x = 0; x < 32; ++x) callback(x, y);
                    return;
                }
                const int left = delta_x < 0 ? -delta_x : 0;
                const int right = delta_x > 0 ? 32 - delta_x : 32;
                const int top = delta_y < 0 ? -delta_y : 0;
                const int bottom = delta_y > 0 ? 24 - delta_y : 24;
                for(int y = top; y < bottom; ++y) {
                    if(delta_x > 0) for(int x = right; x < 32; ++x) callback(x, y);
                    else if(delta_x < 0) for(int x = 0; x < left; ++x) callback(x, y);
                }
                if(delta_y > 0) for(int y = bottom; y < 24; ++y)
                    for(int x = 0; x < 32; ++x) callback(x, y);
                else if(delta_y < 0) for(int y = 0; y < top; ++y)
                    for(int x = 0; x < 32; ++x) callback(x, y);
            };
            // New virtual tiles are read only from the entering strips. A large
            // jump follows Butano's full-commit fallback and visits the window.
            for_entering_cells([&](int x, int y) {
                const int source_x = wrap(start_x + x, descriptor->width);
                const int source_y = wrap(start_y + y, descriptor->height);
                const int tile = descriptor->cells[source_y * descriptor->width + source_x] & 65535;
                const int at = bucket(tile);
                if(!keys[at]) { keys[at] = tile + 1; values[at] = 65535; }
            });
            int free_slot = 0;
            for(int at = 0; at < hash_capacity; ++at) if(keys[at] && values[at] == 65535) {
                while(free_slot < descriptor->capacity && references[free_slot]) ++free_slot;
                BN_ASSERT(free_slot < descriptor->capacity, "Tile stream exceeds build-time capacity");
                const int tile = keys[at] - 1;
                resident[free_slot] = tile; references[free_slot] = 65535; values[at] = free_slot;
                tiles.overwrite_tile(free_slot, descriptor->tiles[source(tile) * stride]);
            }
            uint32_t dirty_columns = 0, dirty_rows = 0;
            if(full_map_update) for(int at = 0; at < 1024; ++at) map_cells[at] = 0;
            for_entering_cells([&](int x, int y) {
                const int source_x = wrap(start_x + x, descriptor->width);
                const int source_y = wrap(start_y + y, descriptor->height);
                const uint32_t cell = descriptor->cells[source_y * descriptor->width + source_x];
                const int slot = values[bucket(cell & 65535)];
                BN_ASSERT(slot != 65535, "Missing tile stream cache slot");
                const int map_x = (ring_x + x) & 31;
                const int map_y = (ring_y + y) & 31;
                map_cells[map_y * 32 + map_x] = uint16_t(slot | (cell >> 16));
                if(references[slot] == 65535) references[slot] = 0;
                ++references[slot];
                if(full_map_update || (delta_x > 0 && x >= 32 - delta_x) || (delta_x < 0 && x < -delta_x))
                    dirty_columns |= uint32_t(1) << map_x;
                else
                    dirty_rows |= uint32_t(1) << map_y;
            });
            if(full_map_update) map.reload_cells_ref();
            else if(dirty_columns || dirty_rows) map.reload_cells_ref_partial(dirty_columns, dirty_rows);
            origin_x = next_x; origin_y = next_y; initialized = true;
        }
        // Only resident animation destinations are transferred; offscreen frames remain in ROM.
        for(int index = 0; index < animation_count; ++index) {
            const int at = bucket(animation_targets[index]);
            if((moved || animation_dirty[index]) && keys[at] && values[at] != 65535)
                tiles.overwrite_tile(values[at], descriptor->tiles[animation_sources[index] * stride]);
            animation_dirty[index] = false;
        }
        if(!position_initialized || camera_x != last_camera_x || camera_y != last_camera_y) {
            background.set_position(origin_x * 8 + 128 - 120 - camera_x - ring_x * 8,
                origin_y * 8 + 128 - 80 - camera_y - ring_y * 8);
            last_camera_x = camera_x;
            last_camera_y = camera_y;
            position_initialized = true;
        }
    }
};
#endif
