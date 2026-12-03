import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ResourceBuilder } from '../dist/main/utils/builders/ResourceBuilder.js';
import { toRuntimeResource } from '../dist/main/utils/types/RuntimeResources.js';
import { toRuntimeScripts } from '../dist/main/utils/types/RuntimeScript.js';
import { createRuntimeFeatureManifest, selectNativeRuntime } from '../dist/main/utils/builders/RuntimeFeatureManifest.js';
import { catalog } from './helpers/event-catalog.mjs';

const ids = ['9e02a02c-a54d-47a4-a197-0e136b4012ad', 'ba0f08f3-62b6-444f-a9cd-08d744eab7f4', '840c79db-5dfe-44e9-bc19-ed1f2a86de70'];
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-actor-fade-'));
try {
  fs.mkdirSync(path.join(directory, 'include'));
  const builder = new ResourceBuilder(directory, path.resolve('tools/butano/template'));
  const event = (command, args) => ({ id: ids[1], version: 1, command, args });
  const scene = script => ({ _resourceType: 'scene', id: ids[0], width:240,height:160,backgrounds: [], actors: [], triggers:[], script });
  const emit = (command, args) => builder.processResourceObject(scene([event(command, args)])).headerContent.toString();
  for (const command of ['EVENT_ACTOR_FADE_IN', 'EVENT_ACTOR_FADE_OUT']) {
    assert.equal(catalog.EVENT_CATALOG_BY_CODE[command].execution, 'blocking');
    assert.deepEqual(catalog.EVENT_DEFAULTS[command], {actorId:'__PLAYER__', durationFrames:60});
    const [defaults] = toRuntimeScripts([event(command, {})]);
    assert.deepEqual(defaults.args, {actorId:'__PLAYER__', durationFrames:60});
    assert.match(emit(command, defaults.args), /ActorFadeEventData .* = \{ "__PLAYER__", 60 \}/);
    assert.match(emit(command, defaults.args), new RegExp(`"${command}", &`));
    const [self] = toRuntimeScripts([event(command, {actorId:'__SELF__',durationFrames:12})], ids[2]);
    assert.equal(self.args.actorId, ids[2]);
    for (const args of [{actorId:'',durationFrames:60},{actorId:' ',durationFrames:60},{actorId:1,durationFrames:60},
      {actorId:'__PLAYER__',durationFrames:0},{actorId:'__PLAYER__',durationFrames:601},{actorId:'__PLAYER__',durationFrames:1.5}])
      assert.throws(()=>emit(command,args), /Invalid|integer/);
    assert.match(emit(command, {actorId:'__PLAYER__',durationFrames:{kind:'variable',variableId:ids[2]}}), /offsetof\(ActorFadeEventData, duration_frames\)/);
    const manifest = createRuntimeFeatureManifest([toRuntimeResource(scene([event(command,defaults.args)]))]);
    assert.ok(manifest.modules.includes('sprite-effects') && manifest.modules.includes('actors'));
  }
  for (const command of ['EVENT_BACKGROUND_FADE_IN', 'EVENT_BACKGROUND_FADE_OUT']) {
    assert.equal(catalog.EVENT_CATALOG_BY_CODE[command].execution, 'blocking');
    const [defaults] = toRuntimeScripts([event(command, {})]);
    assert.deepEqual(defaults.args, { layerId: 0, durationFrames: 60 });
    assert.match(emit(command, defaults.args), /BackgroundFadeEventData .* = \{ 0, 60 \}/);
    assert.match(emit(command, { layerId: 3, durationFrames: 24 }), /BackgroundFadeEventData .* = \{ 3, 24 \}/);
    assert.match(emit(command, { layerId: 1, durationFrames: { kind: 'variable', variableId: ids[2] } }),
      /offsetof\(BackgroundFadeEventData, duration_frames\)/);
    for (const args of [{ layerId: -1 }, { layerId: 4 }, { layerId: '2' }, { durationFrames: 0 }, { durationFrames: 601 }, { durationFrames: 1.5 }]) {
      assert.throws(() => emit(command, { ...defaults.args, ...args }), /Invalid|integer/);
    }
    const manifest = createRuntimeFeatureManifest([toRuntimeResource(scene([event(command, defaults.args)]))]);
    assert.ok(manifest.modules.includes('background-fade'));
    assert.ok(!manifest.modules.includes('sprite-effects'));
    assert.match(selectNativeRuntime(manifest).featureHeader, /GBA_STUDIO_FEATURE_BACKGROUND_FADE 1/);
  }
  const nested = builder.processResourceObject(scene([{
    id:'152d0eab-0109-4e38-a6ce-5e2649003e75',version:1,command:'EVENT_IF',
    args:{left:{kind:'literal',type:'boolean',value:true},operator:'==',right:{kind:'literal',type:'boolean',value:true}},children:{
      then:[{id:'838cc4f0-7fa3-461d-b4bf-ce2ab736f340',version:1,command:'EVENT_FOR',args:{variableId:ids[2],start:0,end:2,step:1},children:{then:[
        {id:'4201663d-a0be-4b50-a233-6b052184db71',version:1,command:'EVENT_BACKGROUND_FADE_OUT',args:{layerId:0,durationFrames:2}},
        {id:'edbb602e-32e1-40ea-a772-8b92e52a046a',version:1,command:'EVENT_ACTOR_FADE_OUT',args:{actorId:'__PLAYER__',durationFrames:2}},
        {id:'98f7d479-4d04-4ad1-9c02-2ce628827e1a',version:1,command:'EVENT_CONTINUE',args:{}}
      ]}}],
      else:[{id:'6d215f3e-72a1-4a4a-a0e6-80658ac84f5c',version:1,command:'EVENT_ACTOR_FADE_IN',args:{actorId:'__PLAYER__',durationFrames:2}}]
    }
  }])).headerContent.toString();
  assert.match(nested, /"EVENT_BACKGROUND_FADE_OUT", &/);
  assert.match(nested, /"EVENT_ACTOR_FADE_OUT", &/);
  assert.match(nested, /"EVENT_ACTOR_FADE_IN", &/);
  assert.match(nested, /"EVENT_CONTINUE"/);
  console.log('Actor and background fades: blocking schema 1, defaults, typed ABI, frame duration, validation and native features passed.');
} finally { fs.rmSync(directory,{recursive:true,force:true}); }
