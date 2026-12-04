import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-background-native-'));
try {
  const source = fs.readFileSync('tools/butano/template/src/script_event_handlers.cpp', 'utf8');
  const functions = ['bool BackgroundColorEventHandler::execute(const BackgroundColorEventData& data)', 'bool BackgroundColorEventHandler::execute(const void* args)'].map(signature => {
    const start = source.indexOf(signature);assert.ok(start >= 0);return source.slice(start, source.indexOf('\n}', start) + 2);
  }).join('\n');
  const type = fs.readFileSync('tools/butano/template/include/resource_types.h', 'utf8').match(/struct BackgroundColorEventData[^;]+;\s*\};/)[0];
  const declaration = fs.readFileSync('tools/butano/template/include/script_event_handlers.h', 'utf8').match(/class BackgroundColorEventHandler[\s\S]*?\n};/)[0];
  fs.writeFileSync(path.join(directory, 'test.cpp'), `#include <cassert>\nnamespace bn {struct color {int value;explicit color(int data):value(data){}};namespace bg_palettes{int current=123;void set_transparent_color(color c){current=c.value;}}}\n${type}\n${declaration}\n${functions}\nint main(){assert(BackgroundColorEventHandler::execute(BackgroundColorEventData{0}));assert(bn::bg_palettes::current==0);const BackgroundColorEventData custom{19846};assert(BackgroundColorEventHandler::execute(&custom));assert(bn::bg_palettes::current==19846);assert(!BackgroundColorEventHandler::execute(BackgroundColorEventData{-1}));assert(!BackgroundColorEventHandler::execute(BackgroundColorEventData{32768}));assert(!BackgroundColorEventHandler::execute(nullptr));assert(bn::bg_palettes::current==19846);assert(BackgroundColorEventHandler::execute(BackgroundColorEventData{32767}));assert(bn::bg_palettes::current==32767);}`);
  const executable = path.join(directory, 'test.exe');
  const built = spawnSync(process.env.CXX || 'g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', path.join(directory, 'test.cpp'), '-o', executable], { encoding: 'utf8', windowsHide: true });
  assert.equal(built.status, 0, built.stdout + built.stderr);assert.equal(spawnSync(executable, [], { windowsHide: true }).status, 0);
  const game = fs.readFileSync('tools/butano/template/src/game.cpp', 'utf8');
  const startup = game.indexOf('    start_screen_anim();'), apply = game.indexOf('bn::bg_palettes::set_transparent_color(bn::color(background_settings'), initialize = game.indexOf('    initialize();', startup);
  assert.ok(startup < apply && apply < initialize, 'Apply project color strictly after startup, before scene initialization');
  console.log('Production backdrop handler passed: black, white, custom, null/range validation and application after startup.');
} finally { fs.rmSync(directory, { recursive: true, force: true }); }
