#pragma once
namespace bn {
class color { public: explicit color(int value): _value(value) {} int data() const { return _value; } private: int _value; };
namespace bg_palettes { inline void set_transparent_color(color) {} }
}
