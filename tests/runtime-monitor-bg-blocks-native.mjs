import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const source = fs.readFileSync('tools/butano/template/src/runtime_monitor.cpp', 'utf8');
const helper = source.match(/    int used_background_blocks\(\)[\s\S]*?\n    }/)?.[0];
assert.ok(helper);
assert.match(source, /state\.bg_blocks_peak = bn::max\(state\.bg_blocks_peak, used_background_blocks\(\)\)/);
assert.match(source, /used_background_blocks\(\), ",", bn::bg_tiles::available_blocks_count\(\)/);
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-monitor-blocks-'));
try {
  const cpp = path.join(directory, 'monitor.cpp'), binary = path.join(directory, 'monitor.exe');
  fs.writeFileSync(cpp, `#include <cassert>
namespace bn { namespace bg_tiles { int count; int used_blocks_count(){return count;} }
namespace bg_maps { int count; int used_blocks_count(){return count;} } }
${helper}
int main(){
  assert(used_background_blocks()==0);
  bn::bg_tiles::count=6;bn::bg_maps::count=8;
  assert(used_background_blocks()==14); // Multiple layers share six tile blocks, eight map blocks remain separate.
  assert(used_background_blocks()+18==32); // Free blocks belong to one common pool.
  bn::bg_tiles::count=0;
  assert(used_background_blocks()==8); // Map allocations must remain visible without tiles.
  bn::bg_tiles::count=24;
  assert(used_background_blocks()==32);
}`);
  execFileSync('g++', ['-std=c++17', cpp, '-o', binary], { windowsHide: true });
  execFileSync(binary, [], { windowsHide: true });
  console.log('Runtime monitor BG blocks passed: tiles plus maps, shared allocations, common capacity and peak/payload wiring.');
} finally {
  assert.equal(path.dirname(directory), path.resolve(os.tmpdir()));
  assert.ok(path.basename(directory).startsWith('gba-monitor-blocks-'));
  fs.rmSync(directory, { recursive: true, force: true });
}
