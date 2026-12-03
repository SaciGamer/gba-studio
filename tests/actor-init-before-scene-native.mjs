import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const source = fs.readFileSync('tools/butano/template/src/graphics_manager.cpp', 'utf8').replaceAll('\r\n', '\n');
const method = signature => { const start = source.indexOf(signature); assert.ok(start >= 0); return source.slice(start, source.indexOf('\n}\n', start) + 2); };
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-actor-init-before-scene-'));
try {
  const cpp = `#include <cassert>
#include <iostream>
#include <optional>
#include <string>
#include "resource_types.h"
#define GBA_STUDIO_FEATURE_SCRIPTS 1
namespace bn { template<int N> using string=std::string; }
struct Sprite { int priority=2,z=0; void set_bg_priority(int value){priority=value;} void set_z_order(int value){z=value;} };
class ScriptCommand { public:
 int init_runs=0,update_runs=0;
 static ScriptCommand& instance(){static ScriptCommand value;return value;}
 void restart(const char*,const ScriptCommandData*,const char*){}
 bool execute(const char*,const ScriptCommandData*,int,const char*);
};
class GraphicsManager { public:
 const Scenes* currentScene=nullptr; const SceneActor* actor_definitions[1]{};
 int actor_count=1,player_slot=-1,sprite_count=1,actor_slots[1]{0};
 int actor_initialization[1]{0},actor_world_x[1]{0},actor_world_y[1]{0};
 std::string actor_ids[1]{"213fd628-6556-482d-b63d-fec75a46244d"};
 std::optional<Sprite> sprites[1]{Sprite{}}; bool on_screen=true;
 void update_actor_residency(){} unsigned get_scene_revision()const{return 1;}
 bool actor_on_screen(const SceneActor&,int,int,int)const{return on_screen;}
 int sprite_group_parts(int)const{return 1;}
 void update_actor_initialization(bool); void update_actor_scripts(bool);
 bool set_actor_priority(const char*,int);
};
GraphicsManager graphics;
bool ScriptCommand::execute(const char*,const ScriptCommandData* data,int,const char*) {
 if(std::string(data->command)=="EVENT_SET_ACTOR_PRIORITY") {
   ++init_runs; const auto& args=*static_cast<const ActorPriorityEventData*>(data->args);
   return graphics.set_actor_priority(args.actor_id,args.priority);
 }
 ++update_runs;return true;
}
${method('void GraphicsManager::update_actor_initialization(')}
${method('void GraphicsManager::update_actor_scripts(')}
${method('bool GraphicsManager::set_actor_priority(')}
int main(){
 const ActorPriorityEventData args{"213fd628-6556-482d-b63d-fec75a46244d",0};
 const ScriptCommandData init[]{ {"EVENT_SET_ACTOR_PRIORITY",&args,-1,-1,-1} };
 const ScriptCommandData update[]{ {"UPDATE",nullptr,-1,-1,-1} };
 SceneActor actor{};actor.id=args.actor_id;actor.on_init=init;actor.on_init_count=1;actor.on_update=update;actor.on_update_count=1;
 Scenes scene{};scene.id="5961437e-3b28-4d6a-80b7-b5669e1fc606";scene.actors=&actor;
 graphics.currentScene=&scene;graphics.actor_definitions[0]=&actor;
 graphics.update_actor_initialization(false);
 assert(ScriptCommand::instance().init_runs==1);assert(graphics.actor_initialization[0]==2);
 assert(graphics.sprites[0]->priority==0 && graphics.sprites[0]->z==-2);
 graphics.update_actor_initialization(false);assert(ScriptCommand::instance().init_runs==1);
 graphics.update_actor_scripts(false);assert(ScriptCommand::instance().update_runs==0);
 graphics.update_actor_scripts(true);assert(ScriptCommand::instance().update_runs==1);
 graphics.actor_initialization[0]=0;graphics.on_screen=false;
 graphics.update_actor_initialization(false);assert(ScriptCommand::instance().init_runs==1);
 graphics.on_screen=true;graphics.update_actor_initialization(false);assert(ScriptCommand::instance().init_runs==2);
 std::cout<<"Actor On Init applies priority before scene initialization completes; On Update still waits, and residency/once-only initialization are preserved.\\n";
}`;
  const file = path.join(temporary, 'test.cpp'), exe = path.join(temporary, 'test.exe');
  fs.writeFileSync(file, cpp);
  const build = spawnSync(process.env.CXX || 'g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', '-I', 'tests/native/support', '-I', 'tests/native/scheduler', '-I', 'tools/butano/template/include', file, '-o', exe], { encoding: 'utf8', windowsHide: true });
  assert.equal(build.status, 0, build.stdout + build.stderr);
  const run = spawnSync(exe, [], { encoding: 'utf8', windowsHide: true });
  assert.equal(run.status, 0, run.stdout + run.stderr); process.stdout.write(run.stdout);
} finally { fs.rmSync(temporary, { recursive: true, force: true }); }
