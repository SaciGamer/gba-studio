import { IBaseSettings } from "./IBaseSettings";

// Interface centralizada

export interface ISpriteAnimation {
    id: string;
    /** Preset behavior, independent of identity and display name. */
    key?: string;
    name: string;
    frames: number[];
    type?: string;
    canvasFrames?: ISpriteCanvasFrame[];
}

export interface ISpriteFramePiece {
    paletteSlot?: number;
    id: string;
    sourceX: number;
    sourceY: number;
    width: number;
    height: number;
    x: number;
    y: number;
    flipX?: boolean;
    flipY?: boolean;
}

export interface ISpriteCanvasFrame {
    id: string;
    width: number;
    height: number;
    pieces: ISpriteFramePiece[];
}

export interface ISpriteAnimationState {
    id: string;
    name: string;
    type: string;
    flipRightToCreateLeftFacingFrames?: boolean;
    animations: ISpriteAnimation[];
}

export interface IPaletteDefinition {
    id: string;
    name: string;
    colors: string[];
    createdAt?: number;
    custom?: boolean;
}

export interface IMainSettings extends IBaseSettings {
    _resourceType: 'settings';
    startSceneId: string;
    startX: number;
    startY: number;
    startMoveSpeed: number | string;
    startAnimSpeed: number;
    startDirection: 'up' | 'down' | 'left' | 'right';
    fadeDirection: 0 | 1;
    backgroundColorMode?: 'black' | 'white' | 'custom';
    backgroundColor?: string;
    inputMap?: Record<string, string[]>;
    inputMapsBySceneType?: import('../../../../../../shared/inputMap').SceneInputMaps;
    inputGroups?: import('../../../../../../shared/inputGroups').InputGroups;
    combatConfig?: {
        maxProjectiles?: number;
        maxEnemies?: number;
        maxPickups?: number;
        playerHitPoints?: number;
        defaultDamage?: number;
        bossHitPoints?: number;
        collisionRules?: Array<{ sourceGroup: string; targetGroup: string }>;
    };
    shooterConfig?: {
        defaultWaveId?: string;
        projectileSpriteId?: string;
        playerHitPoints?: number;
        defaultDamage?: number;
        bossHitPoints?: number;
    };
    controls?: Object[];
    demoShowMenu?: boolean;
    demoShowStartup?: boolean;
    demoShowFPS?: boolean;
    demoShowCPU?: boolean;
    demoFilter?: string;
    demoAudioVolume?: number;
    demoAudioMuted?: boolean;
    demoJoystick?: { id: string; index: number };
    playerSpriteId?: string | null;
    uiCursorImage?: string | null;
    uiFrameImage?: string | null;
    uiDialoguePauseImage?: string | null;
    font8x8Image?: string | null;
    font8x16Image?: string | null;
    font8x8VariablesImage?: string | null;
    font8x16VariablesImage?: string | null;
    font16x16VariablesImage?: string | null;
    playerAnimationStripOrientation?: 'horizontal' | 'vertical';
    playerFrameWidth?: number;
    playerFrameHeight?: number;
    playerFramesPerDirection?: number;
    playerAnimSpeed?: number;
    playerIdleFrame?: number;
    playerCanvasOriginX?: number;
    playerCanvasOriginY?: number;
    playerCollisionX?: number;
    playerCollisionY?: number;
    playerCollisionWidth?: number;
    playerCollisionHeight?: number;
    playerAnimations?: ISpriteAnimation[];
    playerAnimationStates?: ISpriteAnimationState[];
    palettes?: IPaletteDefinition[];
    paletteIds?: string[];
    colorPaletteIds?: Array<string | null | undefined>;
    /** Project-wide auto-tile definitions shared by all scenes. */
    autoTileSlots?: Array<{ autoTileId?: string; name?: string; tileSize?: 8 | 16 | 32; parts: Array<number | null> }>;
    /** Blob mask index order used by saved auto-tile part arrays. */
    autoTilePartOrderVersion?: 1;
}

export interface MainSettingsContextType {
    // Main Settings
    settings?: IMainSettings;
    setSettings: React.Dispatch<React.SetStateAction<IMainSettings>>;
}
