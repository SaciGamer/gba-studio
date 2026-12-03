import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const source = fs.readFileSync('tools/butano/template/src/graphics_manager.cpp', 'utf8').replaceAll('\r\n', '\n');
const method = signature => { const a = source.indexOf(signature); assert.ok(a >= 0); return source.slice(a, source.indexOf('\n}\n', a) + 2); };
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-flip-native-'));
try {
 const cpp = `
#include <cassert>
#include <optional>
#include <string>
#include <cstring>
#include <algorithm>
#include "actor_flip.h"
namespace bn {using std::max;}
namespace actor_motion {bool same_text(const char* a,const char* b){return a&&b&&!strcmp(a,b);}}
struct ActorFlipEventData {const char* actor_id;int axis,operation;};
struct Sprite {bool h=false,v=false;int x=0,y=0;void set_horizontal_flip(bool b){h=b;}void set_vertical_flip(bool b){v=b;}void set_position(int a,int b){x=a;y=b;}};
struct Sprites {int composite_columns=2,composite_rows=2,frame_width=8,frame_height=8,canvas_origin_x=8,canvas_origin_y=8;};
struct GraphicsManager {
 int player_slot=0,sprite_count=8,actor_count=1,camera_x=0,camera_y=0,player_world_x=40,player_world_y=50;
 int actor_slots[1]={4},actor_world_x[1]={90},actor_world_y[1]={100};
 std::string actor_ids[1]={"bfe098a7-885b-4222-90fd-57e88efc7e78"};
 struct Residence {bool flip_horizontal=false,flip_vertical=false;}residence,pending;
 Residence* actor_residence(const char* id){if(actor_ids[0]==id)return &residence;return id&&std::string(id)=="8726157b-bc62-4140-a589-369480de4d6a"?&pending:nullptr;}
 ActorFlipState sprite_flip_states[8];std::optional<Sprite> sprites[8];const Sprites* sprite_resources[8];
 int sprite_group_parts(int)const;void set_sprite_group_position(int,int,int);void apply_sprite_group_flip(int);void set_sprite_group_animation_flip(int,bool);bool set_actor_flip(const ActorFlipEventData&);
};
${method('int GraphicsManager::sprite_group_parts(')}
${method('void GraphicsManager::set_sprite_group_position(')}
${method('void GraphicsManager::apply_sprite_group_flip(')}
${method('void GraphicsManager::set_sprite_group_animation_flip(')}
${method('bool GraphicsManager::set_actor_flip(')}
int main(){
 GraphicsManager g;Sprites resource;for(int i=0;i<8;++i){g.sprites[i]=Sprite{};g.sprite_resources[i]=&resource;}
 g.set_sprite_group_position(0,40,50);g.set_sprite_group_position(4,90,100);
 const int x0=g.sprites[0]->x,y0=g.sprites[0]->y,x3=g.sprites[3]->x,y3=g.sprites[3]->y;
 assert(g.set_actor_flip({"__PLAYER__",2,1}));
 assert(g.player_world_x==40&&g.player_world_y==50);
 assert(g.sprites[0]->x==x0&&g.sprites[0]->y==y3&&g.sprites[2]->y==y0);
 for(int i=0;i<4;++i)assert(g.sprites[i]->v&&!g.sprites[i]->h);
 g.set_sprite_group_animation_flip(0,true);for(int i=0;i<4;++i)assert(g.sprites[i]->v&&g.sprites[i]->h);
 assert(g.set_actor_flip({"__PLAYER__",1,1}));for(int i=0;i<4;++i)assert(!g.sprites[i]->h&&g.sprites[i]->v);
 g.set_sprite_group_animation_flip(0,false);assert(g.sprites[0]->h&&g.sprites[0]->x==x3);
 assert(g.set_actor_flip({"__PLAYER__",3,2}));for(int i=0;i<4;++i)assert(!g.sprites[i]->v&&!g.sprites[i]->h);
 assert(g.sprites[0]->x==x0&&g.sprites[0]->y==y0);
 assert(g.set_actor_flip({g.actor_ids[0].c_str(),3,1}));assert(g.residence.flip_horizontal&&g.residence.flip_vertical);
 for(int i=4;i<8;++i)assert(g.sprites[i]->h&&g.sprites[i]->v);
 assert(g.set_actor_flip({g.actor_ids[0].c_str(),2,0}));assert(g.residence.flip_horizontal&&!g.residence.flip_vertical);
 assert(g.set_actor_flip({"8726157b-bc62-4140-a589-369480de4d6a",2,1}));assert(g.pending.flip_vertical);
 for(auto data:{ActorFlipEventData{nullptr,1,1},{"missing",1,1},{"__PLAYER__",0,1},{"__PLAYER__",4,1},{"__PLAYER__",1,-1},{"__PLAYER__",1,3}})assert(!g.set_actor_flip(data));
 // Repeated Enable/Disable is idempotent; Toggle changes only the selected axis.
 for(int i=0;i<500;++i){assert(g.set_actor_flip({"__PLAYER__",2,1}));assert(g.sprites[0]->v);}
 g.set_sprite_group_animation_flip(0,true);assert(g.sprites[0]->h&&g.sprites[0]->v);
 assert(g.set_actor_flip({"__PLAYER__",2,0}));assert(g.sprites[0]->h&&!g.sprites[0]->v);
}
`;
 const file = path.join(temp, 'test.cpp'), exe = path.join(temp, 'test.exe');fs.writeFileSync(file, cpp);
 const build = spawnSync(process.env.CXX || 'g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', '-I', 'tools/butano/template/include', file, '-o', exe], { encoding: 'utf8', windowsHide: true });
 assert.equal(build.status, 0, build.error?.message ?? build.stdout + build.stderr);
 const run = spawnSync(exe, [], { encoding: 'utf8', windowsHide: true });assert.equal(run.status, 0, run.stdout + run.stderr);
 console.log('Actor flip native passed: X/Y/both, toggle, animation overlay, fixed actor coordinates, full 2x2 canvas reflection, pending spawns and invalid inputs.');
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
