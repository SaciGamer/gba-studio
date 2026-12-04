import type { BrowserWindow, Session } from 'electron';
import type { EmulatorPreferences } from '../../shared/emulatorPreferences';

/** Isolate only the emulator session; the editor keeps its existing policies. */
export function configureEmulatorSession(session: Session): void {
  session.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...details.responseHeaders };
    if (details.resourceType === 'mainFrame') {
      for (const key of Object.keys(headers)) {
        if (['cross-origin-opener-policy', 'cross-origin-embedder-policy'].includes(key.toLowerCase())) delete headers[key];
      }
      headers['Cross-Origin-Opener-Policy'] = ['same-origin'];
      headers['Cross-Origin-Embedder-Policy'] = ['require-corp'];
    }
    callback({ responseHeaders: headers });
  });
}

export function configureEmulatorExecution(window: BrowserWindow, preferences: EmulatorPreferences): void {
  if (preferences.emulatorPauseWhenHidden) {
    const publish = () => {
      if (!window.isDestroyed()) window.webContents.send('emulator-visibility', window.isVisible() && !window.isMinimized());
    };
    window.on('hide', publish);
    window.on('show', publish);
    window.on('minimize', publish);
    window.on('restore', publish);
  }
}
