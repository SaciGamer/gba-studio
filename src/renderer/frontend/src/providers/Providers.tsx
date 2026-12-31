import { ReactNode, useState, createContext, Dispatch, SetStateAction, useRef, useCallback, useContext, useMemo } from "react";
import { ISceneSettings } from "./contexts/interfaces/ISceneElement";
import { IBackgroundSettings } from "./contexts/interfaces/IBackgroundElement";
import { IProjectSettings } from "./contexts/interfaces/IProjectElement";
import { IMainSettings } from "./contexts/interfaces/ISettingElement";
import { ISettingUtils } from "./contexts/interfaces/ISettingUtils";
import { IUserSettings } from "./contexts/interfaces/IUserSettings";
import { IVariableDefinition, IVariablesSettings } from "./contexts/interfaces/IVariablesElement";
import { ISpriteSettings } from './contexts/interfaces/ISpriteElement';
import { IScriptDefinition, IScriptsSettings } from './contexts/interfaces/IScriptElement';
import { IPalettesSettings } from './contexts/interfaces/IPalettesElement';
import { createEmptyPrefabs, IPrefabDefinition, IPrefabsSettings } from './contexts/interfaces/IPrefabElement';

type GameElementSettingUtils = Pick<ISettingUtils,
    'activeButton' | 'activeSubButton' | 'autoTileSlotHover' | 'collisionBrushSize' | 'collisionSide' |
    'localImagePath' | 'localImagePathHD' | 'pendingPrefabPlacement' | 'projectPathFile' | 'selectedAutoTileSlot' |
    'showTileLayerGhost' | 'tileEditLayerId' | 'tileEditSceneId' | 'tileFlipHorizontal' | 'tileFlipVertical' | 'tileSourceHover'>;

export const GameElementSettingsUtilsContext = createContext<GameElementSettingUtils | undefined>(undefined);

const settingsUtilsProvider = createProvider<ISettingUtils>(
    {} as ISettingUtils,
    { valueName: "settingUtils", setValueName: "setSettingUtils", ignoredFields: ["_saved"] }
);
export const SettingsUtilsContext = settingsUtilsProvider.Context;
export const SettingsUtilsSetterContext = settingsUtilsProvider.SetterContext;
const SettingsUtilsStateProvider = settingsUtilsProvider.Provider;
export const SettingsUtilsProvider = ({ children }: { children: ReactNode }) => <SettingsUtilsStateProvider>
    <GameElementSettingsUtilsProjection>{children}</GameElementSettingsUtilsProjection>
</SettingsUtilsStateProvider>;

function GameElementSettingsUtilsProjection({ children }: { children: ReactNode }) {
    const context = useContext(SettingsUtilsContext);
    if (!context) throw new Error('GameElementSettingsUtilsProjection requires SettingsUtilsProvider');
    const settingUtils = context.settingUtils;
    const projected = useMemo<GameElementSettingUtils>(() => ({
        activeButton: settingUtils.activeButton,
        activeSubButton: settingUtils.activeSubButton,
        autoTileSlotHover: settingUtils.autoTileSlotHover,
        collisionBrushSize: settingUtils.collisionBrushSize,
        collisionSide: settingUtils.collisionSide,
        localImagePath: settingUtils.localImagePath,
        localImagePathHD: settingUtils.localImagePathHD,
        pendingPrefabPlacement: settingUtils.pendingPrefabPlacement,
        projectPathFile: settingUtils.projectPathFile,
        selectedAutoTileSlot: settingUtils.selectedAutoTileSlot,
        showTileLayerGhost: settingUtils.showTileLayerGhost,
        tileEditLayerId: settingUtils.tileEditLayerId,
        tileEditSceneId: settingUtils.tileEditSceneId,
        tileFlipHorizontal: settingUtils.tileFlipHorizontal,
        tileFlipVertical: settingUtils.tileFlipVertical,
        tileSourceHover: settingUtils.tileSourceHover,
    }), [settingUtils.activeButton, settingUtils.activeSubButton, settingUtils.autoTileSlotHover,
        settingUtils.collisionBrushSize, settingUtils.collisionSide, settingUtils.localImagePath,
        settingUtils.localImagePathHD, settingUtils.pendingPrefabPlacement, settingUtils.projectPathFile,
        settingUtils.selectedAutoTileSlot, settingUtils.showTileLayerGhost, settingUtils.tileEditLayerId,
        settingUtils.tileEditSceneId, settingUtils.tileFlipHorizontal, settingUtils.tileFlipVertical,
        settingUtils.tileSourceHover]);
    return <GameElementSettingsUtilsContext.Provider value={projected}>{children}</GameElementSettingsUtilsContext.Provider>;
}

export const { Context: ProjectContext, Provider: ProjectProvider } = createProvider<IProjectSettings | null>(
    null, 
    { valueName: "project", setValueName: "setProject",  ignoredFields: ["_saved"] }
);

export const { Context: SettingsContext, SetterContext: SettingsSetterContext, Provider: SettingsProvider } = createProvider<IMainSettings>(
    {} as IMainSettings,
    { valueName: "settings", setValueName: "setSettings", ignoredFields: ["_saved"] }
);

export const { Context: UserSettingsContext, Provider: UserSettingsProvider } = createProvider<IUserSettings>(
    {} as IUserSettings,
    { valueName: "userSettings", setValueName: "setUserSettings", ignoredFields: ["_saved"] }
);

export const { Context: SceneContext, SetterContext: SceneSetterContext, Provider: SceneProvider } = createProvider<ISceneSettings[]>(
    [], 
    { valueName: "scenes", setValueName: "setScenes", ignoredFields: ["_saved"] }
);

export type SelectedElement =
    | (ISceneSettings & { _recenter?: boolean; _recenterTarget?: { type: 'actor' | 'trigger'; id: string } })
    | (IScriptDefinition & { _resourceType: 'script'; script?: IScriptDefinition['events'] })
    | (IVariableDefinition & { _resourceType: 'variables' })
    | (IPrefabDefinition & { _resourceType: 'prefab' });

export const { Context: ElementContext, SetterContext: ElementSetterContext, Provider: ElementProvider } = createProvider<SelectedElement | null, "elementSelected", "setElementSelected">(
    null, 
    { valueName: "elementSelected", setValueName: "setElementSelected", ignoredFields: ["_saved"] }
);

export const { Context: BackgroundContext, Provider: BackgroundProvider } = createProvider<IBackgroundSettings[]>(
    [], 
    { valueName: "backgrounds", setValueName: "setBackgrounds", ignoredFields: ["_saved"/*, "_deleted"*/] }
);

export const { Context: SpriteContext, Provider: SpriteProvider } = createProvider<ISpriteSettings[]>(
    [],
    { valueName: "spriteResources", setValueName: "setSpriteResources", ignoredFields: ["_saved"] }
);

export const { Context: VariablesContext, Provider: VariablesProvider } = createProvider<IVariablesSettings>(
    {
        _resourceType: 'variables',
        _version: '1.0',
        _saved: true,
        _deleted: false,
        variables: [],
    },
    { valueName: "variables", setValueName: "setVariables", ignoredFields: ["_saved"] }
);

export const { Context: ScriptsContext, Provider: ScriptsProvider } = createProvider<IScriptsSettings>(
    { _resourceType: 'scripts', _version: '1.0', _saved: true, _deleted: false, scripts: [] },
    { valueName: 'scripts', setValueName: 'setScripts', ignoredFields: ['_saved'] }
);
export const { Context: PalettesContext, Provider: PalettesProvider } = createProvider<IPalettesSettings>(
    { _resourceType: 'palettes', _version: '1.0', _saved: true, _deleted: false, palettes: [] },
    { valueName: 'palettes', setValueName: 'setPalettes', ignoredFields: ['_saved'] }
);
export const { Context: PrefabsContext, Provider: PrefabsProvider } = createProvider<IPrefabsSettings>(
    createEmptyPrefabs(),
    { valueName: 'prefabs', setValueName: 'setPrefabs', ignoredFields: ['_saved'] }
);

// Função genérica para criar providers com nomes personalizados para value e setValue
function createProvider<T, ValueName extends string = string, SetterName extends string = string>(
    defaultValue: T,
    customNames: { 
        valueName: ValueName;
        setValueName: SetterName;
        ignoredFields?: Array<T extends Array<infer U> ? keyof U : keyof T>; 
    }
) {
    // Define o tipo do contexto
    type ContextType = {
        [key in typeof customNames.valueName]: T;
    } & {
        [key in typeof customNames.setValueName]: Dispatch<SetStateAction<T>>;
    } & {
        [key in `${typeof customNames.valueName}Ref`]: React.MutableRefObject<T>;
    } & {
        ignoredFields?: Array<T extends Array<infer U> ? keyof U : keyof T>; 
    };

    const Context = createContext<ContextType | undefined>(undefined);
    const SetterContext = createContext<Dispatch<SetStateAction<T>> | undefined>(undefined);

    const Provider = ({ children }: { children: ReactNode }) => {
        const stateValueRef = useRef<T>(defaultValue); // Armazena o valor diretamente
        const [stateValue, setStateValue] = useState<T>(defaultValue); // Sincroniza com o Tick da UI

        // Função para atualizar tanto o estado quanto a ref
        const updateValue = useCallback((newValue: T | ((prev: T) => T)) => {
            // Updates can arrive several times between React renders (for
            // example during a drag), so always build from the latest value.
            const nextValue = newValue instanceof Function ? newValue(stateValueRef.current) : newValue;
            stateValueRef.current = nextValue; // Atualiza o valor na ref
            setStateValue(nextValue); // Atualiza o estado (se precisar refletir na UI)
        }, []);

        // Gera os valores do contexto com os nomes personalizados
        const contextValue = {
            [customNames.valueName]: stateValue,
            [customNames.setValueName]: updateValue,
            [`${customNames.valueName}Ref`]: stateValueRef,
            ignoredFields: customNames.ignoredFields || [],
        } as ContextType;

        return <Context.Provider value={contextValue}><SetterContext.Provider value={updateValue}>{children}</SetterContext.Provider></Context.Provider>;
    };

    return { Context, SetterContext, Provider };
}
