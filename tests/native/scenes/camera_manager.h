#pragma once
class CameraManager {
public:
    int updates = 0;
    static CameraManager& instance() { static CameraManager value; return value; }
    void update() { ++updates; }
};
