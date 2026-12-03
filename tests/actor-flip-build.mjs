import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ResourceBuilder } from '../dist/main/utils/builders/ResourceBuilder.js';
import { toRuntimeScripts } from '../dist/main/utils/types/RuntimeScript.js';
const ids = ['bb53c87d-7e23-4d29-94df-a29dc3826eb6', '1ebf1970-8147-439b-9b8b-c63a7e6a7a47', '624bd265-e382-479a-8f87-bb8c993c661b'];
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-flip-build-'));
try {
 fs.mkdirSync(path.join(temp, 'include')); fs.mkdirSync(path.join(temp, 'src'));
 const builder = new ResourceBuilder(temp, path.resolve('tools/butano/template'));
 const event = args => ({ id: ids[1], version: 1, command: 'EVENT_ACTOR_SET_FLIP', args });
 const emit = args => builder.processResourceObject({ _resourceType: 'scene', id: ids[0], backgrounds: [], script: [event(args)] }).headerContent.toString();
 assert.match(emit({}), /ActorFlipEventData[^\n]*= \{ "__PLAYER__", 1, 1 \}/);
 for(const [axis, number] of [['horizontal',1],['vertical',2],['both',3]]) for(const [operation, code] of [['disable',0],['enable',1],['toggle',2]]) {
  assert.match(emit({actorId:ids[2],axis,operation}),new RegExp(`"${ids[2]}", ${number}, ${code} \\}`));
 }
 for(const args of [{actorId:''},{axis:'diagonal'},{operation:'repeat'},{axis:1},{operation:true}]) assert.throws(()=>emit(args),/Invalid EVENT_ACTOR_SET_FLIP/);
 const [self] = toRuntimeScripts([event({actorId:'__SELF__'})],ids[2]);assert.equal(self.args.actorId,ids[2]);
 const menu=fs.readFileSync('src/renderer/frontend/src/components/events/SelectNewEvent.tsx','utf8');assert.match(menu,/EEvents\.ACTOR_SET_FLIP/);
 console.log('Flip build passed: defaults, nine axis/action combinations, typed ABI, malformed inputs, Self and picker registration.');
} finally {fs.rmSync(temp,{recursive:true,force:true});}
