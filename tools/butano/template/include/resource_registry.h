#ifndef RESOURCE_REGISTRY_H
#define RESOURCE_REGISTRY_H

#include "resource_types.h"
#include "bn_string.h"

// // Função para buscar recurso pelo nome
// const Resource* get_resource_by_name(const char* name);

// // Função para buscar recurso pelo ID
// const Resource* get_resource_by_id(const bn::string<64>& resource_id);

// // Função para buscar recurso pelo ID e tipo
// const Resource* get_resource_by_id_and_type(const bn::string<64>& resource_id, ResourceType type);

// FUNCOES PARA BACKGROUND
const Backgrounds* get_background_by_name(const char* name);
const Backgrounds* get_background_by_id(const bn::string<64>& background_id);
const Backgrounds* get_background_by_id_and_type(const bn::string<64>& background_id, ResourceType type);
const BackgroundPalette* get_background_palette_by_id(const bn::string<64>& palette_id);
const char* get_default_palette_id(int slot);
int get_slot_palette_binding(const bn::string<64>& name, int marker);

// FUNCOES PARA SCENE
const Scenes* get_scene_by_name(const char* name);
const Scenes* get_scene_by_id(const bn::string<64>& scene_id);
const Scenes* get_first_scene();
const Scenes* get_scene_by_id_and_type(const bn::string<64>& scene_id, ResourceType type);

// FUNCOES PARA SPRITE
const Sprites* get_sprite_by_name(const char* name);
const Sprites* get_sprite_by_id(const bn::string<64>& sprite_id);
const Sprites* get_animated_image_sprite(const char* asset, bool portrait, bool ui = false);

// FUNCOES PARA SETTINGS
const Settings* get_settings();
const ScriptDefinition* get_script_by_id(const char* script_id);
const Scenes* get_scene_by_save_key(uint32_t key);
const Sprites* get_sprite_by_save_key(uint32_t key);
const GameSavePoint* get_game_save_point(uint32_t key);

// FUNCOES PARA VARIABLES
void initialize_variables();

// FUNCOES PARA TILEMAP ....


#endif // RESOURCE_REGISTRY_H
