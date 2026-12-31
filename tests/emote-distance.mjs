import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ResourceBuilder } from '../dist/main/utils/builders/ResourceBuilder.js';
import { toRuntimeScripts } from '../dist/main/utils/types/RuntimeScript.js';
import { EVENT_DEFAULTS } from '../dist/shared/events/eventCatalog.js';
import { AssetBuilder } from '../dist/main/utils/builders/AssetBuilder.js';
import { encodeSpriteBmp } from '../dist/main/utils/builders/spriteCanvasPixels.js';

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-emote-distance-'));
try {
  fs.mkdirSync(path.join(temp, 'include'));
  const builder = new ResourceBuilder(temp, path.resolve('tools/butano/template'));
  const emit = args => builder.processResourceObject({ _resourceType: 'scene', id: 'emote', script: [
    { id: 'emote', command: 'EVENT_SHOW_EMOTE', args: { actorId: '__PLAYER__', emoteId: 'happy', ...args } },
  ] }).headerContent.toString();
  assert.equal(EVENT_DEFAULTS.EVENT_SHOW_EMOTE.distance, 12);
  assert.match(emit({}), /ShowEmoteEventData[^\n]+"happy", 12/);
  assert.match(emit({ distance: 30 }), /ShowEmoteEventData[^\n]+"happy", 30/);
  assert.match(emit({ distance: 0 }), /ShowEmoteEventData[^\n]+"happy", 0/);
  assert.match(emit({ size: '32', move: false, durationFrames: 90, fadeIn: true, fadeOut: true }), /"happy", 12, 32, false, 90, true, true/);
  assert.match(emit({ overrideDirection: true, direction: 'left' }), /"left" \}/);
  assert.doesNotMatch(emit({ overrideDirection: false, direction: 'left' }), /"left" \}/);
  assert.throws(() => emit({ size: '64' }));
  assert.throws(() => emit({ durationFrames: 0 }));
  for (const distance of [-1, 257, 1.5, '12']) assert.throws(() => emit({ distance }));
  const projected = toRuntimeScripts([{ id: 'emote', command: 'EVENT_SHOW_EMOTE', args: { actorId: '__PLAYER__', emoteId: 'happy', distance: 30 } }]);
  assert.equal(projected[0].args.distance, 30);
  const assetBuilder = new AssetBuilder(temp, temp);
  for (const size of [8, 16, 32]) {
    const bmp = path.join(temp, `emote_${size}.bmp`);
    fs.writeFileSync(bmp, encodeSpriteBmp(new Uint8Array(size * size * 4), size, size));
    await assetBuilder.createGraphicsJson(temp, bmp, 'emotes');
    assert.deepEqual(JSON.parse(fs.readFileSync(bmp.replace('.bmp', '.json'), 'utf8')), { type: 'sprite', height: size });
  }
  const invalidBitmap = path.join(temp, 'emote_rect.bmp');
  fs.writeFileSync(invalidBitmap, encodeSpriteBmp(new Uint8Array(16 * 8 * 4), 16, 8));
  await assert.rejects(assetBuilder.createGraphicsJson(temp, invalidBitmap, 'emotes'), /16x8/);
  const source = fs.readFileSync('tools/butano/template/src/graphics_manager.cpp', 'utf8');
  const extract = start => {
    const offset = source.indexOf(start);
    const open = source.indexOf('{', offset);
    let depth = 1, end = open + 1;
    while (depth) { if (source[end] === '{') depth++; if (source[end] === '}') depth--; end++; }
    return source.slice(offset, end);
  };
  fs.writeFileSync(path.join(temp, 'main.cpp'), `
#include <algorithm>
#include <array>
#include <optional>
#include <string>
#include <cassert>
namespace bn { template<int N> using string = std::string; }
struct Sprite { int x=0,y=0; bool flipped=false; int bg_priority=2; void set_horizontal_flip(bool flip){flipped=flip;} void set_bg_priority(int priority){bg_priority=priority;} void set_z_order(int){} void set_position(int a,int b){x=a;y=b;} };
struct Shape { int width() const { return 16; } int height() const { return 16; } };
struct Item { Shape shape_size() const { return {}; } };
${fs.readFileSync('tools/butano/template/include/runtime_name.h', 'utf8')}
struct SpriteAnimationDefinition { const char* state_id; const char* animation_id; const char* animation_type; const int* frames; int frames_count; bool flip_right_to_create_left_frames = true; const char* key() const { return animation_id; } };
struct Sprites { const char* graphics_name; const char* image_asset; int animation_speed; int idle_frame; const SpriteAnimationDefinition* animations; int animations_count; };
${fs.readFileSync('tools/butano/template/include/resource_types.h', 'utf8').match(/struct UiImageAnimationEventData \{[^}]+\};/)[0]}
${fs.readFileSync('tools/butano/template/include/resource_types.h', 'utf8').match(/^struct ShowEmoteEventData .*$/m)[0]}
${fs.readFileSync('tools/butano/template/include/sprite_animation_timing.h', 'utf8').replace(/^#include .*$/gm, '')}
const Sprites* get_animated_image_sprite(const char* name, bool) {
  static const int idle_frames[] = {1, 2};
  static const int blink_frames[] = {3, 4};
  static const SpriteAnimationDefinition animations[] = {{"default", "idle", "idle", idle_frames, 2}, {"alert", "blink", "custom", blink_frames, 2}};
  static const Sprites animated{"animated", "animated", 8, 0, animations, 2};
  static const SpriteAnimationDefinition directions[] = {{"default", "idle-right", "idle", idle_frames, 2}, {"default", "idle-down", "idle", blink_frames, 2}};
  static const Sprites directional{"directional", "directional", 8, 0, directions, 2};
  if(runtime_name_equal(name, "directional")) return &directional;
  return runtime_name_equal(name, "animated") ? &animated : nullptr;
}
struct GraphicsManager {
  struct EmoteAnimationState { bn::string<64> actor_id; std::optional<Sprite> sprite; int elapsed_frames=0; int distance=12; int duration_frames=36; bool move=true; bool fade_in=false; bool fade_out=false; bool occupied=false; sprite_animation::ImagePlayback playback; int displayed_frame=-1; };
  std::array<EmoteAnimationState,16> emote_animations;
  int player_slot=0,sprite_count=1,player_world_x=100,player_world_y=100,camera_x=0,camera_y=0,actor_count=1;
  std::array<std::optional<Sprite>,1> sprites{Sprite{}};
  std::array<bn::string<64>,1> actor_ids{"npc"};
  std::array<int,1> actor_world_x{80},actor_world_y{90};
  std::optional<Item> get_sprite_item_from_name(const bn::string<64>&){return Item{};}
  std::optional<Sprite> create_sprite(Item,int x,int y,int){return Sprite{x,y};}
  void remove_sprite(Sprite&){}
  void apply_scene_blend(){}
  const char* actor_facing(const char*) const { return "down"; }
  bool show_emote(const char*,const ShowEmoteEventData&);
  bool animate_emote(const char*,const UiImageAnimationEventData&);
  void sync_emote_frame(EmoteAnimationState& state){state.displayed_frame = state.playback.frame();}
  void update_emote_animations();
};
${extract('bool GraphicsManager::show_emote(')}
${extract('bool GraphicsManager::animate_emote(')}
${extract('void GraphicsManager::update_emote_animations()')}
int main(){
 GraphicsManager gm;
 assert(gm.show_emote("__PLAYER__", {nullptr, "happy"}));
 auto& state=gm.emote_animations[0]; assert(state.sprite->y==8);
 assert(state.sprite->bg_priority==0);
 assert(gm.show_emote("__PLAYER__", {nullptr, "happy", 30})); assert(state.sprite->y==-10);
 gm.player_world_y=120; gm.update_emote_animations(); assert(state.sprite->y==9);
 for(int i=1;i<8;i++)gm.update_emote_animations(); assert(state.sprite->y==2);
 assert(gm.show_emote("__PLAYER__", {nullptr, "happy", 0})); assert(state.sprite->y==40);
 assert(gm.show_emote("npc", {nullptr, "happy", 25})); assert(gm.emote_animations[1].sprite->y==-15);
 for(int i=0;i<36;i++)gm.update_emote_animations(); assert(!state.occupied);
 assert(!gm.show_emote("__PLAYER__", {nullptr, "happy", 12, 8}));
 assert(gm.show_emote("__PLAYER__", {nullptr, "happy", 12, 16, false, 3, true, true}));
 for(int i=0;i<2;i++) { gm.update_emote_animations(); assert(state.sprite->y==28); }
 gm.update_emote_animations(); assert(!state.occupied);
 assert(gm.show_emote("__PLAYER__", {nullptr, "animated"}));
 assert(state.displayed_frame == 1);
 gm.update_emote_animations(); assert(state.displayed_frame == 2);
 assert(gm.animate_emote("__PLAYER__", {"animated", "once", "alert", "blink", 8, 0, true}));
 assert(state.displayed_frame == 4);
 gm.update_emote_animations(); gm.update_emote_animations();
 assert(!state.playback.playing && state.displayed_frame == 3);
 assert(gm.show_emote("__PLAYER__", {nullptr, "directional"}));
 assert(state.displayed_frame == 3 && !state.sprite->flipped);
 assert(gm.show_emote("__PLAYER__", {nullptr, "directional", 12, 16, false, 36, false, false, "left"}));
 assert(state.displayed_frame == 1 && state.sprite->flipped);
 assert(gm.show_emote("__PLAYER__", {nullptr, "animated", 12, 16, false, 36, false, false, "left"}));
 assert(state.displayed_frame == 1 && !state.sprite->flipped);
 const UiImageAnimationEventData initial{nullptr, "once", "alert", "blink", 8, 0, true};
 assert(gm.show_emote("__PLAYER__", {nullptr, "animated", 12, 16, false, 36, false, false, nullptr, &initial}));
 assert(state.displayed_frame == 4 && !state.playback.loop);
}
`);
  const executable = path.join(temp, 'emote.exe');
  const build = spawnSync(process.env.CXX || 'g++', ['-std=c++17', path.join(temp, 'main.cpp'), '-o', executable], { encoding: 'utf8', windowsHide: true });
  assert.equal(build.status, 0, build.stderr);
  const run = spawnSync(executable, [], { encoding: 'utf8', windowsHide: true });
  assert.equal(run.status, 0, run.stderr);
  console.log('Emote distance passed: default, validation, runtime projection, actor following, hop and expiry.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
