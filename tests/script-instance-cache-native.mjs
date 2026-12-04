import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const source = fs.readFileSync('tools/butano/template/src/script_command_manager.cpp', 'utf8');
const method = source.slice(source.indexOf('ScriptCommand::ScriptInstance* ScriptCommand::find_or_create('), source.indexOf('void ScriptCommand::resetIndex()'));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-script-instance-cache-'));
try {
  const file = path.join(temp, 'test.cpp'), exe = path.join(temp, 'test.exe');
  fs.writeFileSync(file, `#include <array>
#include <cassert>
#include <cstdint>
#include <string>
#define BN_LOG(...) ((void)0)
namespace bn {template<int N>using string=std::string;}
struct ScriptCommandData {int value=0;};
uint32_t local_owner_key(const char*,const char*,bool){return 1;}
int resets=0;
struct ScriptCommand {
 struct ScriptInstance {
  ScriptInstance(){++resets;}
  bool occupied=false,completed=false;
  bn::string<64> scene_id,self_actor_id;
  uint32_t local_owner=0;
  const ScriptCommandData* root_data=nullptr;const ScriptCommandData* active_data=nullptr;
  int active_count=0,current_index=0,fade_state=0,motion_state=0;
  std::array<int8_t,16> structured_loop_remaining{};
 };
 std::array<ScriptInstance,8> instances;
 ScriptInstance* find_or_create(const bn::string<64>&,const ScriptCommandData*,const char*,const char*);
};
${method}
int main(){
 ScriptCommand scheduler;ScriptCommandData programs[9];
 auto complete=[](auto* instance){assert(instance);instance->occupied=false;instance->completed=true;};
 for(int i=0;i<8;++i)complete(scheduler.find_or_create("scene",programs+i,nullptr,nullptr));
 const int warmed=resets;
 for(int frame=0;frame<120;++frame)for(int i=0;i<8;++i)complete(scheduler.find_or_create("scene",programs+i,nullptr,nullptr));
 assert(resets==warmed); // Different actors retain their cached continuation buffers.
 auto* ninth=scheduler.find_or_create("scene",programs+8,nullptr,nullptr);assert(ninth&&resets==warmed+1);
 // Cached programs remain available for real concurrent work.
 int active=1;
 for(int i=0;i<7;++i){auto* instance=scheduler.find_or_create("other scene",programs+i,nullptr,nullptr);assert(instance);++active;}
 assert(active==8);assert(!scheduler.find_or_create("full",programs+7,nullptr,nullptr));
}
`);
  const build = spawnSync(process.env.CXX || 'g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', file, '-o', exe], { encoding: 'utf8', windowsHide: true });
  assert.equal(build.status, 0, build.stdout + build.stderr);
  const run = spawnSync(exe, [], { encoding: 'utf8', windowsHide: true });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  console.log('Script instance cache passed: eight alternating actor programs, 120 frames without buffer resets, eviction and full active capacity.');
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
