import { normalizeDemoControls } from './demoControls';

export interface EmulatorAppearance {
  colorPrimary?: string;
  colorBgContainer?: string;
  colorText?: string;
}

export const resourceMonitorIcon = '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 0 0-9 9 9 9 0 0 0 18 0 9 9 0 0 0-9-9zm0 2a7 7 0 0 1 7 7c0 1.6-.5 3.1-1.4 4.3H6.4A7 7 0 0 1 12 5zm4.1 2.8-5.3 3.5a1.8 1.8 0 1 0 2.5 2.5l2.8-6z"/></svg>';

/** Presentation and input policy shared by the engine preview and web export. */
export function emulatorPresentation(settings: Record<string, any> = {}, appearance: EmulatorAppearance = {}) {
  const color = (value: unknown, fallback: string) => typeof value === 'string' && /^(#[\da-f]{3,8}|rgba?\([\d.,%\s]+\)|transparent)$/i.test(value) ? value : fallback;
  const volume = Number(settings.demoAudioVolume);
  return {
    controls: normalizeDemoControls(settings.controls ?? undefined),
    joystick: settings.demoJoystick ?? null,
    showMenu: settings.demoShowMenu === true,
    color: color(appearance.colorPrimary, '#ffa500'),
    backgroundColor: color(appearance.colorBgContainer, '#ffffff'),
    textColor: color(appearance.colorText, '#000000'),
    volume: Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 1,
    muted: settings.demoAudioMuted === true,
    showCpu: settings.demoShowCPU === true,
    showFps: settings.demoShowFPS === true,
    resourceMonitor: { visible: settings.demoShowMenu === true || settings.demoShowCPU === true, icon: resourceMonitorIcon },
    buttons: {
      screenshot: false, screenRecord: false, quickSave: false, quickLoad: false,
      saveState: false, loadState: false, gamepad: false, cheat: false,
      cacheManager: false, saveSavFiles: false, loadSavFiles: false, volume: false,
      contextMenu: false, settings: false, fullscreen: false,
      rightClick: settings.demoShowLicense === true,
    },
    hideSettings: ['videoRotation', 'vsync', 'webgl2Enabled'],
    defaultOptions: { shader: typeof settings.demoFilter === 'string' ? settings.demoFilter : '', fps: 'hide', rewindEnabled: 'enabled' },
  };
}

