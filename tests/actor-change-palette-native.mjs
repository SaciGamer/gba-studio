import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const source = fs.readFileSync('tools/butano/template/src/graphics_manager.cpp', 'utf8');
const start = source.indexOf('bool GraphicsManager::change_actor_palette(');
const method = source.slice(start, source.indexOf('bool GraphicsManager::change_actor_sprite(', start));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-actor-palette-native-'));
try {
  const cpp = path.join(temp, 'test.cpp');
  const binary = path.join(temp, 'test.exe');
  fs.writeFileSync(cpp, `
#include <cassert>
#include <optional>
#include <string>
namespace bn {
template<int> using string = std::string;
using color = int;
enum class bpp_mode { BPP_4, BPP_8 };
template<class T> struct span { const T* data; int count; span(const T* p, int n): data(p), count(n) {} };
struct sprite_palette_item {
    span<const color> colors; bpp_mode mode;
    sprite_palette_item(span<const color> c, bpp_mode m): colors(c), mode(m) {}
};
struct sprite_palette_ptr {
    int id = 0;
    bpp_mode mode = bpp_mode::BPP_4;
    bpp_mode bpp() const { return mode; }
    static inline bool exhausted = false;
    static std::optional<sprite_palette_ptr> create_new_optional(const sprite_palette_item& item) {
        assert(item.colors.count == 16);
        if(exhausted) return {};
        return sprite_palette_ptr{item.colors.data[1], item.mode};
    }
};
}
namespace actor_motion { bool same_text(const char* a, const char* b) { return std::string(a) == b; } }
struct Definition { const bn::color* colors; int colors_count; };
const Definition* get_background_palette_by_id(const std::string& id) {
    static const bn::color colors[16] = {0, 9};
    static const Definition definition{colors, 16};
    return id == "preset-gba" ? &definition : nullptr;
}
struct Sprite {
    bn::sprite_palette_ptr current;
    const bn::sprite_palette_ptr& palette() const { return current; }
    void set_palette(bn::sprite_palette_ptr value) { current = value; }
};
struct GraphicsManager {
    int player_slot = 0, actor_count = 1, sprite_count = 3;
    int actor_slots[1] = {1};
    std::string actor_ids[1] = {"actor"};
    std::optional<Sprite> sprites[3] = {Sprite{}, Sprite{}, Sprite{}};
    int sprite_group_parts(int root) const { return root == 0 ? 1 : 2; }
    bool change_actor_palette(const char*, const char*);
};
${method}
int main() {
    GraphicsManager gm;
    assert(!gm.change_actor_palette("actor", "missing"));
    assert(!gm.change_actor_palette("missing", "preset-gba"));
    gm.sprites[2]->current.mode = bn::bpp_mode::BPP_8;
    assert(!gm.change_actor_palette("actor", "preset-gba"));
    assert(gm.sprites[1]->current.id == 0);
    gm.sprites[2]->current.mode = bn::bpp_mode::BPP_4;
    bn::sprite_palette_ptr::exhausted = true;
    assert(!gm.change_actor_palette("actor", "preset-gba"));
    assert(gm.sprites[1]->current.id == 0 && gm.sprites[2]->current.id == 0);
    bn::sprite_palette_ptr::exhausted = false;
    assert(gm.change_actor_palette("actor", "preset-gba"));
    assert(gm.sprites[0]->current.id == 0);
    assert(gm.sprites[1]->current.id == 9 && gm.sprites[2]->current.id == 9);
    assert(gm.change_actor_palette("__PLAYER__", "preset-gba"));
    assert(gm.sprites[0]->current.id == 9);
}
`);
  const compile = spawnSync(process.env.CXX || 'g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', cpp, '-o', binary], { encoding: 'utf8', windowsHide: true });
  assert.equal(compile.status, 0, compile.stdout + compile.stderr);
  assert.equal(spawnSync(binary, { windowsHide: true }).status, 0);
  console.log('Actor palette applies to all parts and leaves other actors untouched. Invalid targets, 8 bpp and allocation failure passed.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
