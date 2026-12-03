import { AntdToken } from "@/components/common/AntDToken";
import { emulatorPresentation } from '../../../../../../shared/emulatorPresentation';
import { useI18n } from '@/i18n/I18n';
import { parseRuntimeSnapshot } from '@/utils/runtimeMonitor';
import { useEffect, useRef, useState } from "react";
import { APP_LANGUAGES } from '../../../../../../shared/i18n/languages';
import { applyEmulatorLanguage } from '@/utils/emulatorLanguage';

const Emulator: React.FC = () => {
  const { token } = AntdToken();
  const { t, language } = useI18n();
  const languageRef = useRef(language);
  languageRef.current = language;
  const translateRef = useRef(t);
  translateRef.current = t;
  const [cpuSample, setCpuSample] = useState<{ average: number; peak: number } | null>(null);
  const [fps, setFps] = useState<number | null>(null);

  let localSettings = null;
  const saved = localStorage.getItem("appSettings");
  if (saved) {
    localSettings = JSON.parse(saved);
  }
  try {
    const encodedSettings = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get('settings');
    if (encodedSettings) {
      const normalized = encodedSettings.replace(/-/g, '+').replace(/_/g, '/');
      const decoded = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
      const previewSettings = JSON.parse(decodeURIComponent(Array.from(decoded, character => `%${character.charCodeAt(0).toString(16).padStart(2, '0')}`).join('')));
      if (previewSettings && typeof previewSettings === 'object') localSettings = { ...(localSettings ?? {}), ...previewSettings };
    }
  } catch (error) {
    console.warn('Unable to read emulator preview settings:', error);
  }

  const presentation = emulatorPresentation(localSettings ?? {}, { colorPrimary: token.colorPrimary, colorBgContainer: token.colorBgContainer });
  const controlsConfig = presentation.controls;
  const showBottomMenu = presentation.showMenu;
  const showCpuMonitor = (localSettings as any)?.demoShowCPU === true;
  const showFps = (localSettings as any)?.demoShowFPS === true;
  const rightClickToLicense = (localSettings as any)?.demoShowLicense ?? false;
  const useThreadedCore = (localSettings as any)?.useThreadedCore === true;
  const pauseWhenHidden = (localSettings as any)?.emulatorPauseWhenHidden !== false;

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.split("?")[1]);
    const romPath = params.get("rom");
    const gameId = romPath?.split("/").pop()?.replace(/\.[^/.]+$/, "");
		const emulatorJs = (window as any);

    // emulatorJs.EJS_alignStartButton = "center"; // top | center | bottom // StartButtom
    emulatorJs.EJS_player = "#root-demo-game";
    emulatorJs.EJS_core = "gba";
    emulatorJs.EJS_threads = useThreadedCore && typeof SharedArrayBuffer === 'function';
    emulatorJs.EJS_color = presentation.color;
    emulatorJs.EJS_backgroundColor = presentation.backgroundColor;
    emulatorJs.EJS_pathtodata = "http://localhost:3000/emulatorjs-data/";
    emulatorJs.EJS_gameUrl = romPath;
    emulatorJs.EJS_startOnLoaded = true;
    emulatorJs.EJS_hideSettings = [...presentation.hideSettings, 'ejs_threads'];
    const setMonitoring = (enabled: boolean) => {
      emulatorJs.EJS_emulator?.setRuntimeMonitorEnabled?.(enabled);
    };
    const monitorChanged = (_event: unknown, enabled: boolean) => setMonitoring(showCpuMonitor || enabled);
    window.electronAPI.on('runtime-monitor-enabled', monitorChanged);
    let pausedByVisibility = false;
    let windowVisible = true;
    const visibilityChanged = (_event: unknown, visible: boolean) => {
      windowVisible = visible;
      const emulator = emulatorJs.EJS_emulator;
      if (!pauseWhenHidden || !emulator?.gameManager) return;
      if (!visible && !emulator.paused) {
        emulator.pause();
        pausedByVisibility = true;
      } else if (visible && pausedByVisibility) {
        emulator.play();
        pausedByVisibility = false;
      }
    };
    window.electronAPI.on('emulator-visibility', visibilityChanged);
    emulatorJs.EJS_onGameStart = () => {
      visibilityChanged(undefined, windowVisible);
      applyEmulatorLanguage(emulatorJs.EJS_emulator, languageRef.current, { 'Resource Monitor': translateRef.current('monitor.title') });
    };
    const monitoringTimer = window.setInterval(() => {
      if (!emulatorJs.EJS_emulator) return;
      setMonitoring(showCpuMonitor);
      window.clearInterval(monitoringTimer);
    }, 100);
    const publishMetrics = (event: Event) => {
      const message = (event as CustomEvent).detail;
      window.electronAPI.send('runtime-monitor-metrics', message);
      const snapshot = parseRuntimeSnapshot(message);
      if (snapshot?.cpuAveragePercent !== undefined) {
        setCpuSample({ average: snapshot.cpuAveragePercent, peak: snapshot.cpuPeakPercent ?? snapshot.cpuAveragePercent });
      }
    };
    window.addEventListener('gba-studio:runtime-monitor', publishMetrics);
    let lastFrame: number | null = null;
    let lastFrameAt = performance.now();
    const fpsTimer = showFps ? window.setInterval(() => {
      const frame = emulatorJs.EJS_emulator?.gameManager?.functions?.getFrameNum?.();
      const at = performance.now();
      if (typeof frame === 'number' && Number.isFinite(frame)) {
        if (lastFrame !== null && frame >= lastFrame) setFps((frame - lastFrame) * 1000 / (at - lastFrameAt));
        lastFrame = frame;
        lastFrameAt = at;
      }
    }, 1000) : undefined;
    emulatorJs.EJS_Buttons = {
      resourceMonitor: {
        ...presentation.resourceMonitor,
        displayName: t('monitor.title'),
        callback: () => {
          setMonitoring(true);
          window.electronAPI.send('open-runtime-monitor', t('monitor.title'));
        },
      },
      ...presentation.buttons,
      exitEmulation: {
        visible: true,
        displayName: "Exit Demo - " + gameId,
        // icon: '<svg viewBox="0 0 320 512"><path d="M361 215C375.3 223.8 384 239.3 384 256C384 272.7 375.3 288.2 361 296.1L73.03 472.1C58.21 482 39.66 482.4 24.52 473.9C9.377 465.4 0 449.4 0 432V80C0 62.64 9.377 46.63 24.52 38.13C39.66 29.64 58.21 29.99 73.03 39.04L361 215z"/></svg>',
        callback: () => {
          window.electronAPI.send('stop-emulator', null); 
          console.log('..: Emulator.tsx Stop emulator')
        }
      },
    };
    emulatorJs.EJS_askBeforeExit = false;
    emulatorJs.EJS_gameID = gameId;        // evita conflito de saves e netplay
    emulatorJs.EJS_volume = presentation.volume;
    emulatorJs.EJS_muted = presentation.muted;
    emulatorJs.EJS_language = APP_LANGUAGES[languageRef.current].emulatorLocale;
    emulatorJs.EJS_DEBUG_XX = true;        // força usar emulator.js em vez de minificado
    // Project settings own the demo audio defaults. EmulatorJS local storage is
    // disabled so old per-game values cannot override the configured defaults.
    emulatorJs.EJS_disableLocalStorage = true;
		// emulatorJs.EJS_cacheConfig = {
		// 	enabled: false,
		// 	// cacheMaxSizeMB: 0, //4096
		// 	// cacheMaxAgeMins: 0 //7200
		// };

    // emulatorJs.EJS_onExit = { callback: () => {
    //     window.electronAPI.send('stop-emulator', null); 
    //     console.log('..: Emulator.tsx Stop emulator')
    //   }
    // };

    emulatorJs.EJS_defaultOptions = {
      ...presentation.defaultOptions,
      ejs_threads: emulatorJs.EJS_threads ? 'enabled' : 'disabled',
    };

    emulatorJs.EJS_defaultControls = controlsConfig;
    emulatorJs.EJS_gbaStudioGamepad = presentation.joystick;
    emulatorJs.EJS_showBottomMenu = showBottomMenu;

    // React StrictMode replays effects in development. EmulatorJS declares
    // top-level lexical bindings in loader.js, so inserting it twice in the
    // same document throws SyntaxError (for example, duplicate `folderPath`).
    // Keep one loader script for this emulator window's lifetime.
    const loaderScriptId = 'gba-studio-emulatorjs-loader';
    if (!document.getElementById(loaderScriptId)) {
      const script = document.createElement("script");
      script.id = loaderScriptId;
      script.src = "http://localhost:3000/emulatorjs-data/loader.js";
      script.async = true;
      document.body.appendChild(script);
    }

    return () => {
      window.removeEventListener('gba-studio:runtime-monitor', publishMetrics);
      window.clearInterval(fpsTimer);
      window.clearInterval(monitoringTimer);
      window.electronAPI.removeListener('runtime-monitor-enabled', monitorChanged);
      window.electronAPI.removeListener('emulator-visibility', visibilityChanged);
    };
  }, []);

  useEffect(() => {
    const emulatorJs = window as any;
    emulatorJs.EJS_language = APP_LANGUAGES[language].emulatorLocale;
    if (emulatorJs.EJS_Buttons?.resourceMonitor) emulatorJs.EJS_Buttons.resourceMonitor.displayName = t('monitor.title');
    applyEmulatorLanguage(emulatorJs.EJS_emulator, language, { 'Resource Monitor': t('monitor.title') });
  }, [language, t]);

  return <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden' }}>
    <div dir="ltr" id="root-demo-game" style={{ width: '100%', height: '100%' }} />
    {((showFps && fps !== null) || (showCpuMonitor && cpuSample !== null)) && <div aria-live="off" style={{ position: 'absolute', top: 4, left: 4, zIndex: 20, padding: '2px 5px', borderRadius: 3, background: 'rgba(0, 0, 0, 0.78)', color: '#fff', font: '11px/1.3 monospace', pointerEvents: 'none' }}>
      {showFps && fps !== null && <div>FPS: {fps.toFixed(1)}</div>}
      {showCpuMonitor && cpuSample && <div>{t('monitor.cpuValue', { average: cpuSample.average.toFixed(1), peak: cpuSample.peak.toFixed(1) })}</div>}
    </div>}
  </div>;
}

export default Emulator;
