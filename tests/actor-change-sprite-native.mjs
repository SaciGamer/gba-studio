import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const source=fs.readFileSync('tools/butano/template/src/graphics_manager.cpp','utf8').replaceAll('\r\n','\n');
const start=source.indexOf('bool GraphicsManager::change_actor_sprite(');
const method=source.slice(start,source.indexOf('\nbool GraphicsManager::set_actor_state(',start));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'gba-change-sprite-native-'));
try {
const cpp=`
#include <cassert>
#include <optional>
#include <string>
#include <cstring>
#include <iostream>
#define GBA_STUDIO_FEATURE_SPRITE_EFFECTS 0
#include "actor_flip.h"
namespace bn { template<int N> using string=std::string; using std::optional; }
namespace actor_motion { bool same_text(const char*a,const char*b){return a&&b&&std::strcmp(a,b)==0;} }
struct Sprites { const char* id; const char* graphics_name; int frame_width=16,frame_height=16,canvas_origin_x=0,canvas_origin_y=0,parts=1; const char* state; };
Sprites initial{"ac989454-190e-44c5-8446-017a6fa949a0","ac989454-190e-44c5-8446-017a6fa949a0",16,16,0,0,1,"1d52115c-6074-465e-83e0-c70b84b89c70"}, target{"18583c9a-35dd-469f-992c-13731bc118ba","18583c9a-35dd-469f-992c-13731bc118ba",32,16,8,4,2,"d09268bd-6526-479a-9b1a-6818c52ed3c4"};
struct Item {};
namespace bn { using sprite_item=Item; }
const Sprites* get_sprite_by_id(std::string id){return id=="18583c9a-35dd-469f-992c-13731bc118ba"?&target:id=="ac989454-190e-44c5-8446-017a6fa949a0"?&initial:nullptr;}
std::optional<Item> get_sprite_item_from_name(std::string){return Item{};}
struct Sprite {
 bool shown=true,blend=true;int priority=2,z=0;std::optional<int> affine;
 bool visible()const{return shown;} void set_visible(bool v){shown=v;}
 bool blending_enabled()const{return blend;}void set_blending_enabled(bool v){blend=v;}
 int bg_priority()const{return priority;}void set_bg_priority(int v){priority=v;}
 int z_order()const{return z;}void set_z_order(int v){z=v;}
 std::optional<int> affine_mat()const{return affine;}void set_affine_mat(int v){affine=v;}
};
class GraphicsManager { public:
 struct Residence {bool enabled=true;const Sprites* sprite_override=nullptr;} residence;
 int player_slot=0,actor_count=1,sprite_count=3,actor_slots[1]{1},actor_world_x[1]{80},actor_world_y[1]{90};
 int player_world_x=40,player_world_y=50,camera_x=2,camera_y=3,created_sprite_root=-1;
 std::string actor_ids[1]{"0b0b3a28-2211-42b6-9443-cb7fe8c7b13d"};
 std::optional<Sprite> sprites[12];std::optional<int> sprite_tiles_items[12];
 const Sprites* sprite_resources[12]{};const char* sprite_animations[12]{},*sprite_main_states[12]{};
 ActorFlipState sprite_flip_states[12];int sprite_animation_speeds[12]{},sprite_animation_modes[12]{},sprite_script_climb_direction[12]{};bool sprite_script_motion[12]{};
 bool fail=false;int position_x=-1,position_y=-1;
 GraphicsManager(){for(int i=0;i<2;++i){sprites[i]=Sprite{};sprite_resources[i]=&initial;sprite_main_states[i]=initial.state;sprite_tiles_items[i]=1;sprite_animation_speeds[i]=6;}}
 Residence* actor_residence(const char* id){return actor_motion::same_text(id,"0b0b3a28-2211-42b6-9443-cb7fe8c7b13d")||actor_motion::same_text(id,"2130e4ce-be44-40ea-8fe0-eb2951b2f9f6")?&residence:nullptr;}
 int sprite_group_parts(int root)const{return sprite_resources[root]->parts;}
 int read_numeric_actor_property(const char*,int){return 3;}
 std::optional<Sprite> create_sprite(const Sprites&r,const Item&,int,int,const char*direction){
  assert(std::strcmp(direction,"left")==0);if(fail)return {};int root=2;while(sprites[root])++root;created_sprite_root=root;
  for(int i=0;i<r.parts;++i){sprites[root+i]=Sprite{};sprite_resources[root+i]=&r;sprite_tiles_items[root+i]=1;sprite_main_states[root+i]=r.state;}
  sprite_count=12;return sprites[root];
 }
 bool set_actor_state(const char*id,const char*state){int root=actor_motion::same_text(id,"__PLAYER__")?player_slot:actor_slots[0];
  if(std::strcmp(state,sprite_resources[root]->state)!=0) { return false; }
  for(int i=0;i<sprite_group_parts(root);++i) { sprite_main_states[root+i]=state; }
  return true;}
 void apply_sprite_group_flip(int){}
 void set_sprite_group_position(int,int x,int y){position_x=x;position_y=y;}
 bool change_actor_sprite(const char*,const char*);
};
${method}
int main(){
 GraphicsManager gm;gm.sprites[0]->shown=false;gm.sprites[0]->priority=1;gm.sprites[0]->z=-2;gm.sprites[0]->affine=7;gm.sprite_flip_states[0].horizontal=true;gm.sprite_script_motion[0]=true;
 assert(!gm.change_actor_sprite("__PLAYER__","missing"));assert(!gm.change_actor_sprite("missing","18583c9a-35dd-469f-992c-13731bc118ba"));
 gm.fail=true;assert(!gm.change_actor_sprite("__PLAYER__","18583c9a-35dd-469f-992c-13731bc118ba"));assert(gm.player_slot==0&&gm.sprites[0]&&gm.sprite_resources[0]==&initial);
 gm.fail=false;assert(gm.change_actor_sprite("__PLAYER__","18583c9a-35dd-469f-992c-13731bc118ba"));int root=gm.player_slot;
 assert(root==2&&!gm.sprites[0]&&!gm.sprite_tiles_items[0]&&gm.sprite_resources[0]==nullptr);
 assert(gm.sprite_resources[root]==&target&&std::strcmp(gm.sprite_main_states[root],"d09268bd-6526-479a-9b1a-6818c52ed3c4")==0);
 assert(gm.position_x==40&&gm.position_y==50&&gm.sprite_flip_states[root].horizontal&&gm.sprite_script_motion[root]);
 for(int i=0;i<2;++i)assert(!gm.sprites[root+i]->visible()&&gm.sprites[root+i]->bg_priority()==1&&gm.sprites[root+i]->z_order()==-2&&gm.sprites[root+i]->affine_mat()==7&&gm.sprite_animation_speeds[root+i]==6);
 assert(gm.change_actor_sprite("__PLAYER__","18583c9a-35dd-469f-992c-13731bc118ba")&&gm.player_slot==root);
 gm.sprite_main_states[1]=target.state;assert(gm.change_actor_sprite("0b0b3a28-2211-42b6-9443-cb7fe8c7b13d","18583c9a-35dd-469f-992c-13731bc118ba"));assert(gm.residence.sprite_override==&target&&gm.position_x==80&&gm.position_y==90);
 assert(gm.change_actor_sprite("2130e4ce-be44-40ea-8fe0-eb2951b2f9f6","ac989454-190e-44c5-8446-017a6fa949a0")&&gm.residence.sprite_override==&initial);
 gm.residence.enabled=false;assert(!gm.change_actor_sprite("2130e4ce-be44-40ea-8fe0-eb2951b2f9f6","18583c9a-35dd-469f-992c-13731bc118ba"));
 assert(!gm.change_actor_sprite(nullptr,"18583c9a-35dd-469f-992c-13731bc118ba")&&!gm.change_actor_sprite("0b0b3a28-2211-42b6-9443-cb7fe8c7b13d",nullptr));
 std::cout<<"Change sprite native: atomic failure, player/NPC/dormant targets, composed parts, state fallback, ownership cleanup, transforms, flip and position passed.\\n";
}`;
const file=path.join(temp,'test.cpp'),exe=path.join(temp,'test.exe');fs.writeFileSync(file,cpp);
const build=spawnSync(process.env.CXX||'g++',['-std=c++17','-Wall','-Wextra','-Werror','-I','tools/butano/template/include',file,'-o',exe],{encoding:'utf8',windowsHide:true});assert.equal(build.status,0,build.stdout+build.stderr);
const run=spawnSync(exe,[],{encoding:'utf8',windowsHide:true});assert.equal(run.status,0,run.stdout+run.stderr);process.stdout.write(run.stdout);
} finally {fs.rmSync(temp,{recursive:true,force:true});}
