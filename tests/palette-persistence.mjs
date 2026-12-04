import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-deleted-entries-'));
globalThis.saveFixture = { sandbox: path.join(temporary, 'working'), original: path.join(temporary, 'original') };
const mocks = {
  '@/main': 'export const directoryPathProject=globalThis.saveFixture.sandbox; export const originalProjectDirectory=globalThis.saveFixture.original; export const windows={};',
  '@/controllers/SettingsController': 'export const SettingsController={getInstance:()=>({setIsSaved:()=>{},isSaved:()=>false})};',
  '@/handlers/preferenceHandlers': 'export const getPreferences=()=>({}); export const updatePreferences=()=>{};',
  '@/states/tempProjectState': 'export const setCurrentActiveSandboxDirectory=()=>{};',
  '@/mainI18n': 'export const formatMainWindowTitle=()=>"";',
};
try {
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `export {saveChanges} from './src/main/services/saveSettingsService'; export {loadSettings} from './src/main/services/loadSettingsService'; export * from './src/shared/projectCollectionEntries';` }, bundle: true, write: false, platform: 'node', format: 'esm', alias: { '@': path.resolve('src/main') }, plugins: [{ name: 'fixtures', setup(builder) {
    builder.onResolve({ filter: /^@\// }, args => args.path in mocks ? { path: args.path, namespace: 'fixture' } : undefined);
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: mocks[args.path], loader: 'js' }));
  } }] });
  const { saveChanges, loadSettings } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
  const {sandbox,original}=globalThis.saveFixture;
  for(const directory of [sandbox,original]) fs.mkdirSync(directory,{recursive:true});
  const palette=(id,name,color)=>({id,name,custom:true,colors:Array(16).fill(color),_resourceType:'palette'});
  const a=palette('961a9729-62b9-4a94-9313-8033a333c601','Ocean','#ff0000');
  const renamed={...a,name:'Night'};
  const b=palette('19ba2544-9529-4c7a-a9be-b95136612b8f','Forest','#00ff00');
  const c=palette('c32497e9-bc69-40a7-94a3-44d9041eccca','Untouched','#0000ff');
  const write=(directory,folder,value,time)=>{
    const file=path.join(directory,'project/palettes',folder,'palette.gbasres');fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,JSON.stringify(value));if(time)fs.utimesSync(file,time,time);
  };
  const read=directory=>{
    const root=path.join(directory,'project/palettes');if(!fs.existsSync(root))return [];
    return fs.readdirSync(root).flatMap(folder=>{const file=path.join(root,folder,'palette.gbasres');return fs.existsSync(file)?[JSON.parse(fs.readFileSync(file,'utf8'))]:[];});
  };
  const older=new Date(Date.now()-10000),newer=new Date();
  for(const directory of [sandbox,original]) {
    write(directory,'ocean',a,older);write(directory,'night',renamed,newer);
    write(directory,'forest',b,older);write(directory,'forest_1',b,newer);
  }
  const loaded=(await loadSettings(path.join(sandbox,'project.gbaproj'))).map(JSON.parse).filter(value=>value._resourceType==='palette');
  assert.equal(loaded.length,2);assert.equal(loaded.find(value=>value.id===a.id).name,'Night');
  const save=(palettes,deletedPaletteIds=[],persistToOriginal=true)=>saveChanges([
    {_resourceType:'palettes',palettes,deletedPaletteIds},{_resourceType:'setting-utils'}
  ],{persistToOriginal});
  assert.equal(save([renamed,b]),true);
  for(const directory of [sandbox,original])assert.equal(read(directory).length,2,'Rename copies must be cleaned in sandbox and original');
  // Two independent palettes may have the same name; identity must stay distinct.
  const collision={...renamed,name:'Forest'};
  assert.equal(save([collision,b]),true);
  for(const directory of [sandbox,original])assert.deepEqual(new Set(read(directory).map(value=>value.id)),new Set([a.id,b.id]));
  write(original,'unrelated-original-only',c);
  assert.equal(save([collision],[b.id],false),true);
  assert.ok(read(original).some(value=>value.id===b.id),'Sandbox-only save must not remove originals');
  assert.equal(save([collision],[b.id]),true);
  assert.equal(save([collision],[b.id]),true);
  for(const directory of [sandbox,original])assert.ok(!read(directory).some(value=>value.id===b.id));
  assert.ok(read(original).some(value=>value.id===c.id),'An incomplete sandbox never authorizes unrelated deletions');
  assert.equal(save([],[a.id,b.id]),true);
  assert.deepEqual(read(sandbox),[]);assert.deepEqual(read(original).map(value=>value.id),[c.id]);
  // Restoring an ID wins over an older deletion request (undo/import).
  assert.equal(save([a],[a.id,b.id]),true);
  assert.ok(read(original).some(value=>value.id===a.id));
  // Reopen from the persisted original, without any in-memory palette state.
  for(const entry of fs.readdirSync(sandbox)) {
    const target=path.resolve(sandbox,entry);assert.ok(target.startsWith(path.resolve(temporary)+path.sep));fs.rmSync(target,{recursive:true,force:true});
  }
  fs.cpSync(original,sandbox,{recursive:true});
  const reopened=(await loadSettings(path.join(sandbox,'project.gbaproj'))).map(JSON.parse).filter(value=>value._resourceType==='palette');
  assert.deepEqual(new Set(reopened.map(value=>value.id)),new Set([a.id,c.id]));
  console.log('Palette persistence: legacy duplicates, rename/name collision, explicit deletion, repeated saves, undo, sandbox isolation and real reload passed.');
}finally{
 delete globalThis.saveFixture;
 assert.ok(path.resolve(temporary).startsWith(path.resolve(os.tmpdir())+path.sep));
 assert.ok(path.basename(temporary).startsWith('gba-deleted-entries-'));
 fs.rmSync(temporary,{recursive:true,force:true});
}
