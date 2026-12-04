import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const source = fs.readFileSync('tools/butano/template/src/graphics_manager.cpp', 'utf8').replaceAll('\r\n', '\n');
const start = source.indexOf('bool GraphicsManager::move_actor(');
assert.ok(start >= 0);
const method = source.slice(start, source.indexOf('\n}\n', start) + 2);
const directStart = source.indexOf('bool GraphicsManager::set_actor_position(');
const directMethod = source.slice(directStart, source.indexOf('\n}\n', directStart) + 2);
const groupStart = source.indexOf('void GraphicsManager::set_sprite_group_position(');
const groupMethod = source.slice(groupStart, source.indexOf('\n}\n', groupStart) + 2);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-actor-teleport-'));
try {
  const cpp = `#include <cassert>
#include <optional>
#include <string>
#include <algorithm>
#include <cstring>
#include "actor_flip.h"
namespace bn { template<int N> using string=std::string; using std::max; }
struct Sprites { int frame_width=16,frame_height=16,canvas_origin_x=8,canvas_origin_y=8,collision_x=-4,collision_y=-4,collision_width=8,collision_height=8,composite_columns=1,composite_rows=1; };
struct SceneActor { const char* sprite_id=nullptr; };
const Sprites* get_sprite_by_id(const std::string&){return nullptr;}
struct SceneCollision { int x,y,width,height; const char* side; };
struct Scenes { int scene_width=256,scene_height=256; const SceneCollision* collisions=nullptr; int collisions_count=0; };
struct Sprite { int x=0,y=0,writes=0; void set_position(int nx,int ny){x=nx;y=ny;++writes;} };
namespace actor_motion { bool same_text(const char*a,const char*b){return a&&b&&!strcmp(a,b);} bool clamp_destination(const Scenes&,const Sprites&,int x,int y){return x>=0&&y>=0&&x<256&&y<256;} }
class GraphicsManager { public:
 ActorFlipState sprite_flip_states[2];
 int player_slot=0,sprite_count=1,actor_count=0,camera_x=0,camera_y=0,player_world_x=24,player_world_y=120;
 int player_vertical_velocity_q8=-1280,player_vertical_remainder_q8=96,player_ignored_platform_index=3;
 bool player_grounded=false,player_drop_through_active=false;
 const Scenes* currentScene=nullptr; const Sprites* sprite_resources[2]{};
 std::optional<Sprite> sprites[2]{Sprite{}};
 const char* actor_ids[1]{}; int actor_slots[1]{},actor_world_x[1]{},actor_world_y[1]{};
 struct Residence{const SceneActor*definition;bool enabled;int x,y;};Residence* actor_residence(const char*){return nullptr;}
 struct State{int x=0,y=0;}actor_physics_state[1];
 bool set_actor_position(const char*,int,int);
 bool move_actor(const char*,int,int);
 void set_sprite_group_position(int,int,int);
};
${groupMethod}
${method}
${directMethod}
int main(){Scenes scene;Sprites player;GraphicsManager manager;manager.currentScene=&scene;manager.sprite_resources[0]=&player;
 assert(manager.move_actor("__PLAYER__",80,64));
 assert(manager.player_world_x==80&&manager.player_world_y==64);
 assert(manager.player_vertical_velocity_q8==-1280&&manager.player_vertical_remainder_q8==96);
 assert(!manager.player_grounded&&manager.player_ignored_platform_index==-1&&!manager.player_drop_through_active);
 assert(manager.sprites[0]->x==80-120&&manager.sprites[0]->y==64-80);
manager.sprite_count=2;manager.actor_count=1;manager.actor_ids[0]="d1cdbe04-2b9e-4fd4-8b4f-ff720e8745c3";manager.actor_slots[0]=1;manager.sprites[1]=Sprite{};manager.sprite_resources[1]=&player;
const SceneCollision solid{0,0,256,256,"solid"};scene.collisions=&solid;scene.collisions_count=1;
assert(!manager.move_actor(manager.actor_ids[0],80,80));
assert(manager.set_actor_position(manager.actor_ids[0],80,80));assert(manager.actor_world_x[0]==80&&manager.actor_physics_state[0].x==80);
const int writes=manager.sprites[1]->writes;assert(manager.set_actor_position(manager.actor_ids[0],80,80));assert(manager.sprites[1]->writes==writes);
assert(!manager.set_actor_position("missing",80,80));
}`;
  const file = path.join(temp, 'test.cpp'), exe = path.join(temp, 'test.exe');
  fs.writeFileSync(file, cpp);
  const build = spawnSync(process.env.CXX || 'g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', '-I', 'tools/butano/template/include', file, '-o', exe], { encoding: 'utf8', windowsHide: true });
  assert.equal(build.status, 0, build.stdout + build.stderr);
  const run = spawnSync(exe, [], { encoding: 'utf8', windowsHide: true });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  console.log('Immediate player teleport preserves airborne vertical velocity and gravity remainder.');
} finally {
  assert.ok(path.resolve(temp).startsWith(path.resolve(os.tmpdir()) + path.sep));
  fs.rmSync(temp, { recursive: true, force: true });
}
