import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { webIntroCSS, installWebIntro } from './WebIntro';
import { randomUUID, createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { setTimeout as delay } from 'node:timers/promises';
import { APP_LANGUAGES, type AppLanguage } from '../../shared/i18n/languages';
import { mgbaLicense, gbaStudioLicense } from '../../shared/webExportLicenses';
import { emulatorPresentation, type EmulatorAppearance } from '../../shared/emulatorPresentation';
import { installWebEmulatorUI, webTouchControlsCSS } from './WebEmulatorUI';

// ZIP32, UTF-8 names, deflate. Kept independent of platform shell utilities.
export async function zipWebDirectory(directory: string, destination: string): Promise<void> {
  const local: Buffer[] = [], central: Buffer[] = [];
  // Static hosts can derive validators from the extracted timestamp and size.
  // Give the entry page a publication timestamp so it can point to new assets.
  const published = new Date();
  const entryDate = ((published.getFullYear() - 1980) << 9) | ((published.getMonth() + 1) << 5) | published.getDate();
  const entryTime = (published.getHours() << 11) | (published.getMinutes() << 5) | (published.getSeconds() >> 1);
  let offset = 0, count = 0, extractedSize = 0;
  async function visit(current: string, prefix = ''): Promise<void> {
    for (const entry of (await fs.readdir(current, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isSymbolicLink()) throw new Error('Symbolic links are not supported in web packages');
      const absolute = path.join(current, entry.name), relative = prefix + entry.name;
      if (entry.isDirectory()) { await visit(absolute, relative + '/'); continue; }
      const bytes = await fs.readFile(absolute), packed = deflateRawSync(bytes), name = Buffer.from(relative);
      extractedSize += bytes.length;
      if (bytes.length > 200 * 1024 * 1024 || extractedSize > 500 * 1024 * 1024 || relative.length > 240 || count >= 999) throw new Error('Web package exceeds static hosting limits');
      let crc = 0xffffffff;
      for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
      crc = (crc ^ 0xffffffff) >>> 0;
      const header = Buffer.alloc(30);
      header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20, 4); header.writeUInt16LE(0x800, 6); header.writeUInt16LE(8, 8);
      header.writeUInt16LE(33, 12); header.writeUInt32LE(crc, 14); header.writeUInt32LE(packed.length, 18); header.writeUInt32LE(bytes.length, 22); header.writeUInt16LE(name.length, 26);
      if (relative === 'index.html') {
        header.writeUInt16LE(entryTime, 10);
        header.writeUInt16LE(entryDate, 12);
      }
      const record = Buffer.alloc(46);
      record.writeUInt32LE(0x02014b50); record.writeUInt16LE(20, 4); header.copy(record, 6, 4, 28); record.writeUInt32LE(offset, 42);
      central.push(record, name); local.push(header, name, packed); offset += header.length + name.length + packed.length; count++;
      if (count >= 65535 || offset > 0xffffffff) throw new Error('Web package exceeds ZIP32 limits');
    }
  }
  await visit(directory);
  const index = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(index.length, 12); end.writeUInt32LE(offset, 16);
  const temporary = destination + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(temporary, Buffer.concat([...local, index, end]), { flag: 'wx' });
    // A Windows reader may still have the previous ZIP open immediately after previewing it.
    // Retry the same atomic replacement, keeping the previous package intact on failure.
    const deadline = Date.now() + 6500;
    for (let attempt = 0; ; attempt++) {
      try { await fs.rename(temporary, destination); break; }
      catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (process.platform !== 'win32' || Date.now() >= deadline || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw error;
        if (!attempt && (await fs.stat(destination).catch(() => undefined))?.isDirectory()) throw error;
        await delay(Math.min(320, 20 * 2 ** attempt));
      }
    }
  } finally { await fs.rm(temporary, { force: true }); }
}

export async function exportWebPackage(options: { rom: string; dataDirectory: string; introDirectory?: string; cartridgeCover?: string; cartridgeIntro?: boolean; destination: string; title: string; projectId: string; language: AppLanguage; emulatorSettings?: Record<string, unknown>; appearance?: EmulatorAppearance }): Promise<void> {
  const presentation = emulatorPresentation({ ...options.emulatorSettings, demoShowCPU: false, demoShowFPS: false }, options.appearance);
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), 'gba-studio-web-'));
  try {
    const introDirectory = options.introDirectory ?? fileURLToPath(new URL('../../../src/renderer/frontend/public/web-intro/', import.meta.url));
    const cartridgeIntro = options.cartridgeIntro !== false;
    const cover = cartridgeIntro && options.cartridgeCover ? 'cover' + path.extname(options.cartridgeCover).toLowerCase() : '';
    if (cartridgeIntro) {
      await fs.mkdir(path.join(stage, 'intro'));
      for (const name of ['front.png', 'shell.png', 'side.png', 'back.png', 'console.png']) {
        await fs.copyFile(path.join(introDirectory, name), path.join(stage, 'intro', name));
      }
      if (cover) await fs.copyFile(options.cartridgeCover!, path.join(stage, 'intro', cover));
    }
    const data = path.join(stage, 'emulatorjs/data');
    await fs.cp(options.dataDirectory, data, { recursive: true, filter: source => !/(?:^|[\\/])(?:node_modules|minify|\.git)(?:[\\/]|$)/.test(source) && !/-thread(?:-legacy)?-wasm\.data$/.test(source) });
    for (const required of ['loader.js', 'emulator.css', 'src/emulator.js', 'src/license.js', 'cores/mgba-wasm.data', 'cores/mgba-legacy-wasm.data', 'cores/reports/mgba.json']) await fs.access(path.join(data, required));
    const romBytes = await fs.readFile(options.rom);
    const romDirectory = 'rom-' + createHash('sha256').update(romBytes).digest('hex');
    // Version the URL while keeping the ROM basename used by mGBA for saves.
    const romAsset = romDirectory + '/game.gba';
    await fs.mkdir(path.join(stage, romDirectory));
    await fs.writeFile(path.join(stage, romAsset), romBytes);
    const identity = createHash('sha256').update(options.projectId).digest('hex').slice(0, 24);
    // IDBFS uses the mount point as its database name. The shared game.gba
    // filename must not cause saves from different projects to overwrite each other.
    const managerPath = path.join(data, 'src/GameManager.js');
    await fs.writeFile(managerPath, (await fs.readFile(managerPath, 'utf8'))
      .replaceAll('/data/saves', '/data/saves-' + identity)
      .replace('{ autoPersist: true }', '{ autoPersist: false }')
      .replace('this.FS.mount(this.FS.filesystems.IDBFS', 'if (window.EJS_webStorageUnavailable) return resolve();\n            this.FS.mount(this.FS.filesystems.IDBFS')
      .replace('//this.FS.syncfs(false, () => {});', 'this.FS.syncfs(false, error => { if (error) window.dispatchEvent(new Event("gba-web-storage-unavailable")); });'));
    const emulatorPath = path.join(data, 'src/emulator.js');
    await fs.writeFile(emulatorPath, (await fs.readFile(emulatorPath, 'utf8'))
      .replaceAll('this.elements.parent.requestFullscreen()', 'document.getElementById("web-shell").requestFullscreen()')
      .replaceAll(/if \(this\.isMobile\) \{\s*try \{\s*screen\.orientation\.(?:lock|unlock)\([^\n]*\n\s*\} catch\(e\) \{\}\s*\}/g, '')
      .replace('this.touch = false;', 'this.touch = this.config.browserMode === 1;')
      .replaceAll('"cdnFallback": true', '"cdnFallback": false')
      .replaceAll('!window.localStorage || this.config.disableLocalStorage', 'this.config.disableLocalStorage || !window.localStorage')
      .replaceAll('window.localStorage && !this.config.disableLocalStorage', '!this.config.disableLocalStorage && window.localStorage')
      .replace('return !!window.indexedDB &&', 'return !window.EJS_webStorageUnavailable && !!window.indexedDB &&')
      .replace('            addButton("EmulatorJS License", false, (li) => {', `            const gbaStudio = this.createElement("div");
            gbaStudio.classList.add("ejs_context_menu_tab"); gbaStudio.style.display = "none"; body.appendChild(gbaStudio);
            this.createLink(gbaStudio, "https://github.com/SaciGamer/gba-studio", "GBA Studio", true);
            const gbaStudioText = this.createElement("pre"); gbaStudioText.style.whiteSpace = "pre-wrap"; gbaStudio.appendChild(gbaStudioText);
            addButton("GBA Studio", false, li => { setElem(gbaStudio, li); fetch("./licenses/GBA-Studio-GPL-3.0.txt").then(response => response.text()).then(text => { gbaStudioText.textContent = text; }); });
            addButton("EmulatorJS License", false, (li) => {`));
    const storagePath = path.join(data, 'src/storage.js');
    await fs.writeFile(storagePath, (await fs.readFile(storagePath, 'utf8')).replace('if (!window.indexedDB) return resolve();', 'if (window.EJS_webStorageUnavailable || !window.indexedDB) return resolve();'));
    const loaderPath = path.join(data, 'loader.js');
    await fs.writeFile(loaderPath, (await fs.readFile(loaderPath, 'utf8'))
      .replaceAll('loadScript("emulator.min.js")', 'loadScript("emulator.js")')
      .replaceAll('loadStyle("emulator.min.css")', 'loadStyle("emulator.css")'));
    const escaped = options.title.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
    const [playLabel, loadError, storageUnavailable] = {
      en_US: ['Play', 'Unable to load the game. Check the files and serve this folder over HTTP/HTTPS.', 'Browser storage is unavailable. Export saves to keep your progress.'],
      pt_BR: ['Jogar', 'Não foi possível carregar o jogo. Confira os arquivos e sirva esta pasta por HTTP/HTTPS.', 'O armazenamento do navegador está indisponível. Exporte os saves para guardar seu progresso.'],
      es_ES: ['Jugar', 'No se pudo cargar el juego. Comprueba los archivos y sirve esta carpeta por HTTP/HTTPS.', 'El almacenamiento del navegador no está disponible. Exporta las partidas para guardar tu progreso.'],
      fr_FR: ['Jouer', 'Impossible de charger le jeu. Vérifiez les fichiers et servez ce dossier via HTTP/HTTPS.', 'Le stockage du navigateur est indisponible. Exportez vos sauvegardes pour conserver votre progression.'],
      ar_SA: ['العب', 'تعذر تحميل اللعبة. تحقق من الملفات وشغّل هذا المجلد عبر HTTP/HTTPS.', 'تخزين المتصفح غير متاح. صدّر ملفات الحفظ للاحتفاظ بتقدمك.'],
    }[options.language];
    const introMarkup = cartridgeIntro
      ? `<div id="intro"><img id="intro-console" src="./intro/console.png" alt=""><button id="play" aria-label="${playLabel}"><span id="cartridge"><img src="./intro/front.png" alt="">${cover ? `<img class="cover" src="./intro/${cover}" alt=""><img src="./intro/shell.png" alt="">` : ''}</span></button></div>`
      : '';
    const playerCss = `
html,body{margin:0;min-height:100%;background:transparent;color:white}
body{display:grid;place-items:center;min-height:100dvh}
#player{position:relative;width:min(720px,100vw,150dvh);aspect-ratio:240/160}
#game{position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated}
#web-shell:fullscreen{display:grid;place-items:center;background:transparent;width:100vw;height:100dvh}
#web-shell::backdrop{background:transparent}
#web-shell:fullscreen #player{width:min(100vw,150dvh)}
#error{position:absolute;inset:15px;z-index:20;font:16px sans-serif;background:#171717;padding:20px}
#storage-notice{position:fixed;bottom:0;z-index:20;background:#222;color:#fff;padding:8px;font:14px sans-serif}
`;
    await fs.writeFile(path.join(stage, 'web-player.css'), playerCss + webTouchControlsCSS + (cartridgeIntro ? webIntroCSS : ''));
    const playerScript = `"use strict";
const fail=()=>{document.getElementById('error').hidden=false;};
const storageWarning=()=>{if(document.getElementById('storage-notice'))return;const notice=document.createElement('p');notice.id='storage-notice';notice.textContent=${JSON.stringify(storageUnavailable)};notice.setAttribute('role','status');document.body.appendChild(notice);};
window.addEventListener('gba-web-storage-unavailable',storageWarning,{once:true});
try{localStorage.setItem('gba-web-storage-probe','1');localStorage.removeItem('gba-web-storage-probe');if(!window.indexedDB)throw new Error('Storage unavailable');}catch{window.EJS_disableLocalStorage=true;window.EJS_webStorageUnavailable=true;window.EJS_cacheConfig={enabled:false};storageWarning();}
if(navigator.storage?.estimate)navigator.storage.estimate().catch(storageWarning);
// The mGBA runtime requests a wake lock. Hosts may deny this optional iframe permission.
window.addEventListener('unhandledrejection',event=>{if(event.reason?.name==='NotAllowedError'&&/wake lock/i.test(event.reason?.message||'')){event.preventDefault();return;}fail();});
window.addEventListener('error',fail);
const flushSaves=()=>{if(window.EJS_emulator?.started)window.EJS_emulator.gameManager.saveSaveFiles();};
window.addEventListener('pagehide',flushSaves);
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushSaves();});
const presentation=${JSON.stringify(presentation)};
document.documentElement.style.setProperty('--web-primary',presentation.color);
Object.assign(window,{EJS_player:'#game',EJS_core:'gba',EJS_threads:false,EJS_gameUrl:${JSON.stringify("./" + romAsset)},EJS_pathtodata:'./emulatorjs/data/',EJS_gameName:${JSON.stringify('gba-studio-' + identity)},EJS_gameID:${parseInt(identity.slice(0, 8), 16)},EJS_language:${JSON.stringify(APP_LANGUAGES[options.language].emulatorLocale)},EJS_DEBUG_XX:false,EJS_startOnLoaded:true,EJS_showBottomMenu:presentation.showMenu,EJS_color:presentation.color,EJS_backgroundColor:'transparent',EJS_disableSpeedControls:true,EJS_defaultControls:Object.fromEntries(Object.entries(presentation.controls).map(([player, bindings]) => [player,Object.fromEntries(Object.entries(bindings).filter(([button]) => ![27,28,29].includes(Number(button))))])),EJS_gbaStudioGamepad:presentation.joystick,EJS_disableLocalStorage:true,EJS_hideSettings:[...presentation.hideSettings,'fastForward','slowMotion','rewindEnabled','rewind-granularity'],EJS_askBeforeExit:false,EJS_fixedSaveInterval:5000,EJS_volume:presentation.volume,EJS_muted:presentation.muted,EJS_Buttons:{...presentation.buttons,fullscreen:true,resourceMonitor:false},EJS_defaultOptions:{...presentation.defaultOptions,ejs_threads:'disabled',rewindEnabled:'disabled'}});
(${installWebEmulatorUI.toString()})(${JSON.stringify(options.title)});
(${installWebIntro.toString()})();
`;
    const playerAsset = 'web-player-' + createHash('sha256').update(playerScript).digest('hex') + '.js';
    await fs.writeFile(path.join(stage, playerAsset), playerScript);
    await fs.writeFile(path.join(stage, 'index.html'), `<!doctype html><html lang="${APP_LANGUAGES[options.language].emulatorLocale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${escaped}</title><link rel="stylesheet" href="./web-player.css"></head><body><div id="web-shell"><main id="player"><div id="game"></div>${introMarkup}<p id="error" role="alert" hidden>${loadError}</p></main></div><script src="./${playerAsset}"></script></body></html>`);
    await fs.mkdir(path.join(stage, 'licenses'));
    await fs.copyFile(path.join(data, 'src/license.js'), path.join(stage, 'licenses/EmulatorJS-license.js'));
    await fs.writeFile(path.join(stage, 'licenses/mGBA-MPL-2.0.txt'), mgbaLicense);
    await fs.writeFile(path.join(stage, 'licenses/GBA-Studio-GPL-3.0.txt'), gbaStudioLicense);
    await fs.writeFile(path.join(stage, 'licenses/GBA-Studio.txt'), 'GBA Studio\nEngine and web player\nhttps://github.com/SaciGamer/gba-studio\nLicense: GPL-3.0; see GBA-Studio-GPL-3.0.txt\n');
    await fs.writeFile(path.join(stage, 'licenses/MODIFICATIONS.txt'), 'The distributed EmulatorJS GameManager.js changes the /data/saves mount point to a stable per-project name and flushes saves explicitly instead of using autoPersist, which can race restoration on startup. GameManager.js, storage.js and emulator.js skip unavailable browser storage and report save failures. Fullscreen requests target the web player shell and respect device orientation. The exit message is suppressed while closing or reloading the player. Modified JavaScript source is included in emulatorjs/data/src/.\n');
    await fs.writeFile(path.join(stage, 'README.txt'), `Web export: ${options.title}\nGBA Studio: https://github.com/SaciGamer/gba-studio\n\nServe this folder over HTTP/HTTPS (opening index.html using file:// is unsupported). For a local test, if Python is installed, run python -m http.server 8000 inside the extracted folder and open http://localhost:8000.\nGBA native resolution/aspect: 240 x 160 (3:2). Player: 720 x 480 (3x), matching the engine preview; responsive on smaller screens.\n${cartridgeIntro ? 'Click the cartridge to start the animated opening.' : 'The game starts loading when the page opens.'} Controls, filter, sound, colors and menu visibility match the engine preview at export time. Fullscreen is also available in the web menu. Touch controls appear below the screen in portrait and over the screen in landscape, including in embedded players.\nBrowser saves belong to this game, browser and hosting origin. Storage restrictions can prevent persistence.\n\nitch.io: choose HTML Game, upload this ZIP and select it for browser play. Set the desktop embed size to 720 x 480 and enable Mobile Friendly in Embed options. On mobile, itch.io opens the game in fullscreen. All game resources are included and use relative paths.\n\nExported ROM is the last completed build. No automatic upload is performed.\n\nEmulatorJS: https://github.com/EmulatorJS/EmulatorJS (GPL-3.0; see licenses/ and emulatorjs/data/src/license.js).\nmGBA: https://github.com/EmulatorJS/mgba and https://github.com/mgba-emu/mgba (MPL-2.0; source and notices are provided by those repositories).\nCore build sources: https://github.com/EmulatorJS/build\n`);
    await zipWebDirectory(stage, options.destination);
  } finally { await fs.rm(stage, { recursive: true, force: true }); }
}
