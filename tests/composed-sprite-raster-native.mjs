import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-composed-raster-'));
try {
  const source = path.join(directory, 'main.cpp');
  const executable = path.join(directory, process.platform === 'win32' ? 'test.exe' : 'test');
  fs.writeFileSync(source, `
#include <array>
#include <cassert>
#include <cmath>
#include "composed_sprite_raster.h"

template<int Bpp>
void check_continuous_canvas()
{
    constexpr int width = 144, height = 80, origin_x = 72, origin_y = 68;
    constexpr int pixels_per_word = 32 / Bpp;
    constexpr unsigned mask = (1u << Bpp) - 1;
    std::array<uint32_t, width * height / pixels_per_word> graphics{};
    const auto color = [](int x, int y) -> unsigned {
        // Sloped, indexed strokes cross both the 8x8 and 16x16 boundaries.
        return (x + 3 * y) % 17 < 4 ? 0 : 1u + (x / 3 + y / 5) % (mask - 1);
    };
    int position = 0;
    for(int part_y = 0; part_y < 5; ++part_y)
        for(int part_x = 0; part_x < 9; ++part_x)
            for(int tile_y = 0; tile_y < 2; ++tile_y)
                for(int tile_x = 0; tile_x < 2; ++tile_x)
                    for(int y = 0; y < 8; ++y)
                        for(int x = 0; x < 8; ++x, ++position)
                            graphics[position / pixels_per_word] |=
                                color(part_x * 16 + tile_x * 8 + x, part_y * 16 + tile_y * 8 + y)
                                << (position % pixels_per_word * Bpp);

    const composed_sprite_raster::Canvas<Bpp> canvas(graphics.data(), 16, 16, 9);
    uint32_t block[32 * 32 / pixels_per_word];
    const composed_sprite_raster::Axis x_axis{origin_x,width,120}, y_axis{origin_y,height,120};
    canvas.template render_block<32>(x_axis, y_axis, -21, -35, true, false, block);
    for(int y = 0; y < 32; ++y)
        for(int x = 0; x < 32; ++x) {
            const int pixel = ((y / 8) * 4 + x / 8) * 64 + (y % 8) * 8 + x % 8;
            const unsigned actual = (block[pixel / pixels_per_word] >> (pixel % pixels_per_word * Bpp)) & mask;
            const int sx = origin_x + int(std::floor((x - 21 + 0.5) * 100 / 120));
            const int sy = origin_y + int(std::floor((y - 35 + 0.5) * 100 / 120));
            assert(actual == color(width - 1 - sx, sy));
        }
    for(int scale = 80; scale <= 120; ++scale)
        for(bool flipped : {false, true})
            for(int y = -88; y < 24; y += 8)
                for(int x = -96; x < 96; x += 8) {
                    const composed_sprite_raster::Axis axes[] = {{origin_x,width,scale}, {origin_y,height,scale}};
                    for(const auto& axis : axes) {
                        assert(axis.sample(axis.edge(0) - 1, false) == -1);
                        assert(axis.sample(axis.edge(0), false) >= 0);
                        assert(axis.sample(axis.edge(axis.source_size) - 1, false) >= 0);
                        assert(axis.sample(axis.edge(axis.source_size), false) == -1);
                    }
                    typename composed_sprite_raster::Canvas<Bpp>::Column source_x[8];
                    int source_y[8];
                    for(int i = 0; i < 8; ++i) {
                        source_x[i] = canvas.column(axes[0].sample(x + i, flipped));
                        source_y[i] = canvas.row(axes[1].sample(y + i, flipped));
                    }
                    uint32_t output[64 / pixels_per_word];
                    canvas.render_tile(source_x, source_y, output);
                    for(int i = 0; i < 64; ++i) {
                        const int sx = origin_x + int(std::floor((x + i % 8 + 0.5) * 100 / scale));
                        const int sy = origin_y + int(std::floor((y + i / 8 + 0.5) * 100 / scale));
                        const unsigned expected = sx >= 0 && sx < width && sy >= 0 && sy < height
                            ? color(flipped ? width - 1 - sx : sx, flipped ? height - 1 - sy : sy) : 0;
                        const unsigned actual = (output[i / pixels_per_word] >> (i % pixels_per_word * Bpp)) & mask;
                        assert(actual == expected);
                    }
                }
}

int main()
{
    using composed_sprite_raster::visible_blocks;
    static_assert(visible_blocks(-65, 121, 160, 32).first == 2);
    static_assert(visible_blocks(-65, 121, 160, 32).end == 6);
    static_assert(visible_blocks(-64, 64, 160, 32).first == 2);
    static_assert(visible_blocks(239, 412, 240, 32).end == 1);
    static_assert(visible_blocks(-67, 272, 240, 32).end == 10);
    static_assert(visible_blocks(240, 400, 240, 32).end == 0);
    static_assert(visible_blocks(-240, 0, 240, 32).end == 0);
    check_continuous_canvas<4>();
    check_continuous_canvas<8>();
}
`);
  const build = spawnSync(process.env.CXX || 'g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror',
    '-I', 'tools/butano/template/include', source, '-o', executable], { encoding: 'utf8', windowsHide: true });
  assert.equal(build.status, 0, build.error?.message ?? build.stdout + build.stderr);
  const run = spawnSync(executable, [], { encoding: 'utf8', windowsHide: true });
  assert.equal(run.status, 0, run.error?.message ?? run.stdout + run.stderr);
  console.log('Composed sprite raster matches the complete 144x80 canvas across part boundaries at every scale from 80% to 120%.');
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}
