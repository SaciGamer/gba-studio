import { normalizeCursorAnimation } from '../../../shared/cursorAnimation';
import { spriteHardwareShape } from '../../../shared/sceneSpriteBudget';

export const GBA_OBJ_GRAPHICS_BYTES = 32 * 1024;
import { v5 as uuidv5, validate as isUuid } from 'uuid';
export type SpriteStripOrientation = 'horizontal' | 'vertical';
export interface CanvasPiece {
    paletteSlot?: number;
    sourceX: number;
    sourceY: number;
    width: number;
    height: number;
    x: number;
    y: number;
    flipX?: boolean;
    flipY?: boolean;
}
export interface CanvasFramePlan {
    id: string;
    width: number;
    height: number;
    pieces: CanvasPiece[];
}
export interface CanvasAnimationPlan {
    stateId: string;
    stateName?: string;
    stateType: string;
    id: string;
    key?: string;
    type: string;
    frames: number[];
    flipRightToCreateLeftFrames: boolean;
}
export interface SpriteCanvasPlan {
    frameWidth: number;
    frameHeight: number;
    canvasWidth: number;
    canvasHeight: number;
    partsColumns: number;
    partsRows: number;
    width: number;
    height: number;
    orientation: SpriteStripOrientation;
    frames: CanvasFramePlan[];
    animations: CanvasAnimationPlan[];
    idleFrame: number;
}
const integer = (value: unknown, fallback: number): number => {
    if (value === undefined || value === null) return fallback;
    if (typeof value !== 'number' || !Number.isInteger(value)) throw new Error('Sprite canvas dimensions and frame indices must be integers');
    return value;
};
export function createSpriteCanvasPlan(resource: any, sourceWidth: number, sourceHeight: number): SpriteCanvasPlan {
    const label = String(resource.name ?? resource.id ?? resource.filename ?? 'sprite');
    const sourceFrameWidth = integer(resource.playerFrameWidth, 16), sourceFrameHeight = integer(resource.playerFrameHeight, 16);
    if (sourceFrameWidth <= 0 || sourceFrameHeight <= 0 || !Number.isInteger(sourceWidth) || !Number.isInteger(sourceHeight) || sourceWidth <= 0 || sourceHeight <= 0)
        throw new Error(`Sprite ${label}: invalid source/frame dimensions`);
    const columns = Math.max(1, Math.floor(sourceWidth / sourceFrameWidth)), rows = Math.max(1, Math.floor(sourceHeight / sourceFrameHeight));
    const frames: CanvasFramePlan[] = [], animations: CanvasAnimationPlan[] = [];
    const indexed = (index: number, id: string): CanvasFramePlan => {
        if (!Number.isInteger(index) || index < 0 || index >= columns * rows)
            throw new Error(`Sprite ${label}: source frame ${index} is outside the spritesheet`);
        return { id, width: sourceFrameWidth, height: sourceFrameHeight, pieces: [{ sourceX: (index % columns) * sourceFrameWidth, sourceY: Math.floor(index / columns) * sourceFrameHeight, width: sourceFrameWidth, height: sourceFrameHeight, x: 0, y: 0 }] };
    };
    const states = Array.isArray(resource.playerAnimationStates) && resource.playerAnimationStates.length
        ? resource.playerAnimationStates
        : [{ id: 'default', name: 'Default', type: 'fixed-direction', animations: Array.isArray(resource.playerAnimations) ? resource.playerAnimations : [] }];
    for (const state of states)
        for (const sourceAnimation of state.animations ?? []) {
            const animation = normalizeCursorAnimation(state.type, sourceAnimation);
            if (resource.sourceFolder === 'ui' && state.type === 'cursor' && !animation.frames?.length
                && !animation.canvasFrames?.some((frame: any) => frame.pieces?.length)) continue;
            const indices: number[] = [];
            for (const [position, index] of (animation.frames ?? []).entries()) {
                indices.push(frames.length);
                frames.push(indexed(index, `${state.id}:${animation.id}:indexed:${position}`));
            }
            for (const frame of animation.canvasFrames ?? []) {
                const width = integer(frame.width, sourceFrameWidth), height = integer(frame.height, sourceFrameHeight);
                if (width <= 0 || height <= 0)
                    throw new Error(`Sprite ${label}: invalid canvas frame ${frame.id}`);
                const pieces = (frame.pieces ?? []).map((piece: any) => {
                    if (piece.paletteSlot !== undefined && (!Number.isInteger(piece.paletteSlot) || piece.paletteSlot < 0 || piece.paletteSlot > 15))
                        throw new Error(`Sprite ${label}: canvas piece ${piece.id} has an invalid palette slot`);
                    for (const key of ['sourceX', 'sourceY', 'width', 'height', 'x', 'y'])
                        if (!Number.isInteger(piece[key]))
                            throw new Error(`Sprite ${label}: canvas piece ${piece.id} has invalid ${key}`);
                    if (piece.sourceX < 0 || piece.sourceY < 0 || piece.width <= 0 || piece.height <= 0 || piece.sourceX >= sourceWidth || piece.sourceY >= sourceHeight)
                        throw new Error(`Sprite ${label}: canvas piece ${piece.id} is outside the spritesheet`);
                    return { ...piece };
                });
                indices.push(frames.length);
                frames.push({ id: String(frame.id), width, height, pieces });
            }
            if (indices.length)
                animations.push({ stateId: String(state.id), stateName: String(state.name ?? ''), stateType: String(state.type ?? ''), id: String(animation.id), key: String(animation.key ?? animation.id), type: String(animation.type ?? ''), frames: indices, flipRightToCreateLeftFrames: state.flipRightToCreateLeftFacingFrames !== false });
        }
    // Older resources without animation metadata retain their source cell order.
    if (!frames.length)
        for (let index = 0; index < columns * rows; ++index)
            frames.push(indexed(index, `legacy:${index}`));
    if (!frames.length)
        throw new Error(`Sprite ${label}: no exportable frames`);
    const width = Math.max(...frames.map(frame => frame.width)), height = Math.max(...frames.map(frame => frame.height));
    const shape = spriteHardwareShape(width, height);
    const partsColumns = Math.ceil(width / shape[0]);
    const partsRows = Math.ceil(height / shape[1]);
    // Even at 4 bpp, all parts of one logical frame must fit in OBJ VRAM.
    if (partsColumns * partsRows * shape[0] * shape[1] / 2 > GBA_OBJ_GRAPHICS_BYTES)
        throw new Error(`Sprite ${label}: canvas ${width}x${height} exceeds the 32 KiB GBA OBJ graphics memory budget`);
    // Hardware flip mirrors the padded GBA rectangle. If a logical canvas is
    // narrower, bake its automatic left variant so padding cannot move the actor.
    if (animations.length) {
        const packedFrames: CanvasFramePlan[] = [];
        const packedAnimations: CanvasAnimationPlan[] = [];
        for (const animation of animations) {
            const selectedFrames = animation.frames.map(index => frames[index]);
            const indices = selectedFrames.map(frame => { const index = packedFrames.length; packedFrames.push(frame); return index; });
            packedAnimations.push({ ...animation, frames: indices });
            const key = animation.key ?? animation.id;
            const leftKey = key === 'idle' ? 'idle-left' : ['running', 'moving'].includes(key) ? 'moving-left' : key.replace(/-right$/, '-left');
            const leftId = isUuid(animation.id) ? uuidv5('automatic-left', animation.id) : leftKey;
            const automaticLeft = animation.flipRightToCreateLeftFrames && ['idle-right', 'moving-right', 'idle', 'running', 'moving'].includes(key)
                && selectedFrames.some(frame => frame.width !== shape[0])
                && !animations.some(other => other.stateId === animation.stateId && (other.key ?? other.id) === leftKey);
            if (automaticLeft) {
                const leftFrames = selectedFrames.map(frame => {
                    const index = packedFrames.length;
                    packedFrames.push({ ...frame, id: `${frame.id}:auto-left`, pieces: frame.pieces.map(piece => ({ ...piece, x: frame.width - piece.x - piece.width, flipX: !piece.flipX })) });
                    return index;
                });
                packedAnimations.push({ ...animation, id: leftId, key: leftKey, frames: leftFrames, flipRightToCreateLeftFrames: false });
            }
        }
        frames.splice(0, frames.length, ...packedFrames);
        animations.splice(0, animations.length, ...packedAnimations);
    }
    const logicalFrames = frames.slice();
    const hardwareFrames: CanvasFramePlan[] = [];
    const logicalFrameStarts: number[] = [];
    for (const frame of logicalFrames) {
        logicalFrameStarts.push(hardwareFrames.length);
        for (let partY = 0; partY < partsRows; partY++) for (let partX = 0; partX < partsColumns; partX++) {
            const partLeft = partX * shape[0], partTop = partY * shape[1];
            const pieces: CanvasPiece[] = [];
            for (const piece of frame.pieces) {
                const left = Math.max(piece.x, partLeft), top = Math.max(piece.y, partTop);
                const right = Math.min(piece.x + piece.width, partLeft + shape[0]);
                const bottom = Math.min(piece.y + piece.height, partTop + shape[1]);
                if (right <= left || bottom <= top) continue;
                const sourceOffsetX = left - piece.x, sourceOffsetY = top - piece.y;
                pieces.push({
                    ...piece,
                    sourceX: piece.sourceX + (piece.flipX ? piece.width - sourceOffsetX - (right - left) : sourceOffsetX),
                    sourceY: piece.sourceY + (piece.flipY ? piece.height - sourceOffsetY - (bottom - top) : sourceOffsetY),
                    width: right - left, height: bottom - top,
                    x: left - partLeft, y: top - partTop,
                });
            }
            hardwareFrames.push({ id: `${frame.id}:part:${partX}:${partY}`, width: shape[0], height: shape[1], pieces });
        }
    }
    for (const animation of animations)
        animation.frames = animation.frames.map(index => logicalFrameStarts[index]);
    frames.splice(0, frames.length, ...hardwareFrames);
    const orientation: SpriteStripOrientation = resource.playerAnimationStripOrientation === 'vertical' ? 'vertical' : 'horizontal';
    return { frameWidth: shape[0], frameHeight: shape[1], canvasWidth: width, canvasHeight: height, partsColumns, partsRows, width: shape[0] * (orientation === 'horizontal' ? frames.length : 1), height: shape[1] * (orientation === 'vertical' ? frames.length : 1), orientation, frames, animations, idleFrame: animations[0]?.frames[0] ?? Math.max(0, Math.min(frames.length - 1, integer(resource.playerIdleFrame, 0))) };
}
