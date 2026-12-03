import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const source = fs.readFileSync('tools/butano/template/src/graphics_manager.cpp', 'utf8').replaceAll('\r\n', '\n');
const method = source.slice(source.indexOf('bool GraphicsManager::copy_actor_properties('), source.indexOf('bool GraphicsManager::set_scene_blend('));
assert.ok(method.length > 100);
const types = fs.readFileSync('tools/butano/template/include/resource_types.h', 'utf8');
const contract = types.slice(types.indexOf('enum ActorCopyProperty'), types.indexOf('struct BackgroundBlendEventData'));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-copy-native-'));
try {
  const cpp = `
#include <cassert>
#include <cstring>
#include <memory>
#include <optional>
#include <string>
#include <vector>
#include "actor_flip.h"
#include "animation_lookup.h"
#include "actor_copy.h"
#define BN_LOG(...) ((void)0)
#define GBA_STUDIO_FEATURE_SPRITE_EFFECTS 1
#define GBA_STUDIO_FEATURE_ACTORS 1
#define GBA_STUDIO_MAX_ACTORS 2
namespace bn {
template<class T> using optional=std::optional<T>;
struct affine_mat_attributes {
 int rotation=0,scale=100,yscale=100,xshear=0,yshear=0; bool h=false,v=false;
 void set_rotation_angle(int n){rotation=n;}void set_rotation_angle_safe(int n){rotation=(n%360+360)%360;}void set_scale(int x,int y){scale=x;yscale=y;}void set_shear(int x,int y){xshear=x;yshear=y;}
 void set_horizontal_flip(bool n){h=n;}void set_vertical_flip(bool n){v=n;}
 bool identity()const{return rotation==0&&scale==100&&yscale==100&&xshear==0&&yshear==0&&!h&&!v;}
};
using Attributes=affine_mat_attributes;
bool matrix_fail=false,palette_fail=false;
struct sprite_affine_mat_ptr {
 std::shared_ptr<Attributes> value=std::make_shared<Attributes>();
 const Attributes& attributes()const{return *value;}
 static optional<sprite_affine_mat_ptr> create_optional(const Attributes& a) { if(matrix_fail)return {};sprite_affine_mat_ptr p;*p.value=a;return p; }
};
struct Palette { std::vector<int> colors{1,2,3,4};int bpp=4,rotate=0,start=1,size=3;bool invert=false;double gray=0,hue=0,fade=0;int tint=0; };
struct sprite_palette_item { std::vector<int> colors; int bpp; sprite_palette_item(std::vector<int> c,int b):colors(c),bpp(b){} };
struct sprite_palette_ptr {
 std::shared_ptr<Palette> value=std::make_shared<Palette>();
 int bpp()const{return value->bpp;} int colors_count()const{return int(value->colors.size());}auto colors()const{return value->colors;}
 bool inverted()const{return value->invert;}void set_inverted(bool v){value->invert=v;}
 double grayscale_intensity()const{return value->gray;}void set_grayscale_intensity(double v){value->gray=v;}
 double hue_shift_intensity()const{return value->hue;}void set_hue_shift_intensity(double v){value->hue=v;}
 double fade_intensity()const{return value->fade;}int fade_color()const{return value->tint;}void set_fade(int c,double v){value->tint=c;value->fade=v;}
 int rotate_range_start()const{return value->start;}int rotate_range_size()const{return value->size;}int rotate_count()const{return value->rotate;}
 void set_rotate_range(int a,int b){value->start=a;value->size=b;}void set_rotate_count(int v){value->rotate=v;}
 static optional<sprite_palette_ptr> create_new_optional(const sprite_palette_item& i) {if(palette_fail)return {};sprite_palette_ptr p;p.value->colors=i.colors;p.value->bpp=i.bpp;return p;}
};
struct Tiles {int count=8;int graphics_count()const{return count;}};
struct Sprite {
 int affine_writes=0,tile_writes=0; optional<sprite_affine_mat_ptr> matrix; sprite_palette_ptr colors;bool h=false,v=false,shown=true;int priority=2,z=0,tile=0,position=0;
 const auto& affine_mat()const{return matrix;}void set_affine_mat(const optional<sprite_affine_mat_ptr>& a){++affine_writes;matrix=a;}
 auto& palette(){return colors;}const auto& palette()const{return colors;}void set_palette(const sprite_palette_ptr& p){colors=p;}
 bool horizontal_flip()const{return matrix?matrix->value->h:h;}bool vertical_flip()const{return matrix?matrix->value->v:v;}
 void set_horizontal_flip(bool f){if(matrix)matrix->value->h=f;else h=f;}void set_vertical_flip(bool f){if(matrix)matrix->value->v=f;else v=f;}
 int rotation_angle()const{return matrix?matrix->value->rotation:0;}
 int horizontal_scale()const{return matrix?matrix->value->scale:100;}int vertical_scale()const{return matrix?matrix->value->yscale:100;}
 int horizontal_shear()const{return matrix?matrix->value->xshear:0;}int vertical_shear()const{return matrix?matrix->value->yshear:0;}
 int double_size_mode()const{return 0;}void set_double_size_mode(int){}
 int bg_priority()const{return priority;}int z_order()const{return z;}void set_bg_priority(int n){priority=n;}void set_z_order(int n){z=n;}
 bool visible()const{return shown;}void set_tiles(const Tiles&,int n){++tile_writes;tile=n;}
};
}
int key_reads=0;
struct SpriteAnimationDefinition {const char* state_id;const char* animation_id;int frames_count;const int* frames;const char* animation_key=nullptr;bool flip_right_to_create_left_frames=false;const char* state_name=nullptr;const char* key()const{++key_reads;return animation_key?animation_key:animation_id;}};
struct Sprites {const SpriteAnimationDefinition* animations;int animations_count;int parts=2;int idle_frame=0;};
struct Scene{};
namespace actor_motion {
bool same_text(const char* a,const char* b){return a&&b&&!strcmp(a,b);}
bool clamp_destination(const Scene&,const Sprites&,int& x,int& y){return x>=0&&y>=0;}
}
bool animation_frames_fit_composite(const SpriteAnimationDefinition& a,int count,int parts){for(int i=0;i<a.frames_count;++i)if(a.frames[i]<0||a.frames[i]+parts>count)return false;return true;}
struct ActorManager {static ActorManager& instance(){static ActorManager a;return a;}void set_position_by_id(const std::string&,int,int){}};
struct Tween {bool active=true;};struct Effects {Tween channels[3];}sprite_effect_states[3];
${contract}
struct ActorBlendEventData {const char* actor_id;bool enabled;};
struct GraphicsManager {
 actor_animation::LookupCache<4> copied_animation_lookup;
 ActorFlipState sprite_flip_states[4];
 int sprite_group_scale_percent[4]={};
 int sprite_group_scale_y_percent[4]={};
 int flip_writes=0;
 void apply_sprite_group_flip(int root){++flip_writes;for(int p=0;p<sprite_group_parts(root);++p){sprites[root+p]->set_horizontal_flip(sprite_flip_states[root].effective_x());sprites[root+p]->set_vertical_flip(sprite_flip_states[root].effective_y());}}
 int sprite_count=4,player_slot=0,actor_count=1,actor_slots[1]={2};
 std::string actor_ids[1]={"765cbe13-0057-4e2a-8b7d-e3fb46d2af39"};
 std::optional<bn::Sprite> sprites[4]={bn::Sprite{},bn::Sprite{},bn::Sprite{},bn::Sprite{}};
 const Sprites* sprite_resources[4]={};
 const SpriteAnimationDefinition* sprite_animations[4]={}; const char* sprite_main_states[4]={};
 int sprite_animation_frames[4]={},sprite_animation_updates[4]={},sprite_animation_speeds[4]={},sprite_animation_modes[4]={};bool sprite_animation_reverse[4]={};
 std::optional<bn::Tiles> sprite_tiles_items[4]={bn::Tiles{},bn::Tiles{},bn::Tiles{},bn::Tiles{}};
 int player_world_x=50,player_world_y=70,actor_world_x[1]={10},actor_world_y[1]={20},actor_direction_override[1]={1};
 std::string player_direction="left";const char* player_diagonal_direction=nullptr;
 struct Physics {int x=10,y=20,direction=1;}actor_physics_state[1];
 struct Residence {int x=10,y=20;bool blend=false,visible=true;}residence;
 bool player_blend=true;
 Scene scene;Scene* currentScene=&scene;
 Residence* actor_residence(const char* id){return actor_ids[0]==id?&residence:nullptr;}
 int sprite_group_parts(int slot){return sprite_resources[slot]->parts;}
 int read_numeric_actor_property(const char* id,int field){bool p=actor_motion::same_text(id,"__PLAYER__");return field==0?(p?player_world_x:actor_world_x[0]):field==1?(p?player_world_y:actor_world_y[0]):p?(player_direction=="up"?0:player_direction=="right"?1:player_direction=="down"?2:3):actor_direction_override[0];}
 void set_sprite_group_position(int root,int x,int y){for(int i=0;i<sprite_group_parts(root);++i)sprites[root+i]->position=x+y;}
 bool set_actor_visible(const char* id,bool v){int root=actor_motion::same_text(id,"__PLAYER__")?0:2;for(int i=0;i<2;++i)sprites[root+i]->shown=v;if(root==2)residence.visible=v;return true;}
 bool set_actor_blend(const ActorBlendEventData& d){if(actor_motion::same_text(d.actor_id,"__PLAYER__"))player_blend=d.enabled;else residence.blend=d.enabled;return true;}
 bool copy_actor_properties(const ActorCopyPropertiesEventData&);
};
${method}
int main(){
const int frames[]={0,2,4};const SpriteAnimationDefinition clips[]={{"main","idle",3,frames}};
Sprites resource{clips,1};GraphicsManager g;for(int i=0;i<4;++i){g.sprite_resources[i]=&resource;g.sprite_animations[i]=clips;}
const char* target=g.actor_ids[0].c_str();
g.sprites[0]->matrix=bn::sprite_affine_mat_ptr{};g.sprites[0]->matrix->value->scale=180;g.sprites[0]->matrix->value->rotation=45;g.sprites[0]->set_horizontal_flip(true);
g.sprites[0]->shown=false;g.sprites[0]->priority=1;g.sprites[0]->z=4;
g.sprites[0]->colors.value->colors[1]=9;g.sprites[0]->colors.set_fade(42,0.5);g.sprites[0]->colors.set_grayscale_intensity(0.3);
g.sprite_animation_frames[0]=1;g.sprite_animation_updates[0]=2;g.sprite_animation_speeds[0]=6;g.sprite_animation_modes[0]=2;g.sprite_animation_reverse[0]=true;
assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ALL}));
assert(g.actor_world_x[0]==50&&g.actor_world_y[0]==70&&g.residence.x==50&&g.actor_physics_state[0].x==50);
for(int i=2;i<4;++i){assert(g.sprites[i]->tile==2+i-2);assert(g.sprites[i]->priority==1&&g.sprites[i]->z==4&&!g.sprites[i]->visible());assert(g.sprites[i]->matrix->value->scale==180&&g.sprites[i]->horizontal_flip());assert(g.sprite_animation_frames[i]==1&&g.sprite_animation_modes[i]==2&&g.sprite_animation_reverse[i]);}
assert(g.residence.blend&&!g.residence.visible&&g.actor_direction_override[0]==3);
assert(g.sprites[2]->colors.value->colors[1]==9&&g.sprites[2]->colors.fade_intensity()==0.5);
assert(!sprite_effect_states[0].channels[0].active&&!sprite_effect_states[0].channels[2].active&&sprite_effect_states[2].channels[0].active);
// Palette and transform snapshots do not track later source edits.
g.sprites[0]->colors.value->colors[1]=5;g.sprites[0]->matrix->value->scale=100;
assert(g.sprites[2]->colors.value->colors[1]==9&&g.sprites[2]->matrix->value->scale==180);
g.player_world_x=60;assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_POSITION}));assert(g.actor_world_x[0]==60&&g.sprites[2]->colors.value->colors[1]==9);
// Resource exhaustion and incompatibility must leave every selected destination value intact.
g.player_world_x=90;bn::palette_fail=true;assert(!g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ALL}));assert(g.actor_world_x[0]==60);bn::palette_fail=false;
bn::matrix_fail=true;assert(!g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ALL}));assert(g.actor_world_x[0]==60);bn::matrix_fail=false;
Sprites incompatible{nullptr,0};g.sprite_resources[2]=&incompatible;assert(!g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ALL}));assert(g.actor_world_x[0]==60);g.sprite_resources[2]=&resource;
g.sprite_tiles_items[3]->count=2;assert(!g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ALL}));g.sprite_tiles_items[3]->count=8;
g.sprites[2]->colors.value->bpp=8;assert(!g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ALL}));g.sprites[2]->colors.value->bpp=4;
assert(!g.copy_actor_properties({"__PLAYER__",target,0}));assert(!g.copy_actor_properties({"__PLAYER__",target,1<<22}));
assert(!g.copy_actor_properties({nullptr,target,ACTOR_COPY_ALL}));assert(!g.copy_actor_properties({"missing",target,ACTOR_COPY_ALL}));
assert(g.copy_actor_properties({target,target,ACTOR_COPY_ALL}));
// Player destination, a non-affine source, and one-part destinations are supported.
g.sprites[2]->matrix.reset();g.sprites[2]->h=false;g.sprites[2]->shown=true;
assert(g.copy_actor_properties({target,"__PLAYER__",ACTOR_COPY_TRANSFORM|ACTOR_COPY_VISIBILITY}));assert(!g.sprites[0]->matrix&&g.sprites[0]->shown);
Sprites one{clips,1,1};g.sprite_resources[2]=&one;assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ANIMATION}));
g.sprite_animations[0]=nullptr;one.idle_frame=3;assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ANIMATION}));assert(g.sprites[2]->tile==3&&!g.sprite_animations[2]);
// State-only uses the destination clip key in the source state; clip-only retains destination state.
const SpriteAnimationDefinition keyed[]={
 {"day","day-idle",3,frames,"idle"},{"night","night-idle",3,frames,"idle"},
 {"day","day-walk",3,frames,"walk"},{"night","night-walk",3,frames,"walk"}};
Sprites keyed_resource{keyed,4};g.sprite_resources[0]=&keyed_resource;g.sprite_resources[2]=&keyed_resource;
g.sprite_animations[0]=&keyed[3];g.sprite_animations[2]=&keyed[0];g.sprite_animation_frames[0]=1;g.sprite_animation_frames[2]=0;
assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ANIMATION_STATE}));assert(g.sprite_animations[2]==&keyed[1]&&g.sprite_animation_frames[2]==0);
g.sprite_animations[2]=&keyed[0];assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ANIMATION_CLIP}));assert(g.sprite_animations[2]==&keyed[2]&&g.sprite_animation_frames[2]==0);
g.sprite_resources[0]=&resource;
// Independently selected channels preserve the destination clip, axis, palette and tweens.
g.sprite_resources[2]=&resource;g.sprite_animations[0]=clips;
const SpriteAnimationDefinition opposite{"main","opposite",3,frames};g.sprite_animations[2]=&opposite;g.sprite_animations[3]=&opposite;
g.sprite_animation_frames[0]=2;g.sprite_animation_speeds[0]=9;g.sprite_animation_modes[2]=1;
assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ANIMATION_FRAME|ACTOR_COPY_ANIMATION_SPEED}));
assert(g.sprite_animations[2]==&opposite&&g.sprite_animation_frames[2]==2&&g.sprite_animation_speeds[2]==9&&g.sprite_animation_modes[2]==1);
const SpriteAnimationDefinition short_clip{"main","short",1,frames};g.sprite_animations[2]=&short_clip;
assert(!g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ANIMATION_FRAME|ACTOR_COPY_POSITION}));assert(g.actor_world_x[0]==60);
assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ANIMATION_SPEED}));g.sprite_animations[2]=&opposite;
g.actor_world_y[0]=27;g.player_world_x=31;assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_POSITION_X}));assert(g.actor_world_x[0]==31&&g.actor_world_y[0]==27);
g.sprites[0]->matrix=bn::sprite_affine_mat_ptr{};g.sprites[0]->matrix->value->rotation=80;g.sprites[0]->matrix->value->scale=190;
g.sprites[2]->matrix=bn::sprite_affine_mat_ptr{};g.sprites[2]->matrix->value->rotation=25;g.sprites[2]->matrix->value->scale=130;g.sprites[2]->matrix->value->xshear=12;
sprite_effect_states[0].channels[0].active=true;sprite_effect_states[0].channels[1].active=true;
assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ROTATION}));assert(g.sprites[2]->rotation_angle()==80&&g.sprites[2]->horizontal_scale()==130&&g.sprites[2]->horizontal_shear()==12);
assert(!sprite_effect_states[0].channels[0].active&&sprite_effect_states[0].channels[1].active);
g.sprites[0]->colors.set_fade(8,0.8);g.sprites[2]->colors.set_fade(2,0.2);g.sprites[2]->colors.set_grayscale_intensity(0.7);
sprite_effect_states[0].channels[2].active=true;
assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_PALETTE_COLORS}));assert(g.sprites[2]->palette().fade_intensity()==0.2&&g.sprites[2]->palette().grayscale_intensity()==0.7&&sprite_effect_states[0].channels[2].active);
assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_PALETTE_FADE}));assert(g.sprites[2]->palette().fade_intensity()==0.8&&g.sprites[2]->palette().grayscale_intensity()==0.7&&!sprite_effect_states[0].channels[2].active);
g.sprites[0]->colors.set_fade(0,0.0);assert(g.sprites[2]->palette().fade_intensity()==0.8);
// Inverted direction chooses the opposite semantic clip without flipping pixels.
const SpriteAnimationDefinition mirror_clips[]={
 {"main","up-uuid",3,frames,"moving-up-right"},
 {"main","down-uuid",3,frames,"moving-down-right"},
 {"main","left-uuid",3,frames,"idle-left"}};
Sprites mirror_resource{mirror_clips,3};g.sprite_resources[0]=&mirror_resource;g.sprite_resources[2]=&mirror_resource;
g.sprite_animations[0]=&mirror_clips[0];g.sprite_animations[2]=&mirror_clips[2];
g.sprite_animation_frames[0]=1;g.sprite_animation_frames[2]=0;
g.player_direction="up";g.sprite_flip_states[2].base_y=false;g.sprite_flip_states[2].vertical=false;
assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_DIRECTION|ACTOR_COPY_ANIMATION_CLIP|ACTOR_COPY_ANIMATION_FRAME,true}));
assert(g.sprite_animations[2]==&mirror_clips[1]&&g.sprite_animation_frames[2]==1&&g.actor_direction_override[0]==2&&!g.sprites[2]->vertical_flip());
assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ANIMATION_CLIP,false}));assert(g.sprite_animations[2]==&mirror_clips[0]);
g.sprite_animations[0]=&mirror_clips[2];assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ANIMATION_CLIP,true}));assert(g.sprite_animations[2]==&mirror_clips[2]);
g.sprite_animations[0]=&mirror_clips[0];
assert(g.copy_actor_properties({"__PLAYER__","__PLAYER__",ACTOR_COPY_DIRECTION|ACTOR_COPY_ANIMATION_CLIP,true}));
assert(g.player_direction=="down"&&g.sprite_animations[0]==&mirror_clips[1]);
assert(actor_copy::inverted_key_matches("moving-down-left","moving-up-left"));
assert(actor_copy::inverted_key_matches("idle-up","idle-down"));
assert(actor_copy::inverted_key_matches("moving-right","moving-right"));
assert(!actor_copy::inverted_key_matches("moving-up-right","moving-up-right"));
assert(!actor_copy::inverted_key_matches("idle-down","idle-upgrade"));
assert(actor_copy::inverted_direction(0)==2&&actor_copy::inverted_direction(2)==0&&actor_copy::inverted_direction(1)==1&&actor_copy::inverted_direction(3)==3);
Sprites missing_mirror{mirror_clips,1};g.sprite_resources[2]=&missing_mirror;g.sprite_animations[0]=&mirror_clips[0];
const auto before_clip=g.sprite_animations[2];const int before_x=g.actor_world_x[0];
assert(!g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ANIMATION_CLIP|ACTOR_COPY_POSITION,true}));assert(g.sprite_animations[2]==before_clip&&g.actor_world_x[0]==before_x);
// Category customization: independent axes and per-property inversion.
assert(actor_copy::inverted_key_matches("moving-down-left","moving-up-right",3));
assert(actor_copy::inverted_key_matches("idle-left","idle-right",1));
assert(actor_copy::inverted_direction(1,1)==3&&actor_copy::inverted_direction(0,1)==0);
g.sprite_resources[2]=&mirror_resource;g.sprite_resources[0]=&mirror_resource;
g.sprite_animations[0]=&mirror_clips[0];g.sprite_animations[2]=&mirror_clips[0];
g.sprite_flip_states[0].base_x=false;
// An auto-generated left clip reuses right tiles and the native horizontal flip.
SpriteAnimationDefinition generated[]={mirror_clips[0],mirror_clips[1]};generated[0].flip_right_to_create_left_frames=true;generated[1].flip_right_to_create_left_frames=true;
Sprites generated_resource{generated,2};g.sprite_resources[0]=&generated_resource;g.sprite_resources[2]=&generated_resource;g.sprite_animations[0]=&generated[0];g.sprite_animations[2]=&generated[0];
assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ANIMATION_CLIP,false,0,1,0}));
assert(g.sprite_animations[2]==&generated[0]&&g.sprites[2]->horizontal_flip());
g.sprite_flip_states[0].base_x=true;
assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ANIMATION_CLIP,false,0,3,0}));
assert(g.sprite_animations[2]==&generated[1]&&!g.sprites[2]->horizontal_flip());
g.player_direction="right";assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_DIRECTION,false,1,0,0}));assert(g.actor_direction_override[0]==3);
g.sprites[0]->matrix=bn::sprite_affine_mat_ptr{};g.sprites[0]->matrix->value->rotation=45;g.sprites[0]->matrix->value->xshear=12;g.sprites[0]->matrix->value->yshear=-7;
g.sprites[0]->shown=true;g.player_blend=true;g.sprites[0]->set_horizontal_flip(false);g.sprites[0]->set_vertical_flip(true);
const int custom=ACTOR_COPY_ROTATION|ACTOR_COPY_SHEAR|ACTOR_COPY_HORIZONTAL_FLIP|ACTOR_COPY_VERTICAL_FLIP|ACTOR_COPY_VISIBILITY|ACTOR_COPY_BLEND;
assert(g.copy_actor_properties({"__PLAYER__",target,custom,false,0,0,custom}));
assert(g.sprites[2]->rotation_angle()==315&&g.sprites[2]->horizontal_shear()==-12&&g.sprites[2]->vertical_shear()==7);
assert(g.sprites[2]->horizontal_flip()&&!g.sprites[2]->vertical_flip()&&!g.sprites[2]->visible()&&!g.residence.blend);
assert(!g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_DIRECTION,false,4,0,0}));
assert(!g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_DIRECTION,false,0,0,ACTOR_COPY_PALETTE_COLORS}));
// Continuous mirror copies leave unchanged matrices, tiles and flip layout alone.
g.sprites[0]->matrix.reset();g.sprites[2]->matrix.reset();g.sprites[3]->matrix.reset();
g.sprites[0]->h=false;g.sprites[0]->v=false;g.sprite_flip_states[0]=ActorFlipState{};
g.sprite_flip_states[2]=ActorFlipState{};g.sprite_flip_states[2].vertical=true;g.apply_sprite_group_flip(2);
g.sprite_animations[0]=&generated[0];g.sprite_animations[2]=&generated[1];g.sprite_animations[3]=&generated[1];
const int continuous=ACTOR_COPY_ANIMATION|ACTOR_COPY_TRANSFORM;
assert(g.copy_actor_properties({"__PLAYER__",target,continuous,false,0,2,0}));
const int affine_writes=g.sprites[2]->affine_writes,flip_writes=g.flip_writes,tile_writes=g.sprites[2]->tile_writes;
const int warm_key_reads=key_reads;
for(int repeat=0;repeat<60;++repeat)assert(g.copy_actor_properties({"__PLAYER__",target,continuous,false,0,2,0}));
assert(key_reads==warm_key_reads);
assert(g.sprites[2]->affine_writes==affine_writes&&g.flip_writes==flip_writes&&g.sprites[2]->tile_writes==tile_writes&&g.sprites[2]->vertical_flip());
// Left-facing movement can reuse right-facing tiles; cached hits must retain
// that horizontal flip and still reject an incompatible destination sheet.
g.sprite_flip_states[0].base_x=true;g.sprites[0]->h=true;
assert(g.copy_actor_properties({"__PLAYER__",target,continuous,false,0,2,0}));
const int left_key_reads=key_reads;
for(int repeat=0;repeat<120;++repeat)assert(g.copy_actor_properties({"__PLAYER__",target,continuous,false,0,2,0}));
assert(key_reads==left_key_reads&&g.sprites[2]->horizontal_flip()&&g.sprites[2]->vertical_flip());
g.sprite_tiles_items[2]->count=1;
assert(!g.copy_actor_properties({"__PLAYER__",target,continuous,false,0,2,0}));
g.sprite_tiles_items[2]->count=8;
// Palette variants can have their own state UUIDs and equivalent clip keys.
const int variant_frames[]={0,2};
const SpriteAnimationDefinition light{"light-default","light-up",2,variant_frames,"idle-up",false,"Default"};
const SpriteAnimationDefinition dark[]={
 {"dark-default","dark-down",2,variant_frames,"idle-down",false,"Default"},
 {"dark-default","dark-right",2,variant_frames,"idle-right",false,"Default"},
 {"other-default","other-down",2,variant_frames,"idle-down",false,"Default"},
};
Sprites light_sprite{&light,1}, dark_sprite{dark,2}, ambiguous_sprite{dark,3};
g.sprite_resources[0]=&light_sprite;g.sprite_resources[2]=&dark_sprite;
g.sprite_animations[0]=&light;g.sprite_animations[2]=&dark[1];g.sprite_animation_frames[0]=1;
const auto dark_palette=g.sprites[2]->palette().value;
assert(g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ANIMATION,true}));
assert(g.sprite_main_states[2]==dark[0].state_id&&g.sprite_animations[2]==&dark[0]&&g.sprite_animation_frames[2]==1);
assert(g.sprites[2]->palette().value==dark_palette);
g.sprite_resources[2]=&ambiguous_sprite;
assert(!g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ANIMATION,true}));
g.sprites[2].reset();assert(!g.copy_actor_properties({"__PLAYER__",target,ACTOR_COPY_ALL}));
}
`;
  const file = path.join(temp, 'main.cpp'), exe = path.join(temp, 'test.exe');
  fs.writeFileSync(file, cpp);
  const build = spawnSync(process.env.CXX || 'g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', '-I', 'tools/butano/template/include', file, '-o', exe], { encoding: 'utf8', windowsHide: true });
  assert.equal(build.status, 0, build.error?.message ?? build.stdout + build.stderr);
  const run = spawnSync(exe, [], { encoding: 'utf8', windowsHide: true });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  console.log('Native actor copy passed: selective snapshots, composite parts, independent palettes/matrices, player, tween cancellation, incompatible clips and allocation failures without partial writes.');
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
