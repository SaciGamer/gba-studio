import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ResourceBuilder } from '../dist/main/utils/builders/ResourceBuilder.js';
import {toRuntimeResource,validateRuntimeReferences}from'../dist/main/utils/types/RuntimeResources.js';
import {createRuntimeFeatureManifest}from'../dist/main/utils/builders/RuntimeFeatureManifest.js';
import {initialPlayerSpriteId}from'../dist/shared/playerSprite.js';
const sceneId='838e1e2a-86da-42b6-9285-c6e55a717560',spriteId='68ed6ffc-6ea3-4406-8fb6-9e5bb177f797';
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'gba-scene-player-build-'));
try{
 fs.mkdirSync(path.join(temp,'include'));fs.mkdirSync(path.join(temp,'src'));
 const builder=new ResourceBuilder(temp,path.resolve('tools/butano/template'));
 const scene=toRuntimeResource({_resourceType:'scene',id:sceneId,name:'Scene',width:240,height:160,playerSpriteId:spriteId,backgrounds:[],script:[]});
 assert.equal(scene.playerSpriteId,spriteId);
 const file=builder.processRuntimeResource(scene);assert.equal(file.jsonContent.playerSpriteId,spriteId);
 await builder.generateResourceRegistryClass([file],{projectName:'player',authorName:'',version:'1'});
 assert.match(fs.readFileSync(path.join(temp,'src/resource_registry.cpp'),'utf8'),new RegExp('"'+spriteId+'" \\}'));
 assert.throws(()=>validateRuntimeReferences([scene]),/missing sprite/);
 const manifest=createRuntimeFeatureManifest([scene,{_resourceType:'sprite',id:spriteId,animations:[]}]);assert.ok(manifest.modules.includes('physics'));
 assert.equal(initialPlayerSpriteId({}, {playerSpriteId:spriteId}),spriteId);
 assert.equal(initialPlayerSpriteId({playerSpriteId:sceneId},{playerSpriteId:spriteId}),sceneId);
 assert.equal(initialPlayerSpriteId({playerSpriteId:''},{playerSpriteId:spriteId}),spriteId);
 console.log('Scene player build: serialized override, typed registry, missing-reference validation, selective physics and global fallback passed.');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
