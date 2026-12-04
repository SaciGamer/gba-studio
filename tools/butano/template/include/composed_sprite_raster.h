#ifndef COMPOSED_SPRITE_RASTER_H
#define COMPOSED_SPRITE_RASTER_H

#include <stdint.h>

namespace composed_sprite_raster
{
    struct Axis
    {
        int source_origin;
        int source_size;
        int scale_percent;

        [[nodiscard]] int edge(int source_edge) const
        {
            const int numerator = (source_edge - source_origin) * scale_percent * 2 - 100;
            return numerator / 200 + (numerator % 200 > 0);
        }

        [[nodiscard]] int sample(int screen_offset, bool flipped) const
        {
            // Sample the center of the output pixel in canvas coordinates,
            // with floor division on both sides of the actor's origin.
            const int numerator = screen_offset * 100 + 50;
            const int quotient = numerator / scale_percent;
            const int source = source_origin + quotient - (numerator % scale_percent < 0);
            if(source < 0 || source >= source_size) return -1;
            return flipped ? source_size - 1 - source : source;
        }
    };

    struct BlockRange
    {
        int first;
        int end;
    };

    // Return visible block indexes relative to the canvas's first output
    // pixel. Moving the camera within the same block keeps its pixels valid.
    [[nodiscard]] constexpr BlockRange visible_blocks(int first_pixel, int end_pixel, int viewport_size, int block_size)
    {
        if(first_pixel >= viewport_size || end_pixel <= 0 || first_pixel >= end_pixel) return {0, 0};
        const int first = first_pixel < 0 ? -first_pixel / block_size : 0;
        const int clipped_end = end_pixel < viewport_size ? end_pixel : viewport_size;
        return {first, (clipped_end - first_pixel + block_size - 1) / block_size};
    }

    // Butano stores frame graphics as consecutive OBJ parts, then 8x8 tiles
    // within each part. Sample this storage as one continuous indexed canvas.
    template<int BitsPerPixel>
    class Canvas
    {
    public:
        struct Column
        {
            int word = -1;
            int shift = 0;
        };

        Canvas(const uint32_t* graphics, int part_width, int part_height, int columns) :
            _graphics(graphics), _part_width(part_width), _part_height(part_height), _columns(columns),
            _words_per_part(part_width * part_height / pixels_per_word)
        {
        }

        [[nodiscard]] Column column(int x) const
        {
            if(x < 0) return {};
            const int local_x = x % _part_width;
            const int word = (x / _part_width) * _words_per_part +
                    (local_x / 8) * words_per_tile + (local_x % 8) / pixels_per_word;
            return {word, (local_x % pixels_per_word) * BitsPerPixel};
        }

        [[nodiscard]] int row(int y) const
        {
            if(y < 0) return -1;
            const int local_y = y % _part_height;
            return (y / _part_height) * _columns * _words_per_part +
                    (local_y / 8) * (_part_width / 8) * words_per_tile + (local_y % 8) * words_per_row;
        }

        void render_tile(const Column* source_x, const int* source_y, uint32_t* output) const
        {
            for(int y = 0; y < 8; ++y) {
                const int row_word = source_y[y];
                for(int x = 0; x < 8; x += pixels_per_word) {
                    uint32_t word = 0;
                    if(row_word >= 0) {
                        for(int i = 0; i < pixels_per_word; ++i) {
                            const auto& column = source_x[x + i];
                            if(column.word >= 0) {
                                const unsigned pixel = (_graphics[row_word + column.word] >> column.shift) & pixel_mask;
                                word |= pixel << (i * BitsPerPixel);
                            }
                        }
                    }
                    *output++ = word;
                }
            }
        }

        template<int Size>
        void render_block(const Axis& x_axis, const Axis& y_axis, int offset_x, int offset_y,
                          bool flip_x, bool flip_y, uint32_t* output) const
        {
            static_assert(Size == 16 || Size == 32 || Size == 64);
            Column source_x[Size];
            int source_y[Size];
            // Build the address maps once per block. Divisions happen per
            // row and column, never in the inner pixel loop.
            for(int i = 0; i < Size; ++i) {
                source_x[i] = column(x_axis.sample(offset_x + i, flip_x));
                source_y[i] = row(y_axis.sample(offset_y + i, flip_y));
            }
            for(int tile_y = 0; tile_y < Size; tile_y += 8) {
                for(int tile_x = 0; tile_x < Size; tile_x += 8) {
                    render_tile(source_x + tile_x, source_y + tile_y, output);
                    output += words_per_tile;
                }
            }
        }

    private:
        static constexpr int pixels_per_word = 32 / BitsPerPixel;
        static constexpr int words_per_row = 8 / pixels_per_word;
        static constexpr int words_per_tile = 8 * words_per_row;
        static constexpr unsigned pixel_mask = (1u << BitsPerPixel) - 1;
        const uint32_t* _graphics;
        int _part_width;
        int _part_height;
        int _columns;
        int _words_per_part;
    };
}

#endif
