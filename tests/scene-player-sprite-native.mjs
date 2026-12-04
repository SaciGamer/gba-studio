import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const source=fs.readFileSync('tools/butano/template/src/graphics_manager.cpp','utf8').replaceAll('\r\n','\n');
const start=source.indexOf('void GraphicsManager::spawn_player('),method=source.slice(start,source.indexOf('\nvoid GraphicsManager::set_player_animation(',start));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'gba-scene-player-'));
try {
 const cpp=`#include <algorithm>
#include <cassert>
#include <optional>
#include <string>
#include <iostream>
#define BN_LOG(...) ((void)0)
namespace bn {template<int N>using string=std::string;using std::clamp;using std::max;}
struct Settings {const char*player_sprite_id=nullptr;} settings;
const Settings* get_settings(){return &settings;}
struct Sprites {const char* graphics_name="image";const char*name="Sprite";int canvas_origin_x=0,canvas_origin_y=8,frame_width=16,frame_height=16;} global,local;
const Sprites* get_sprite_by_id(std::string id){return id=="0904a3a5-113a-4908-b23f-68de3ba415ad"?&global:id=="c96922c9-3386-492b-9771-c58391eac4ca"?&local:nullptr;}
std::optional<int> get_sprite_item_from_name(std::string){return 1;}
struct Scenes {const char*player_sprite_id=nullptr;int camera_x=0,camera_y=0,scene_width=240,scene_height=160;};
class GraphicsManager {public:
 int camera_x=0,camera_y=0,player_world_x=0,player_world_y=0,player_vertical_velocity_q8=0,player_vertical_remainder_q8=0;
 bool player_grounded=false,player_climbing=false,player_drop_through_active=false;int player_ignored_platform_index=-1,player_slot=-1,created_sprite_root=1;
 std::string player_direction;const char*player_diagonal_direction=nullptr;const Sprites*selected=nullptr;
 std::optional<int>create_sprite(const Sprites&r,int,int,int,const char*){selected=&r;return 1;}
 void set_camera_position(int,int){}
 void spawn_player(const Scenes&,int,int,const char*,bool);
};
${method}
int main(){GraphicsManager gm;Scenes scene;
 settings.player_sprite_id="0904a3a5-113a-4908-b23f-68de3ba415ad";
 gm.spawn_player(scene,40,50,"down",true);assert(gm.selected==&global);
 scene.player_sprite_id="c96922c9-3386-492b-9771-c58391eac4ca";
 gm.spawn_player(scene,40,50,"left",true);assert(gm.selected==&local&&gm.player_direction=="left"&&gm.player_world_x==40&&gm.player_world_y==50);
 settings.player_sprite_id=nullptr;gm.spawn_player(scene,40,50,"right",true);assert(gm.selected==&local);
 settings.player_sprite_id="0904a3a5-113a-4908-b23f-68de3ba415ad";scene.player_sprite_id=nullptr;
 gm.spawn_player(scene,40,50,"right",true);assert(gm.selected==&global);
 scene.player_sprite_id="";gm.spawn_player(scene,40,50,"right",true);assert(gm.selected==&global);
 settings.player_sprite_id=nullptr;gm.selected=nullptr;gm.spawn_player(scene,40,50,"right",true);assert(!gm.selected);
 std::cout<<"Scene player native: inherited global, scene override, no global, clearing override and per-entry reset passed.\\n";
}`;
 const file=path.join(temp,'test.cpp'),exe=path.join(temp,'test.exe');fs.writeFileSync(file,cpp);
 const compile=spawnSync(process.env.CXX||'g++',['-std=c++17','-Wall','-Wextra','-Werror',file,'-o',exe],{encoding:'utf8',windowsHide:true});assert.equal(compile.status,0,compile.stdout+compile.stderr);
 const run=spawnSync(exe,[],{encoding:'utf8',windowsHide:true});assert.equal(run.status,0,run.stdout+run.stderr);process.stdout.write(run.stdout);
}finally{fs.rmSync(temp,{recursive:true,force:true});}
