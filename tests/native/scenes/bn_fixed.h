#pragma once
namespace bn {
class fixed {
    int value = 0;
public:
    constexpr fixed() = default;
    constexpr fixed(int integer): value(integer * scale()) {}
    static constexpr int scale() { return 256; }
    static constexpr fixed from_data(int data) { fixed result; result.value = data; return result; }
    constexpr int data() const { return value; }
    friend constexpr bool operator<(fixed left, fixed right) { return left.value < right.value; }
    friend constexpr bool operator>(fixed left, fixed right) { return left.value > right.value; }
    friend constexpr bool operator==(fixed left, fixed right) { return left.value == right.value; }
    friend constexpr bool operator!=(fixed left, fixed right) { return !(left == right); }
};
}
