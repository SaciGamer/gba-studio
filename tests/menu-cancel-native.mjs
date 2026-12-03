import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const source = fs.readFileSync('tools/butano/template/src/dialogue_manager.cpp', 'utf8');
const start = source.indexOf('bool DialogueManager::show_choice(');
const complete = source.slice(start, source.indexOf('    if(choice_visible ||', start)) + '    (void)actor_id;\n    return false;\n}\n';
const dismiss = source.slice(source.indexOf('void DialogueManager::dismiss_choice('), source.indexOf('bool DialogueManager::acknowledge_choice()'));
const acknowledge = source.slice(source.indexOf('bool DialogueManager::acknowledge_choice()'), source.indexOf('\n#endif', source.indexOf('bool DialogueManager::cancel_choice()')));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-menu-cancel-'));
try {
  fs.writeFileSync(path.join(temp, 'main.cpp'), `#include <cassert>
struct DialogueChoiceEventData {const char* result_variable="result";bool allow_cancel=true;};
struct VariableManager {int value=99;static VariableManager& instance(){static VariableManager manager;return manager;}void set_number(const char*,int next){value=next;}};
struct DialogueManager {
 bool choice_visible=true,choice_acknowledged=false,choice_cancelled=false,choice_render_ready=true,choice_options_visible=true;
 bool choice_render_cached=false;
 const void* choice_owner=nullptr;
 int frame_animation=8,choice_index=2;DialogueChoiceEventData choice_data;
 int choice_reveal_count=0,choice_options_revealed=0,choice_options_count=2;
 struct { int size() const { return 0; } } choice_prompt_text;
 void hide(){choice_visible=false;choice_acknowledged=false;choice_owner=nullptr;}
 void dismiss_choice(const void*);
 bool acknowledge_choice();bool cancel_choice();bool show_choice(const DialogueChoiceEventData&,const void*,const char* = nullptr);
};
${complete}${dismiss}${acknowledge}
int main(){
 int owner=0,competing=0;
 DialogueManager menu;menu.choice_owner=&owner;
 assert(menu.cancel_choice());assert(!menu.acknowledge_choice());
 assert(!menu.show_choice(menu.choice_data,&competing));assert(menu.choice_visible);
 assert(menu.show_choice(menu.choice_data,&owner));assert(!menu.choice_visible);assert(VariableManager::instance().value==-1);
 menu=DialogueManager{};menu.choice_data.allow_cancel=false;assert(!menu.cancel_choice());assert(menu.choice_visible);
 assert(menu.acknowledge_choice());assert(!menu.acknowledge_choice());
 assert(menu.show_choice(menu.choice_data,nullptr));assert(VariableManager::instance().value==2);
 menu=DialogueManager{};menu.frame_animation=0;menu.choice_render_ready=false;assert(menu.cancel_choice());
 assert(menu.show_choice(menu.choice_data,nullptr));assert(VariableManager::instance().value==-1);
 menu=DialogueManager{};menu.choice_owner=&owner;assert(menu.acknowledge_choice());
 assert(!menu.cancel_choice());menu.dismiss_choice(&competing);assert(menu.choice_visible&&menu.choice_acknowledged);
 menu.dismiss_choice(&owner);assert(!menu.choice_visible&&!menu.choice_acknowledged);
}`);
  const executable = path.join(temp, 'test.exe');
  const build = spawnSync('g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', path.join(temp, 'main.cpp'), '-o', executable], { encoding: 'utf8', windowsHide: true });
  assert.equal(build.status, 0, build.stderr);
  const run = spawnSync(executable, [], { encoding: 'utf8', windowsHide: true });
  assert.equal(run.status, 0, run.stderr);
  console.log('Menu cancellation passed: -1 result, closed menu, simultaneous confirmation ignored, early cancellation and required choice.');
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
