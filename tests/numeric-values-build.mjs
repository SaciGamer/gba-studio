import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync}from'node:child_process';import {pathToFileURL}from'node:url';
import {catalog}from'./helpers/event-catalog.mjs';
const root=path.resolve('.');const {default:ResourceBuilder}=await import(pathToFileURL(path.join(root,'dist/main/utils/builders/ResourceBuilder.js')));
const {NUMERIC_EVENT_FIELDS}=await import(pathToFileURL(path.join(root,'dist/shared/numericEventFields.js')));
const {prepareTransitionMasks}=await import(pathToFileURL(path.join(root,'dist/main/utils/builders/TransitionMasks.js')));
const {listTransitionPresets,resolveTransitionPresetPreview,transitionPresetPath}=await import(pathToFileURL(path.join(root,'dist/main/services/transitionPresetAssets.js')));
const number=value=>({kind:'number',value});const expression={kind:'expression',operation:'add',left:{kind:'variable',variableId:'source'},right:number(1)};
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'gba-numeric-build-'));fs.mkdirSync(path.join(temp,'include'));fs.mkdirSync(path.join(temp,'src'));const headers=[];
const originalLog=console.log;console.log=(...args)=>{if(!String(args[0]).startsWith('..: Generated in-memory'))originalLog(...args);};
try{const builder=new ResourceBuilder(temp,path.resolve('tools/butano/template'));let count=0;
 const actorMove=args=>builder.processResourceObject({_resourceType:'scene',id:'actor-units',backgrounds:[],script:[{id:'move',command:'EVENT_MOVE_ACTOR',args:{actorId:'__PLAYER__',...args}}]}).headerContent.toString();
 assert.match(actorMove({x:3,y:5,xUnit:'tiles',yUnit:'pixels'}),/ActorMoveEventData[^\n]*"__PLAYER__", 48, 5/);
 assert.match(actorMove({x:3,y:5}),/ActorMoveEventData[^\n]*"__PLAYER__", 3, 5/,'legacy events remain pixels');
 assert.match(actorMove({x:{type:'number',value:48},y:{kind:'literal',type:'number',value:80},xUnit:'pixels',yUnit:'pixels'}),/ActorMoveEventData[^\n]*"__PLAYER__", 48, 80/,'legacy numeric inputs keep their coordinates in pixel mode');
 assert.match(actorMove({x:number(3),y:5,xUnit:'tiles'}),/ActorMoveEventData[^\n]*"__PLAYER__", 48, 5/);
 const dynamicActor=actorMove({x:expression,y:5,xUnit:'tiles'});assert.match(dynamicActor,/op_number, 16/);assert.match(dynamicActor,/op_multiply/);headers.push(dynamicActor);
 const {toRuntimeScripts}=await import(pathToFileURL(path.join(root,'dist/main/utils/types/RuntimeScript.js')));
 const door={id:'door'};
 const doorMove=toRuntimeScripts([{id:'move',command:'EVENT_MOVE_ACTOR',args:{actorId:'__PLAYER__',x:{kind:'property',actorId:'__SELF__',property:'x'},y:{kind:'property',actorId:'__SELF__',property:'y'},xUnit:'tiles',yUnit:'tiles'}}],door.id)[0];
 assert.equal(doorMove.args.actorId,'__PLAYER__');
 assert.deepEqual(doorMove.args.x,{kind:'property',actorId:door.id,property:'x'});
 const {numericCoordinateInstructions}=await import(pathToFileURL(path.join(root,'dist/shared/numericValues.js')));
 const doorY=numericCoordinateInstructions(doorMove.args.y,doorMove.args.yUnit==='tiles'?16:1);
 assert.deepEqual(doorY,[{operation:'property',reference:door.id,argument:1}]);
 const doorHeader=actorMove(doorMove.args);assert.doesNotMatch(doorHeader,/op_multiply/);headers.push(doorHeader);
 for(const [property,unit,argument,multiply] of [['xPixels','pixels',7,false],['xPixels','tiles',7,false],['xTiles','pixels',5,true],['xTiles','tiles',5,true]]) {
  const header=actorMove({x:{kind:'property',actorId:'door',property},y:0,xUnit:unit});
  assert.match(header,new RegExp('op_property, 0, "door", '+argument));
  assert.equal(header.includes('op_multiply'),multiply,'Property units remain independent of destination units');headers.push(header);
 }
 // The same actor position stays the same destination after switching units.
 for(const [property,expected] of [['xPixels',240],['xTiles',240],['yPixels',172],['yTiles',160]]) {
  for(const scale of [1,16]) {
   const stack=[];
   for(const instruction of numericCoordinateInstructions({kind:'property',actorId:'door',property},scale)) {
    if(instruction.operation==='property') stack.push(({5:15,6:10,7:240,8:172})[instruction.argument]);
    else if(instruction.operation==='number') stack.push(instruction.value);
    else if(instruction.operation==='multiply') {const right=stack.pop();stack.push(stack.pop()*right);}
   }
   assert.deepEqual(stack,[expected]);
  }
 }
 assert.equal(catalog.EVENT_DEFAULTS.EVENT_MOVE_ACTOR.xUnit,'tiles');assert.equal(catalog.EVENT_DEFAULTS.EVENT_ACTOR_MOVE_TO.yUnit,'tiles');
 const fadeHeader = (command, speed) => builder.processResourceObject({
  _resourceType: 'scene', id: 'fade-speed', backgrounds: [], script: [{ id: 'fade', command, args: { speed } }],
 }).headerContent.toString();
 assert.match(fadeHeader('EVENT_FADE_IN', 0), /FadeEventData [^\n]+ = \{ 0 \};/);
 assert.match(fadeHeader('EVENT_FADE_IN', number(0)), /FadeEventData [^\n]+ = \{ 0 \};/);
 const fadeSource = { kind: 'variable', variableId: 'source' };
 assert.match(fadeHeader('EVENT_FADE_IN', fadeSource), /offsetof\(FadeEventData, speed\), &\w+, 0, 6/);
 assert.match(fadeHeader('EVENT_FADE_OUT', 0), /FadeEventData [^\n]+ = \{ 0 \};/);
 assert.match(fadeHeader('EVENT_FADE_OUT', fadeSource), /offsetof\(FadeEventData, speed\), &\w+, 0, 6/);
 assert.throws(() => fadeHeader('EVENT_FADE_IN', -1), /speed is below 0/);
 assert.throws(() => fadeHeader('EVENT_FADE_OUT', -1), /speed is below 0/);
 const changeSceneHeader = fadeSpeed => builder.processResourceObject({
  _resourceType: 'scene', id: 'f9e7cb76-c26b-4436-a7d7-03cf7bb3d120', backgrounds: [],
  script: [{ id: '91550bed-0f7c-493e-839b-cc84cd416f07', command: 'EVENT_CHANGE_SCENE', args: { sceneId: 'target', fadeSpeed } }],
 }).headerContent.toString();
 assert.match(changeSceneHeader(0), /SceneChangeEventData [^\n]+ = \{ "target", 0, 0, "right", 0 \};/);
 assert.match(changeSceneHeader(fadeSource), /offsetof\(SceneChangeEventData, fade_speed\), &\w+, 0, 6/);
 assert.throws(() => changeSceneHeader(-1), /fadeSpeed is below 0/);
 const pixels = new Uint8Array(240 * 160 * 4);
 for (let index = 0; index < 240 * 160; ++index) {
  const gray = Math.floor(index % 240 * 255 / 239);
  pixels.set([gray, gray, gray, 255], index * 4);
 }
 const maskEvent = { id: '91550bed-0f7c-493e-839b-cc84cd416f07', command: 'EVENT_FADE_IN', args: { speed: 2, transitionMask: 'slide.png' } };
 const maskResource = { _resourceType: 'scene', id: 'f9e7cb76-c26b-4436-a7d7-03cf7bb3d120', backgrounds: [], script: [maskEvent] };
 const maskOutput = path.join(temp, 'src', 'transition_masks.cpp');
 const images = { readTransitionPixels: async () => ({ width: 240, height: 160, rgba: pixels }) };
 builder.transitionMasks = await prepareTransitionMasks([maskResource], temp, maskOutput, images);
 assert.match(builder.processResourceObject(maskResource).headerContent.toString(), /FadeEventData [^\n]+ = \{ 2, &gba_transition_[a-f0-9]+ \};/);
 assert.match(fs.readFileSync(maskOutput, 'utf8'), /extern const TransitionMaskData gba_transition_/);
 for (let index = 0; index < 240 * 160; ++index) {
  const gray = Math.min(255, Math.abs(index % 240 - 120) * 2);
  pixels.set([gray, gray, gray, 255], index * 4);
 }
 maskResource.script = [{ ...maskEvent, args: { ...maskEvent.args, invertTransition: true } }];
 await prepareTransitionMasks([maskResource], temp, maskOutput, images);
 assert.match(fs.readFileSync(maskOutput, 'utf8'), /_rows, \w+_indices, true \};/);
 for (let index = 0; index < 240 * 160; ++index) {
  const gray = index % 2 ? 255 : 0;
  pixels.set([gray, gray, gray, 255], index * 4);
 }
 await prepareTransitionMasks([maskResource], temp, maskOutput, images);
 assert.match(fs.readFileSync(maskOutput, 'utf8'), /\{ nullptr, \w+_indices, false, \w+_tiles, \w+_maps \}/);
 pixels[1] = 127;
 await assert.rejects(() => prepareTransitionMasks([maskResource], temp, maskOutput, images), /slide\.png: Transition masks must use opaque grayscale pixels/);
 await prepareTransitionMasks([], temp, maskOutput, images);
 assert.equal(fs.existsSync(maskOutput), false);
 const presets = listTransitionPresets();
 assert.equal(presets.fileImages.length, 20);
 assert.equal(new Set(presets.fileImages).size, 20);
 const preset = 'persiana-horizontal-larga.png';
 const presetPath = transitionPresetPath(preset);
 assert.equal(transitionPresetPath('1.png'), presetPath);
 assert.equal(resolveTransitionPresetPreview(`${presets.localPath}/${preset}?revision=1`), presetPath);
 assert.equal(resolveTransitionPresetPreview(`local://${path.join(temp, preset)}`), undefined);
 for (let index = 0; index < 240 * 160; ++index) {
  const gray = Math.floor(index % 240 * 255 / 239);
  pixels.set([gray, gray, gray, 255], index * 4);
 }
 const presetReader = { readTransitionPixels: async filename => {
  assert.equal(filename, presetPath);
  return images.readTransitionPixels();
 } };
 maskResource.script = [{ ...maskEvent, args: { speed: 2, transitionMask: preset } }];
 builder.transitionMasks = await prepareTransitionMasks([maskResource], temp, maskOutput, presetReader);
 assert.match(builder.processResourceObject(maskResource).headerContent.toString(), /&gba_transition_[a-f0-9]+/);
 for(const[command,fields]of Object.entries(NUMERIC_EVENT_FIELDS))for(const[key,field]of Object.entries(fields)){
  const defaults={x:0,y:0,...structuredClone(catalog.EVENT_DEFAULTS[command]??{}),sceneId:'target',actorId:'__PLAYER__',uiId:'ui',variableId:'target',fadeSpeed:2,operator:'==',left:{kind:'literal',type:'number',value:0},right:{kind:'literal',type:'number',value:0}};
  if (command === 'EVENT_UI_SET_IMAGE') defaults.spriteId = 'e62c19d4-adb5-4008-84ee-4341f5f4b897';
  if (command === 'EVENT_UI_IMAGE_ANIMATION') defaults.action = 'speed';
  if (command === 'EVENT_EMOTE_ANIMATION') Object.assign(defaults, { action: 'speed', emoteId: 'fixture_emote' });
  if (command === 'EVENT_AVATAR_ANIMATION') Object.assign(defaults, { action: 'speed', avatarImage: 'fixture_avatar.bmp' });
  if (command === 'EVENT_WINDOW_EFFECT_ENABLE' && key.startsWith('deadZone')) defaults.followActor = true;
  defaults[key]=expression;
  const file=builder.processResourceObject({_resourceType:'scene',id:'numeric-case-'+count,backgrounds:[],script:[{id:'event-'+count,command,args:defaults}]});
  const header=file.headerContent.toString();assert.ok(header.includes(`offsetof(${field.payload}, ${field.member})`),command+'.'+key);assert.match(header,/NumericProgram/);assert.match(header,/NUMERIC_VALUES \}/);headers.push(header);count++;
  assert.equal(catalog.EVENT_CATALOG_BY_CODE[command].payload[key]?.numericValue,true,command+'.'+key+' must advertise variations');
 }
 const invalid=[{kind:'expression',operation:'unknown',left:number(0)},{kind:'expression',operation:'add',left:number(0)},{kind:'variable',variableId:''},{kind:'constant',constant:'__proto__'},{kind:'engine',field:'invalid'},number(1.5)];
 for(const x of invalid)assert.throws(()=>builder.processResourceObject({_resourceType:'scene',id:'invalid',backgrounds:[],script:[{id:'invalid',command:'EVENT_PAN_CAMERA',args:{x,y:0}}]}));
 const variables=builder.processResourceObject({_resourceType:'variables',variables:[{id:'source',type:'number',initialValue:20},{id:'flag',type:'boolean',initialValue:false},{id:'text',type:'string',initialValue:''}]});
 const referenceScene=x=>builder.processResourceObject({_resourceType:'scene',id:'references',name:'References',width:256,height:256,backgrounds:[],script:[{id:'pan',command:'EVENT_PAN_CAMERA',args:{x,y:0}}]});
 await assert.rejects(()=>builder.generateResourceRegistryClass([referenceScene({kind:'variable',variableId:'missing'}),variables],{projectName:'numeric'}),/missing or string variable/);
 await assert.rejects(()=>builder.generateResourceRegistryClass([referenceScene({kind:'variable',variableId:'text'}),variables],{projectName:'numeric'}),/missing or string variable/);
 await assert.rejects(()=>builder.generateResourceRegistryClass([referenceScene({kind:'property',actorId:'removed',property:'x'}),variables],{projectName:'numeric'}),/missing actor/);
 await builder.generateResourceRegistryClass([referenceScene(expression),variables],{projectName:'numeric'});
 assert.throws(()=>builder.processResourceObject({_resourceType:'scene',id:'unsupported',backgrounds:[],script:[{id:'invalid',command:'EVENT_INPUT_ENABLE',args:{group:expression}}]}));
 const source=path.join(temp,'test.cpp');fs.writeFileSync(source,headers.join('\n')+'\nint main(){return 0;}');
 const result=spawnSync(process.env.CXX||'g++',['-std=c++17','-Wall','-Wextra','-Werror','-I',path.join(root,'tests/native/support'),'-I',path.join(root,'tests/native/scheduler'),'-I',path.join(root,'tools/butano/template/include'),source,'-o',path.join(temp,'test.exe')],{encoding:'utf8',windowsHide:true});assert.equal(result.status,0,result.stdout+result.stderr);
 console.log(`Numeric value compiler passed: ${count} event fields, native offsets/layouts, catalog coverage, malformed values, unsupported fields and legacy defaults.`);
}finally{console.log=originalLog;fs.rmSync(temp,{recursive:true,force:true});}
