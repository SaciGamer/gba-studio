/** Pack visually identical frames in first-use order after GBA color conversion. */
export function compactSpriteStrip(
    pixels: Uint8Array | Uint8ClampedArray, frameWidth: number, frameHeight: number,
    frameCount: number, orientation: 'horizontal' | 'vertical', parts = 1,
): { pixels: Uint8Array; width: number; height: number; indices: number[] } {
    const horizontal = orientation === 'horizontal';
    const rowBytes = frameWidth * 4;
    const stride = rowBytes * (horizontal ? frameCount : 1);
    const partBytes = rowBytes * frameHeight;
    const frames: Uint8Array[] = [];
    const byHash = new Map<number, number[]>();
    const indices: number[] = [];

    for (let start = 0; start < frameCount; start += parts) {
        const frame = new Uint8Array(partBytes * parts);
        let hash = 2166136261;
        for (let part = 0; part < parts; part++) {
            const index = start + part;
            const offset = horizontal ? index * rowBytes : index * partBytes;
            for (let y = 0; y < frameHeight; y++) {
                const from = offset + y * stride;
                const to = part * partBytes + y * rowBytes;
                for (let x = 0; x < rowBytes; x += 4) {
                    const opaque = pixels[from + x + 3] !== 0;
                    for (let channel = 0; channel < 4; channel++) {
                        const value = !opaque ? 0 : channel === 3 ? 255
                            : Math.round(Math.round(pixels[from + x + channel] * 31 / 255) * 255 / 31);
                        frame[to + x + channel] = value;
                        hash = Math.imul(hash ^ value, 16777619);
                    }
                }
            }
        }
        const candidates = byHash.get(hash);
        let match = candidates?.find(id => frames[id].every((value, index) => value === frame[index]));
        if (match === undefined) {
            match = frames.length;
            frames.push(frame);
            if (candidates) candidates.push(match);
            else byHash.set(hash, [match]);
        }
        indices.push(match * parts);
    }

    const count = frames.length * parts;
    const width = frameWidth * (horizontal ? count : 1);
    const height = frameHeight * (horizontal ? 1 : count);
    const packed = new Uint8Array(width * height * 4);
    for (const [index, frame] of frames.entries()) {
        for (let part = 0; part < parts; part++) {
            const slot = index * parts + part;
            const offset = horizontal ? slot * rowBytes : slot * partBytes;
            for (let y = 0; y < frameHeight; y++) {
                const from = part * partBytes + y * rowBytes;
                packed.set(frame.subarray(from, from + rowBytes), offset + y * width * 4);
            }
        }
    }
    return { pixels: packed, width, height, indices };
}
