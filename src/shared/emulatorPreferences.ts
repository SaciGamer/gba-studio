export interface EmulatorPreferences {
  emulatorPauseWhenHidden: boolean;
}

export function normalizeEmulatorPreferences(value: Partial<EmulatorPreferences> | undefined): EmulatorPreferences {
  return {
    emulatorPauseWhenHidden: value?.emulatorPauseWhenHidden !== false,
  };
}

/** Pass preview settings explicitly: the isolated emulator has its own storage. */
export function emulatorLaunchSettings(project: Record<string, unknown> | undefined, overrides: Record<string, unknown> | undefined,
  preferences: EmulatorPreferences, cpuCount?: number): Record<string, unknown> {
  const source = { ...project, ...overrides };
  const keys = ['controls', 'demoShowMenu', 'demoShowCPU', 'demoShowFPS', 'demoShowLicense', 'demoAudioVolume', 'demoAudioMuted', 'demoFilter', 'demoJoystick'];
  return {
    ...Object.fromEntries(keys.filter(key => source[key] !== undefined).map(key => [key, source[key]])),
    ...normalizeEmulatorPreferences(preferences),
    ...(cpuCount === undefined ? {} : { useThreadedCore: cpuCount > 1 }),
  };
}
