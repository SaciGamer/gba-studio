import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const source = fs.readFileSync('tools/butano/template/src/graphics_manager.cpp', 'utf8').replaceAll('\r\n', '\n');
const methods = source.slice(source.indexOf('bool GraphicsManager::set_scene_blend('), source.indexOf('#if GBA_STUDIO_FEATURE_SPRITE_EFFECTS\nEventStatus GraphicsManager::fade_actor'));
assert.ok(methods.length > 100);
function productionMethod(name) {
 const start=source.indexOf(`GraphicsManager::${name}(`);
 const begin=source.lastIndexOf('\n',start)+1;
 return source.slice(begin,source.indexOf('\n}\n',start)+2);
}
const actorFadeMethods=['fade_actor','cancel_actor_fade'].map(productionMethod).join('\n');
const fade = fs.readFileSync('tools/butano/template/src/event_fade.cpp', 'utf8').replace(/^#include .*$/gm, '');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-scene-blend-'));
try {
  const cpp = `
#include <algorithm>
#include <cassert>
#include <cstring>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#define GBA_STUDIO_FEATURE_BACKGROUND_TRANSFORM 1
#define GBA_STUDIO_FEATURE_SHOOTER 1
#define BN_LOG(...) ((void)0)
namespace bn {
using std::min;
struct fixed {
 double value = 0;
 fixed() = default;
 fixed(double input): value(input) {}
 operator double() const { return value; }
 static int scale() { return 4096; }
 int data() const { return int(value * scale()); }
 static fixed from_data(int raw) { return double(raw) / scale(); }
};
using string_view = std::string_view;
namespace backdrop { void set_blending_bottom_enabled(bool) {} }
inline double blending_fade_alpha(double v) { return v; }
namespace core {
int skipped = 0, missed = 0;
int skip_frames() { return skipped; }
int last_missed_frames() { return missed; }
}
namespace blending {
double fade = 0, top = 1, bottom = 0;
double fade_alpha() { return fade; }
void set_fade_alpha(double value) {
 assert(value == 0 || (top == 1 && bottom == 0)); // Butano forbids simultaneous transparency and fade.
 fade = value;
}
void set_transparency_alpha(double value) { assert(value==1 || fade==0); top = value; bottom = 1-value; }
void set_transparency_weights(double a, double b) { assert(fade == 0); top=a; bottom=b; }
}
}
namespace actor_motion { bool same_text(const char* a, const char* b) { return a && b && !strcmp(a,b); } }
struct Visual {
bool top=false, bottom=false, shown=true;
bool visible() const {return shown;} void set_visible(bool value){shown=value;}
void set_blending_enabled(bool value) { top=value; }
void set_blending_top_enabled(bool value) { top=value; }
void set_blending_bottom_enabled(bool value) { bottom=value; }
};
struct Backgrounds {
std::optional<Visual> items[4];
int size() const { return 4; }
auto& operator[](int i) { return items[i]; }
};
struct ActorBlendEventData { const char* actor_id; bool enabled; };
struct BackgroundBlendEventData { int layer_id; bool top; bool bottom; };
struct Scene { const char* scene_type="Top Down"; };
enum class EventStatus { completed, running, failed };
struct ActorFadeEventData { const char* actor_id; int duration_frames; };
struct ActorFadeState { const char* actor_id=nullptr; int root=-1, frame=0, duration=0; bool original_visible=true; };
struct GraphicsManager {
ActorFadeState* actor_fade_owner=nullptr; int actor_fade_opacity=16;
int blend_top_weight=100, blend_bottom_weight=0, ui_fade_opacity=-1;
bool blend_fade_active=false, player_blend=false;
bool background_blend_top[4]={}, background_blend_bottom[4]={};
int sprite_count=4, player_slot=0, actor_count=1, actor_slots[1]={2};
std::string actor_ids[1]={"91b742a5-b0dd-4b96-826b-d9b82017917b"};
std::optional<Visual> sprites[4]={Visual{},Visual{},Visual{},Visual{}};
struct EmoteAnimationState {
  std::optional<Visual> sprite=Visual{};
  int elapsed_frames=0, duration_frames=36;
  bool fade_in=false, fade_out=false;
} emote_animations[1];
std::optional<Visual> shooter_projectile_sprites[1]={Visual{}}, shooter_drop_sprites[1]={Visual{}};
Visual shooter_hud_sprites[1];
Backgrounds current_bgs, current_affine_bgs;
std::optional<Visual> current_bitmap_bgs;
Scene scene; Scene* currentScene=&scene;
struct Residence { bool blend=false, visible=true; } residence;
Residence* actor_residence(const char* id) { return actor_ids[0]==id ? &residence : nullptr; }
int sprite_group_parts(int) { return 2; }
static GraphicsManager& instance() { static GraphicsManager g; return g; }
bool set_scene_blend(int,int=-1);
bool set_actor_blend(const ActorBlendEventData&);
bool set_background_blend(const BackgroundBlendEventData&);
EventStatus fade_actor(const ActorFadeEventData&,bool,ActorFadeState&);
void cancel_actor_fade(ActorFadeState* = nullptr);
bool set_actor_visible(const char* id,bool visible) {
 int root=actor_motion::same_text(id,"__PLAYER__")?player_slot:actor_ids[0]==id?actor_slots[0]:-1;
 if(root<0) return false;
 for(int part=0;part<2;++part) if(sprites[root+part]) sprites[root+part]->set_visible(visible);
 return true;
}
void set_ui_fade_opacity(int);
void begin_blend_fade(); void end_blend_fade(); void apply_scene_blend();
};
${methods}
${actorFadeMethods}
enum class FadeType : std::uint8_t { IN, OUT };

struct Fade { int speed=1; bool active=false; FadeType type=FadeType::IN; std::uint16_t elapsed_frames=0; bn::fixed start_alpha; };
struct FadeEventData { int speed; };
${fade}
int main() {
auto& g=GraphicsManager::instance();
g.current_bgs[0]=Visual{}; g.current_bgs[1]=Visual{}; g.current_affine_bgs[2]=Visual{};
g.apply_scene_blend();
for(auto& s:g.sprites) assert(!s->top);
assert(g.set_scene_blend(40,70));
assert(!g.emote_animations[0].sprite->top && !g.shooter_projectile_sprites[0]->top && !g.shooter_hud_sprites[0].top);
assert(g.set_actor_blend({"__PLAYER__",true}));
assert(g.sprites[0]->top && g.sprites[1]->top && !g.sprites[2]->top);
assert(g.set_background_blend({0,false,true}));
assert(!g.current_bgs[0]->top && g.current_bgs[0]->bottom && !g.current_bgs[1]->bottom);
assert(g.set_background_blend({2,true,true}));
assert(g.current_affine_bgs[2]->top && g.current_affine_bgs[2]->bottom);
assert(bn::blending::top==0.4 && bn::blending::bottom==0.7);
assert(!g.set_scene_blend(101)); assert(!g.set_scene_blend(50,-2));
assert(!g.set_background_blend({4,true,true})); assert(!g.set_actor_blend({nullptr,true}));
assert(!g.set_actor_blend({"missing",true}));
// A UI fade owns transparency without fading selected actors/backgrounds.
g.set_ui_fade_opacity(4);
assert(bn::blending::top==0.25 && bn::blending::bottom==0.75);
assert(!g.sprites[0]->top && !g.current_affine_bgs[2]->top && g.current_bgs[1]->bottom);
g.set_ui_fade_opacity(-1);
assert(bn::blending::top==0.4 && bn::blending::bottom==0.7 && g.sprites[0]->top);
g.set_ui_fade_opacity(8);
// The real fade loop takes ownership, fades every participant and restores the scene weights.
Fade out, in;
while(run_fade_status({1},FadeType::OUT,out)!=EventStatus::completed) {
 for(auto& s:g.sprites) assert(s->top);
 assert(g.emote_animations[0].sprite->top && g.shooter_projectile_sprites[0]->top && g.shooter_hud_sprites[0].top);
 assert(g.current_bgs[1]->top && !g.current_bgs[0]->bottom);
 g.apply_scene_blend();
}
assert(bn::blending::fade==1 && g.blend_fade_active);
assert(g.set_scene_blend(25,80)); // Configuration during a fade must not interrupt it.
assert(bn::blending::top==1 && bn::blending::bottom==0);
while(run_fade_status({1},FadeType::IN,in)!=EventStatus::completed) g.apply_scene_blend();
assert(!g.blend_fade_active && bn::blending::fade==0);
assert(bn::blending::top==0.5 && bn::blending::bottom==0.5); // UI fade resumes after screen fade.
g.set_ui_fade_opacity(-1);
assert(bn::blending::top==0.25 && bn::blending::bottom==0.8);
assert(g.sprites[0]->top && !g.sprites[2]->top && !g.current_bgs[1]->top);
auto& emote = g.emote_animations[0];
emote.fade_in = emote.fade_out = true;
emote.elapsed_frames = 4;
g.apply_scene_blend();
assert(emote.sprite->top && !g.sprites[0]->top && bn::blending::top == 0.5);
emote.elapsed_frames = 12;
g.apply_scene_blend();
assert(!emote.sprite->top && g.sprites[0]->top && bn::blending::top == 0.25);
emote.elapsed_frames = 33;
g.apply_scene_blend();
assert(emote.sprite->top && bn::blending::top == 0.25);
emote.fade_in = emote.fade_out = false;
g.apply_scene_blend();
// A two-second fade completes at 120 display refreshes, even if the game
// updates less often. Misses charged to the prior scene do not count.
Fade timed;
bn::core::missed = 99;
assert(run_fade_status({2}, FadeType::IN, timed) == EventStatus::running);
assert(timed.elapsed_frames == 1);
bn::core::skipped = 1;
bn::core::missed = 1;
for(int call = 0; call < 39; ++call)
    assert(run_fade_status({2}, FadeType::IN, timed) == EventStatus::running);
assert(timed.elapsed_frames == 118 && bn::blending::fade > 0);
assert(run_fade_status({2}, FadeType::IN, timed) == EventStatus::completed);
assert(bn::blending::fade == 0 && !timed.active);
bn::core::skipped = bn::core::missed = 0;
// Layer replacement and actor residency retain the scene selection.
g.current_bgs[0]=Visual{};
assert(g.set_actor_blend({g.actor_ids[0].c_str(),true}));
g.sprites[2].reset(); g.sprites[3].reset(); g.apply_scene_blend();
g.sprites[2]=Visual{}; g.sprites[3]=Visual{}; g.apply_scene_blend();
assert(g.sprites[2]->top && g.sprites[3]->top && g.current_bgs[0]->bottom);
g.scene.scene_type="Logo"; g.current_bitmap_bgs=Visual{};
assert(g.set_background_blend({0,false,true}));
assert(g.current_bitmap_bgs->bottom && !g.current_bitmap_bgs->top);
assert(g.set_scene_blend(60)); assert(bn::blending::bottom==0.4);
ActorFadeState first,second;
const ActorFadeEventData player{"__PLAYER__",4}, other{g.actor_ids[0].c_str(),4};
assert(g.fade_actor(player,false,first)==EventStatus::running);
assert(g.actor_fade_owner==&first && bn::blending::top==1);
assert(g.sprites[0]->top && g.sprites[1]->top && !g.sprites[2]->top);
assert(g.fade_actor(player,false,first)==EventStatus::running && first.frame==1 && bn::blending::top==0.75);
assert(g.fade_actor(other,true,second)==EventStatus::running && second.frame==0);
g.begin_blend_fade();bn::blending::set_fade_alpha(0.5);
assert(g.fade_actor(player,false,first)==EventStatus::running && first.frame==1);
assert(bn::blending::top==1 && bn::blending::bottom==0);
bn::blending::set_fade_alpha(0);g.end_blend_fade();
assert(bn::blending::top==0.75);
assert(g.fade_actor(player,false,first)==EventStatus::running);
assert(g.fade_actor(player,false,first)==EventStatus::running);
assert(g.fade_actor(player,false,first)==EventStatus::completed);
assert(!g.sprites[0]->visible() && !g.sprites[1]->visible() && g.sprites[2]->visible());
assert(!g.actor_fade_owner && bn::blending::top==0.6 && bn::blending::bottom==0.4);
assert(g.fade_actor(player,false,first)==EventStatus::completed && !g.sprites[0]->visible());
assert(g.fade_actor(player,true,first)==EventStatus::running && bn::blending::top==0);
for(int frame=0;frame<3;++frame) assert(g.fade_actor(player,true,first)==EventStatus::running);
assert(g.fade_actor(player,true,first)==EventStatus::completed && g.sprites[0]->visible() && g.sprites[1]->visible());
assert(g.fade_actor(player,false,first)==EventStatus::running);
g.cancel_actor_fade(&second);assert(g.actor_fade_owner==&first);
g.cancel_actor_fade(&first);assert(!g.actor_fade_owner && first.root==-1 && g.sprites[0]->visible());
assert(g.fade_actor(other,false,second)==EventStatus::running);g.cancel_actor_fade();
assert(g.sprites[2]->visible() && bn::blending::top==0.6);
assert(g.fade_actor({nullptr,4},true,first)==EventStatus::failed);
assert(g.fade_actor({"__PLAYER__",0},true,first)==EventStatus::failed);
assert(g.fade_actor({"missing",4},true,first)==EventStatus::failed);
}
`;
  const file = path.join(temp, 'main.cpp'), exe = path.join(temp, 'test.exe');
  fs.writeFileSync(file, cpp);
  const build = spawnSync(process.env.CXX || 'g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', file, '-o', exe], { encoding: 'utf8', windowsHide: true });
  assert.equal(build.status, 0, build.error?.message ?? build.stdout + build.stderr);
  const run = spawnSync(exe, [], { encoding: 'utf8', windowsHide: true });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  console.log('Scene blend passed: selective composite actors, regular/affine/bitmap backgrounds, real fades, deferred weights and residency.');
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
