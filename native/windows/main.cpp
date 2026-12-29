#include <windows.h>

extern "C" __declspec(dllimport) int WINAPI RunDesigner();

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR, int) {
    return RunDesigner();
}
