import { useContext } from "react";
import { BackgroundContext, ElementContext, ElementSetterContext, GameElementSettingsUtilsContext, PalettesContext, PrefabsContext, ProjectContext, SceneContext, SceneSetterContext, ScriptsContext, SettingsContext, SettingsSetterContext, SettingsUtilsContext, SettingsUtilsSetterContext, SpriteContext, UserSettingsContext, VariablesContext } from "../Providers";

const useSettingsUtilsContext = () =>  {
    const context = useContext(SettingsUtilsContext);
    if (!context) {
        throw new Error('useSettingsUtilsContext must be used within an SettingsUtilsProvider');
    }
    return context;
}

const useProjectContext = () =>  {
    const context = useContext(ProjectContext);
    if (!context) {
        throw new Error('useProjectContext must be used within an ProjectProvider');
    }
    return context;
}

const useSettingsContext = () =>  {
    const context = useContext(SettingsContext);
    if (!context) {
        throw new Error('useSettingsContext must be used within an SettingsProvider');
    }
    return context;
}

const useUserSettingsContext = () =>  {
    const context = useContext(UserSettingsContext);
    if (!context) {
        throw new Error('useUserSettingsContext must be used within an UserSettingsProvider');
    }
    return context;
}

const useSceneContext = () => {
    const context = useContext(SceneContext);
    if (!context) {
        throw new Error('useSceneContext must be used within a SceneProvider');
    }
    return context;
};

const useElementContext = () => {
    const context = useContext(ElementContext);
    if (!context) {
        throw new Error('useElementContext must be used within an ElementProvider');
    }
    return context;
};

const useBackgroundContext = () =>  {
    const context = useContext(BackgroundContext);
    if (!context) {
        throw new Error('useImageContext must be used within an BackgroundProvider');
    }
    return context;
}

const useVariablesContext = () =>  {
    const context = useContext(VariablesContext);
    if (!context) {
        throw new Error('useVariablesContext must be used within a VariablesProvider');
    }
    return context;
}

const useSpriteContext = () => {
    const context = useContext(SpriteContext);
    if (!context) {
        throw new Error('useSpriteContext must be used within a SpriteProvider');
    }
    return context;
}
const useScriptsContext = () => { const context = useContext(ScriptsContext); if (!context) throw new Error('useScriptsContext must be used within a ScriptsProvider'); return context; };
const usePalettesContext = () => { const context = useContext(PalettesContext); if (!context) throw new Error('usePalettesContext must be used within a PalettesProvider'); return context; };
const usePrefabsContext = () => { const context = useContext(PrefabsContext); if (!context) throw new Error('usePrefabsContext must be used within a PrefabsProvider'); return context; };

export const useAppContexts = () => {
  const sceneCtx = useSceneContext();
  const projectCtx = useProjectContext();
  const settingsCtx = useSettingsContext();
  const userSettingsCtx = useUserSettingsContext();
  const backgroundCtx = useBackgroundContext();
  const settingUtilsCtx = useSettingsUtilsContext();
  const elementCtx = useElementContext();
    const variablesCtx = useVariablesContext();
    const spriteCtx = useSpriteContext();
    const scriptsCtx = useScriptsContext();
    const palettesCtx = usePalettesContext();
    const prefabsCtx = usePrefabsContext();

  return {
    scenes: sceneCtx.scenes,
    setScenes: sceneCtx.setScenes,
    scenesRef: sceneCtx.scenesRef,
    ignoredFieldsScenes: sceneCtx.ignoredFields,

    project: projectCtx.project,
    setProject: projectCtx.setProject,
    projectRef: projectCtx.projectRef,
    ignoredFieldsProject: projectCtx.ignoredFields,

    settings: settingsCtx.settings,
    setSettings: settingsCtx.setSettings,
    settingsRef: settingsCtx.settingsRef,
    ignoredFieldsSettings: settingsCtx.ignoredFields,

    userSettings: userSettingsCtx.userSettings,
    setUserSettings: userSettingsCtx.setUserSettings,
    userSettingsRef: userSettingsCtx.userSettingsRef,
    ignoredFieldsUserSettings: userSettingsCtx.ignoredFields,

    backgrounds: backgroundCtx.backgrounds,
    setBackgrounds: backgroundCtx.setBackgrounds,
    backgroundsRef: backgroundCtx.backgroundsRef,
    ignoredFieldsBackgrounds: backgroundCtx.ignoredFields,

    variables: variablesCtx.variables,
    setVariables: variablesCtx.setVariables,
    variablesRef: variablesCtx.variablesRef,
    ignoredFieldsVariables: variablesCtx.ignoredFields,

    spriteResources: spriteCtx.spriteResources,
    setSpriteResources: spriteCtx.setSpriteResources,
    spriteResourcesRef: spriteCtx.spriteResourcesRef,
    ignoredFieldsSpriteResources: spriteCtx.ignoredFields,

    scripts: scriptsCtx.scripts,
    setScripts: scriptsCtx.setScripts,
    scriptsRef: scriptsCtx.scriptsRef,
    ignoredFieldsScripts: scriptsCtx.ignoredFields,
    palettes: palettesCtx.palettes,
    setPalettes: palettesCtx.setPalettes,
    palettesRef: palettesCtx.palettesRef,
    ignoredFieldsPalettes: palettesCtx.ignoredFields,
    prefabs: prefabsCtx.prefabs,
    setPrefabs: prefabsCtx.setPrefabs,
    prefabsRef: prefabsCtx.prefabsRef,
    ignoredFieldsPrefabs: prefabsCtx.ignoredFields,

    settingUtils: settingUtilsCtx.settingUtils,
    setSettingUtils: settingUtilsCtx.setSettingUtils,
    settingUtilsRef: settingUtilsCtx.settingUtilsRef,
    
    elementSelected: elementCtx.elementSelected,
    setElementSelected: elementCtx.setElementSelected,
    elementSelectedRef: elementCtx.elementSelectedRef,
    ignoredFieldsElement: elementCtx.ignoredFields,

  };
};

/** Context subscriptions needed by a scene canvas. Excludes scene selection and scene data setters. */
export const useGameElementContexts = () => {
  const settingsCtx = useSettingsContext();
  const userSettingsCtx = useUserSettingsContext();
  const backgroundCtx = useBackgroundContext();
  const variablesCtx = useVariablesContext();
  const spriteCtx = useSpriteContext();
  const scriptsCtx = useScriptsContext();
  const palettesCtx = usePalettesContext();
  const prefabsCtx = usePrefabsContext();
  const settingUtils = useContext(GameElementSettingsUtilsContext);
  const setSettingUtils = useContext(SettingsUtilsSetterContext);
  const setSettings = useContext(SettingsSetterContext);
  const setScenes = useContext(SceneSetterContext);
  const setElementSelected = useContext(ElementSetterContext);
  if (!settingUtils || !setSettingUtils || !setSettings || !setScenes || !setElementSelected) {
    throw new Error('useGameElementContexts must be used within the project providers');
  }
  return {
    backgrounds: backgroundCtx.backgrounds,
    settingUtils,
    setSettingUtils,
    settings: settingsCtx.settings,
    setSettings,
    setScenes,
    setElementSelected,
    userSettings: userSettingsCtx.userSettings,
    palettes: palettesCtx.palettes,
    spriteResources: spriteCtx.spriteResources,
    variables: variablesCtx.variables,
    prefabs: prefabsCtx.prefabs,
    scripts: scriptsCtx.scripts,
  };
};

export default useAppContexts;
