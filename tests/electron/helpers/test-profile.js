import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Create an isolated Electron profile with deterministic English UI defaults. */
export function createTestProfile(prefix = 'gba-test-profile-') {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  fs.writeFileSync(path.join(directory, 'config.json'), JSON.stringify({
    preferences: {
      theme: 'systemDefault',
      language: 'en_US',
      recentProjects: [],
      tempProjectBackupLimit: 5,
      historyLimit: 50,
      gameWorldPanInertia: true,
      gameWorldMovementMode: 'grid',
      sceneObjectSnapSize: 8,
    },
  }));
  return directory;
}

export async function sendToEngine(electronApp, channel, ...args) {
  return electronApp.evaluate(({ BrowserWindow }, payload) => {
    const engineWindow = BrowserWindow.getAllWindows().find(window => window.webContents.getURL().includes('#engine'));
    if (!engineWindow) throw new Error('Engine window is not available');
    engineWindow.webContents.send(payload.channel, ...payload.args);
    return true;
  }, { channel, args });
}
