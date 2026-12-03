#pragma once
#include "resource_types.h"
const ScriptDefinition* get_script_by_id(const char* script_id);
inline const Settings* get_settings() { return nullptr; }
inline void initialize_variables() {}
