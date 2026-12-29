#pragma once
#include <windows.h>
#include <wrl.h>
#include <WebView2.h>
#include <filesystem>
#include <fstream>
#include <map>
#include <json.hpp>
using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;
using Json = nlohmann::json;
namespace fs = std::filesystem;
using namespace std::string_literals;

inline void require(bool ok) {
    if (!ok) throw std::runtime_error("操作失败，请检查文件、权限或画布尺寸");
}
inline void check(HRESULT hr) { require(SUCCEEDED(hr)); }
inline std::wstring wide(const std::string& s) {
    if (s.empty()) return {};
    int n = int(s.size());
    std::wstring w(MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, s.data(), n, nullptr, 0), 0);
    require(MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, s.data(), n, w.data(), int(w.size())) > 0);
    return w;
}
inline std::string utf8(const std::wstring& w) {
    if (w.empty()) return {};
    int n = int(w.size());
    std::string s(WideCharToMultiByte(CP_UTF8, 0, w.data(), n, nullptr, 0, nullptr, nullptr), 0);
    require(WideCharToMultiByte(CP_UTF8, 0, w.data(), n, s.data(), int(s.size()), nullptr, nullptr) > 0);
    return s;
}
inline std::string uniqueId() {
    GUID g{};
    check(CoCreateGuid(&g));
    wchar_t id[40];
    StringFromGUID2(g, id, 40);
    return utf8(id).substr(1, 36);
}
inline HWND window;
inline fs::path appDir;
inline ComPtr<ICoreWebView2Environment> environment;
inline int previewId;
inline std::string preview;
void reply(int id, const Json& value, const std::string& error = {});
Json workspace(const std::string& op, const Json& args);
void render(int id, const Json& args);
void tick();
void stopRender();
