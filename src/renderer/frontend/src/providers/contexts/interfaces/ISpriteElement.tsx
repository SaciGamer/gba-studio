import { IResourceSettings } from './IBaseSettings';
import { ISpriteAnimation, ISpriteAnimationState } from './ISettingElement';

export interface ISpriteSettings extends IResourceSettings {
    _resourceType: 'sprite';
    sourceFolder?: 'sprites' | 'emotes' | 'avatars' | 'ui';
    /** Keep newly generated sprites while the asset catalog catches up. */
    _pendingAssetRefresh?: boolean;
    imageWidth: number;
    imageHeight: number;
    playerAnimationStripOrientation?: 'horizontal' | 'vertical';
    playerFrameWidth: number;
    playerFrameHeight: number;
    playerFramesPerDirection: number;
    playerAnimSpeed: number;
    playerIdleFrame: number;
    playerCanvasOriginX: number;
    playerCanvasOriginY: number;
    playerCollisionX: number;
    playerCollisionY: number;
    playerCollisionWidth: number;
    playerCollisionHeight: number;
    playerAnimations: ISpriteAnimation[];
    playerAnimationStates: ISpriteAnimationState[];
}
