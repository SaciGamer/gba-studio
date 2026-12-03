import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-incomplete-save-'));
globalThis.saveFixture = { sandbox: path.join(temporary, 'working'), original: path.join(temporary, 'original'), saved:false, messages:[], titles:[] };
const mocks = {
  '@/main': 'export const directoryPathProject=globalThis.saveFixture.sandbox;export const originalProjectDirectory=globalThis.saveFixture.original;export const windows={main:{setTitle:(title)=>globalThis.saveFixture.titles.push(title),webContents:{send:(...args)=>globalThis.saveFixture.messages.push(args)}}};',
  '@/controllers/SettingsController': 'export const SettingsController={getInstance:()=>({setIsSaved:(value)=>globalThis.saveFixture.saved=value,isSaved:()=>globalThis.saveFixture.saved})};',
  '@/handlers/preferenceHandlers': 'export const getPreferences=()=>({});export const updatePreferences=()=>{};',
  '@/states/tempProjectState': 'export const setCurrentActiveSandboxDirectory=()=>{};',
  '@/mainI18n': 'export const formatMainWindowTitle=(_base,_project,saved,saving)=>saving?"Saving":saved?"Saved":"Modified";',
};
try {
  const bundle=await build({entryPoints:['src/main/services/saveSettingsService.ts'],bundle:true,write:false,platform:'node',format:'esm',alias:{'@':path.resolve('src/main')},plugins:[{name:'fixture',setup(b){b.onResolve({filter:/^@\//},a=>a.path in mocks?{path:a.path,namespace:'fixture'}:undefined);b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path],loader:'js'}));}}]});
  const {saveChanges,requestSaveChanges,responseSaveChanges,waitForSaveComplete,isProjectSavePending}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
  const {sandbox,original}=globalThis.saveFixture;
  fs.mkdirSync(sandbox,{recursive:true});fs.mkdirSync(original,{recursive:true});
  const scene={_resourceType:'scene',id:'51c55ae3-261e-4c9c-98d4-911576751d50',name:'Scene'};
  const preserved=new Map([
    ['Miauween.gbaproj',JSON.stringify({_resourceType:'project',id:'a8ef0ba8-e9d4-4ea4-81ce-daf174d7df4f',name:'Miauween'})],
    ['project/scenes/scene/scene.gbasres',JSON.stringify(scene)],
    ['project/scripts.gbasres','{"scripts":[]}'],['project/settings.gbasres','{"moveSpeed":2}'],
    ['notes.txt','user notes'],['assets/sprites/original.png','original image bytes'],
  ]);
  for(const [relative,content]of preserved){const file=path.join(original,relative);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);}
  const sprite={_resourceType:'sprite',id:'1b6f06b9-e7c0-4184-9e50-d3c39b4d7c2f',name:'Hero',filename:'hero.png',playerAnimations:[],playerAnimationStates:[]};
  assert.equal(saveChanges([[sprite],{_resourceType:'setting-utils'}],{persistToOriginal:true,source:'close'}),true);
  for(const [relative,content]of preserved)assert.equal(fs.readFileSync(path.join(original,relative),'utf8'),content,`A partial close/save must preserve ${relative}`);
  assert.equal(saveChanges([[{...scene,_deleted:true}],{_resourceType:'setting-utils'}],{persistToOriginal:true}),true);
  assert.equal(fs.existsSync(path.join(original,'project/scenes/scene/scene.gbasres')),false,'Explicit deletion still applies to its matching resource ID');
  assert.equal(fs.readFileSync(path.join(original,'Miauween.gbaproj'),'utf8'),preserved.get('Miauween.gbaproj'));
  const { titles, messages } = globalThis.saveFixture;
  globalThis.saveFixture.saved = false;
  requestSaveChanges({source:'build',persistToOriginal:false,markAsSaved:false});
  const previewComplete = waitForSaveComplete();
  assert.equal(responseSaveChanges([{_resourceType:'settings',moveSpeed:5}]),true);
  await previewComplete;
  assert.equal(JSON.parse(fs.readFileSync(path.join(sandbox,'project/settings.gbasres'))).moveSpeed,5);
  assert.equal(fs.readFileSync(path.join(original,'project/settings.gbasres'),'utf8'),preserved.get('project/settings.gbasres'));
  assert.equal(globalThis.saveFixture.saved,false);
  assert.ok(titles.every(title => title !== 'Saving'),'Preview preparation must not show Saving');
  messages.length = 0;
  requestSaveChanges({source:'build',persistToOriginal:false,markAsSaved:false});
  requestSaveChanges({source:'close',persistToOriginal:true});
  requestSaveChanges({source:'build',persistToOriginal:false,markAsSaved:false});
  assert.equal(titles.at(-1),'Saving','An explicit save during a build must show Saving');
  assert.equal(globalThis.saveFixture.messages.length,1,'Overlapping saves share the pending renderer request');
  assert.equal(isProjectSavePending(),true);
  let completion=waitForSaveComplete();
  assert.equal(responseSaveChanges([{_resourceType:'settings',moveSpeed:7}]),true);
  await completion;
  assert.equal(JSON.parse(fs.readFileSync(path.join(original,'project/settings.gbasres'))).moveSpeed,7,'A build request cannot downgrade pending close persistence');
  assert.equal(isProjectSavePending(),false);
  assert.equal(globalThis.saveFixture.saved,true);
  const rename=fs.renameSync;
  const logError=console.error;
  console.error=()=>{}; // Expected disk failure; avoid printing a bundled data URL stack.
  fs.renameSync=(source,target)=>{if(target===path.join(original,'project/settings.gbasres'))throw new Error('Simulated disk failure');return rename(source,target);};
  try {
    requestSaveChanges({source:'close',persistToOriginal:true});
    completion=waitForSaveComplete();
    const rejected=assert.rejects(completion,/Save failed/);
    assert.equal(responseSaveChanges([{_resourceType:'settings',moveSpeed:9}]),false);
    await rejected;
    assert.equal(globalThis.saveFixture.saved,false,'A failed close/save remains unsaved');
    assert.equal(isProjectSavePending(),false,'Failure releases save processing state for retry');
    assert.equal(JSON.parse(fs.readFileSync(path.join(original,'project/settings.gbasres'))).moveSpeed,7);
  } finally {fs.renameSync=rename;console.error=logError;}
  requestSaveChanges({source:'close',persistToOriginal:true});
  completion=waitForSaveComplete();
  assert.equal(responseSaveChanges([{_resourceType:'settings',moveSpeed:9}]),true);
  await completion;
  assert.equal(JSON.parse(fs.readFileSync(path.join(original,'project/settings.gbasres'))).moveSpeed,9,'Retry commits after the disk becomes writable');
  const setTimer=globalThis.setTimeout;
  let expire;
  globalThis.setTimeout=(callback)=>{expire=callback;return {unref(){}};};
  try {requestSaveChanges({source:'close',persistToOriginal:true});}
  finally {globalThis.setTimeout=setTimer;}
  const expiredId=globalThis.saveFixture.messages.at(-1)[1].requestId;
  expire();
  assert.equal(isProjectSavePending(),false,'A renderer timeout releases the save queue');
  assert.equal(globalThis.saveFixture.saved,false);
  requestSaveChanges({source:'close',persistToOriginal:true});
  const currentId=globalThis.saveFixture.messages.at(-1)[1].requestId;
  assert.equal(responseSaveChanges([{_resourceType:'settings',moveSpeed:99}],expiredId),false,'An expired renderer reply cannot overwrite the project');
  assert.equal(isProjectSavePending(),true,'An expired reply cannot complete a newer save');
  completion=waitForSaveComplete();
  assert.equal(responseSaveChanges([{_resourceType:'settings',moveSpeed:10}],currentId),true);
  await completion;
  assert.equal(JSON.parse(fs.readFileSync(path.join(original,'project/settings.gbasres'))).moveSpeed,10);
  console.log('Incomplete sandbox save: closing with sprite-only payload preserves the project entrypoint, scenes, collections, settings, assets and user files; explicit ID deletion still works.');
} finally {
  delete globalThis.saveFixture;
  assert.equal(path.dirname(path.resolve(temporary)),path.resolve(os.tmpdir()));assert.ok(path.basename(temporary).startsWith('gba-incomplete-save-'));
  fs.rmSync(temporary,{recursive:true,force:true});
}
