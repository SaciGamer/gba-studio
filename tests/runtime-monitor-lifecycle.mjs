import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';
import ts from 'typescript';

class Contents {
  destroyed = false;
  messages = [];
  isDestroyed() { return this.destroyed; }
  send(...message) {
    if (this.destroyed) throw new Error('Object has been destroyed');
    this.messages.push(message);
  }
}
class Window extends EventEmitter {
  static created = [];
  destroyed = false;
  webContents = new Contents();
  shown = 0;
  constructor() { super(); Window.created.push(this); }
  isDestroyed() { return this.destroyed; }
  isVisible() { if (this.destroyed) throw new Error('Object has been destroyed'); return true; }
  isMinimized() { return false; }
  restore() {}
  focus() {}
  show() { this.shown++; }
  setMenu() {}
  setMenuBarVisibility() {}
  loadURL() { return new Promise((resolve, reject) => { this.resolveLoad = resolve; this.rejectLoad = reject; }); }
  destroy() { this.webContents.destroyed = true; this.destroyed = true; this.emit('closed'); }
}
const errors = [];
const context = { exports: {}, require: name => { assert.equal(name, 'electron'); return { BrowserWindow: Window }; }, console: { warn: (...args) => errors.push(args) } };
const source = fs.readFileSync('src/main/managers/RuntimeMonitorWindow.ts', 'utf8');
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
const { RuntimeMonitorWindow } = context.exports;
const create = () => {
  const manager = new RuntimeMonitorWindow({ preloadPath: '', iconPath: '', rendererUrl: 'http://fixture' });
  const owner = new Window(); manager.attach(owner); manager.open(owner.webContents, 'Resources');
  return { manager, owner, monitor: Window.created.at(-1) };
};
{
  const { manager, owner, monitor } = create();
  // Electron can destroy the renderer before closing the child and owner windows.
  owner.webContents.destroyed = true;
  assert.doesNotThrow(() => monitor.destroy());
  assert.doesNotThrow(() => manager.open(owner.webContents, 'Resources'));
  assert.doesNotThrow(() => manager.publish(owner.webContents, '[GBAS_MONITOR:1]0;'));
  owner.destroy();
}
{
  const { manager, owner, monitor } = create();
  owner.destroyed = true;
  assert.doesNotThrow(() => monitor.emit('ready-to-show'));
  assert.equal(monitor.shown, 0);
  manager.close();
}
{
  const { manager, monitor } = create();
  monitor.webContents.destroyed = true;
  assert.doesNotThrow(() => manager.ready(monitor.webContents));
  manager.close();
}
{
  const { manager, monitor } = create();
  manager.close();
  monitor.rejectLoad(new Error('ERR_ABORTED'));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(errors, [], 'Expected navigation cancellation during teardown must be handled');
}
console.log('Resource Monitor lifecycle passed: destroyed owner renderer, late ready-to-show, destroyed monitor renderer and aborted load on close.');
