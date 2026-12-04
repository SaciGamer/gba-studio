import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ResourceBuilder } from '../dist/main/utils/builders/ResourceBuilder.js';
import { toRuntimeScripts } from '../dist/main/utils/types/RuntimeScript.js';
import { toRuntimeResource, validateRuntimeReferences } from '../dist/main/utils/types/RuntimeResources.js';
import { catalog } from './helpers/event-catalog.mjs';
const ids = ['c56fe56d-36d6-4c05-876e-75460f979603','dcbe771a-7268-47b6-af84-0ace56a6df29','6b521693-e97b-4dd0-8524-6989e219240f'];
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-sprite-change-'));
try {
  fs.mkdirSync(path.join(temp,'include'));
  const builder = new ResourceBuilder(temp,path.resolve('tools/butano/template'));
  const event = args => ({id:ids[1],version:1,command:'EVENT_ACTOR_CHANGE_SPRITE',args});
  const scene = args => ({_resourceType:'scene',id:ids[0],width:240,height:160,backgrounds:[],script:[event(args)]});
  const emit = args => builder.processResourceObject(scene(args)).headerContent.toString();
  assert.deepEqual(catalog.EVENT_DEFAULTS.EVENT_ACTOR_CHANGE_SPRITE,{actorId:'',spriteId:''});
  assert.equal(catalog.EVENT_CATALOG_BY_CODE.EVENT_ACTOR_CHANGE_SPRITE.version,1);
  for(const actorId of ['__PLAYER__','__SELF__',ids[2]]) {
    const header=emit({actorId,spriteId:ids[2]});
    assert.match(header,/ActorChangeSpriteEventData/);
    assert.match(header,/"EVENT_ACTOR_CHANGE_SPRITE", &/);
    const cpp=path.join(temp,'test.cpp');fs.writeFileSync(cpp,header+'\nint main(){return 0;}');
    const run=spawnSync(process.env.CXX||'g++',['-std=c++17','-Wall','-Wextra','-Werror','-I','tests/native/support','-I','tests/native/scheduler','-I','tools/butano/template/include',cpp,'-o',path.join(temp,'test.exe')],{encoding:'utf8',windowsHide:true});
    assert.equal(run.status,0,run.stdout+run.stderr);
  }
  for(const args of [{},{actorId:'__PLAYER__'},{spriteId:ids[2]},{actorId:'__PLAYER__',spriteId:''},{actorId:'__PLAYER__',spriteId:3}]) assert.throws(()=>emit(args));
  assert.equal(toRuntimeScripts([event({actorId:'__SELF__',spriteId:ids[2]})],ids[0])[0].args.actorId,ids[0]);
  assert.throws(()=>validateRuntimeReferences([toRuntimeResource(scene({actorId:'__PLAYER__',spriteId:ids[2]}))]),/missing sprite/);
  console.log('Change Actor Sprite: schema 1, defaults, typed C++ ABI, player/actor/Self, malformed payloads and missing resources passed.');
} finally { fs.rmSync(temp,{recursive:true,force:true}); }
