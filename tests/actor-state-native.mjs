import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import{spawnSync}from'node:child_process';
const source=fs.readFileSync('tools/butano/template/src/graphics_manager.cpp','utf8').replaceAll('\r\n','\n');
const method=signature=>{const start=source.indexOf(signature);assert.ok(start>=0);return source.slice(start,source.indexOf('\n}\n',start)+2);};
const fitStart=source.indexOf('    bool animation_frames_fit('),fit=source.slice(fitStart,source.indexOf('\n    }',fitStart)+6);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'gba-actor-state-'));
try{
const cpp=`#include <cassert>\n#include <iostream>\n#include <string>\n#include <optional>\n#include "actor_motion_physics.h"
#include "actor_flip.h"
#include "animation_lookup.h"
 namespace bn{template<int N>using string=std::string;}
 #define BN_LOG(...) ((void)0)
 struct Tiles{int graphics_count()const{return 16;}};
 struct Sprite{int frame=-1;bool flipped=false;void set_tiles(Tiles,int next){frame=next;}void set_horizontal_flip(bool next){flipped=next;}bool horizontal_flip()const{return flipped;}};
 class GraphicsManager{public:
 actor_animation::LookupCache<1> player_animation_lookup;
 ActorFlipState sprite_flip_states[2];
 void set_sprite_group_animation_flip(int root,bool value){sprite_flip_states[root].base_x=value;sprites[root]->set_horizontal_flip(sprite_flip_states[root].effective_x());}
 int player_slot=0,sprite_count=2,actor_count=1;std::string actor_ids[1]{"npc"};int actor_slots[1]{1};const char* player_diagonal_direction=nullptr;std::string player_direction="right";
 std::optional<Sprite>sprites[2]{Sprite{},Sprite{}};std::optional<Tiles>sprite_tiles_items[2]{Tiles{},Tiles{}};const Sprites*sprite_resources[2]{};
 const SpriteAnimationDefinition*sprite_animations[2]{};const char*sprite_main_states[2]{};int sprite_animation_frames[2]{},sprite_animation_updates[2]{};
 int sprite_animation_speeds[2]{},sprite_animation_modes[2]{};bool sprite_animation_reverse[2]{};int sprite_group_parts(int)const{return 1;}
 bool control_actor_animation(const ActorAnimationControlEventData&);
 bool set_actor_animation_speed(const char*,int);
 bool set_actor_state(const char*,const char*);void set_player_animation(bool,const char*requested_type=nullptr);
 };
 ${fit}
 int fit_checks=0;
 bool animation_frames_fit_composite(const SpriteAnimationDefinition& animation,int graphics_count,int){++fit_checks;return animation_frames_fit(animation,graphics_count);}
 ${method('bool GraphicsManager::set_actor_animation_speed(')}
 ${method('bool GraphicsManager::control_actor_animation(')}
 ${method('bool GraphicsManager::set_actor_state(')}
 ${method('void GraphicsManager::set_player_animation(')}
 int main(){const int a[]={0},b[]={1},c[]={2},d[]={3},e[]={4},f[]={5};
 SpriteAnimationDefinition clips[]={
 {"a","af710861-cf61-465c-ac48-bf2b4a32ae47","idle",a,1,false,"idle"},{"a","daf8642a-277c-44a0-9ac5-9778e78444be","movement",b,1,false,"moving"},
 {"b","d011351f-95e2-43c9-b3d0-a2a9ac37408a","idle",c,1,false,"idle"},{"b","f0596138-d0ee-4839-835c-51f38f5ec5fc","movement",d,1,false,"moving"},
 {"b","565c28ee-7ccb-4798-a4cb-dad5acf54ded","jump",e,1,false,"jump"},{"b","e4f9df47-32e7-4fe1-bba3-570f5db61479","climb",f,1,false,"climb"}};
 Sprites resource{};resource.animations=clips;resource.animations_count=6;
 GraphicsManager manager;manager.sprite_resources[0]=manager.sprite_resources[1]=&resource;manager.sprite_animations[0]=manager.sprite_animations[1]=&clips[0];
 assert(manager.set_actor_state("__PLAYER__","b"));assert(manager.sprites[0]->frame==2&&manager.sprite_main_states[0]==clips[2].state_id);
 manager.set_player_animation(true);assert(manager.sprites[0]->frame==3);
 const int warm_fit_checks=fit_checks;
 for(int frame=0;frame<120;++frame)manager.set_player_animation(true);
 assert(fit_checks==warm_fit_checks&&manager.sprites[0]->frame==3);
 manager.set_player_animation(false);assert(manager.sprites[0]->frame==2);
 manager.set_player_animation(true,"jump");assert(manager.sprites[0]->frame==4);manager.set_player_animation(true,"climb");assert(manager.sprites[0]->frame==5);
 assert(manager.set_actor_state("npc","b")&&manager.sprites[1]->frame==2);
 assert(!manager.set_actor_state("npc","missing")&&manager.sprites[1]->frame==2);
 assert(!manager.set_actor_state("missing","b"));assert(!manager.set_actor_state("npc",""));
 assert(manager.set_actor_state("__PLAYER__","a"));manager.set_player_animation(true);assert(manager.sprites[0]->frame==1);
 const SpriteAnimationDefinition diagonals[]={
 {"b","80b97d28-8c5b-4526-8039-c8915e4c604a","movement",e,1,true,"moving-up-right"},
 {"b","586adba3-b955-474e-96f6-3b708369422e","idle",f,1,true,"idle-up-right"},
 {"b","17ebeb76-965d-4c6b-9203-7b7c63db394b","movement",d,1,false,"moving-right"},
 {"b","e7788d33-5358-48a1-9b6b-c6c5d26f8851","movement",c,1,false,"moving-up-left"}};
 resource.animations=diagonals;resource.animations_count=3;manager.sprite_main_states[0]="b";
 manager.player_direction="right";manager.player_diagonal_direction="up-right";manager.set_player_animation(true);
 assert(manager.sprites[0]->frame==4 && !manager.sprites[0]->flipped);
 manager.player_direction="left";manager.player_diagonal_direction="up-left";manager.set_player_animation(true);
 assert(manager.sprites[0]->frame==4 && manager.sprites[0]->flipped);
 manager.set_player_animation(false);assert(manager.sprites[0]->frame==5 && manager.sprites[0]->flipped);
 resource.animations_count=4;manager.set_player_animation(true);assert(manager.sprites[0]->frame==2 && !manager.sprites[0]->flipped);
 manager.player_direction="right";manager.player_diagonal_direction="down-right";manager.set_player_animation(true);assert(manager.sprites[0]->frame==3);
 resource.animations=&diagonals[1];resource.animations_count=1;manager.player_direction="left";manager.player_diagonal_direction="up-left";
 manager.set_player_animation(true);assert(manager.sprites[0]->frame==5 && manager.sprites[0]->flipped);
 const char* static_id="d659b804-e792-4f74-a065-fe5161089317";
 const char* hover_id="56c45d6c-5c18-4079-a7fc-2123cc6061a6";
 const SpriteAnimationDefinition cursor[]={
 {"cursor",static_id,"static",a,1,false,"static"},
 {"cursor",hover_id,"hover",b,1,false,"hover"},
 {"cursor","a044b39a-3072-455a-980f-4e9b50ef9020","idle",c,1,false,"idle"}};
 resource.animations=cursor;resource.animations_count=3;
 assert(manager.control_actor_animation({"__PLAYER__","loop","cursor",hover_id,6,0,false}));
 for(int frame=0;frame<120;++frame) manager.set_player_animation(frame % 2 != 0);
 assert(manager.sprite_animations[0]==&cursor[1] && manager.sprites[0]->frame==1);
 assert(manager.control_actor_animation({"__PLAYER__","loop","cursor",static_id,6,0,false}));
 for(int frame=0;frame<120;++frame) manager.set_player_animation(frame % 2 != 0);
 assert(manager.sprite_animations[0]==&cursor[0] && manager.sprites[0]->frame==0);
 std::cout<<"Cursor manual clip selection passed."<<std::endl;
 std::cout<<"Actor states and eight-direction animations: exact diagonal, mirrored diagonal, explicit left, idle and cardinal fallback passed.\\n";}
 `;
const file=path.join(temp,'test.cpp'),exe=path.join(temp,'test.exe');fs.writeFileSync(file,cpp);
const build=spawnSync(process.env.CXX||'g++',['-std=c++17','-Wall','-Wextra','-Werror','-I','tests/native/support','-I','tests/native/scheduler','-I','tools/butano/template/include',file,'-o',exe],{encoding:'utf8',windowsHide:true});assert.equal(build.status,0,build.stdout+build.stderr);
const run=spawnSync(exe,[],{encoding:'utf8',windowsHide:true});assert.equal(run.status,0,run.stdout+run.stderr);process.stdout.write(run.stdout);
}finally{fs.rmSync(temp,{recursive:true,force:true});}
