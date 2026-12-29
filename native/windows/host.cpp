#include "app.h"
#include <shlobj.h>

namespace {
ComPtr<ICoreWebView2Controller> controller;
ComPtr<ICoreWebView2> editor;
constexpr auto entry = L"https://editor.invalid/index.html";
constexpr UINT dispatch = WM_APP + 1;

void resize() {
    RECT bounds{};
    GetClientRect(window, &bounds);
    if (controller) controller->put_Bounds(bounds);
}

void fail() {
    MessageBoxW(window, L"无法启动编辑器。请检查 WebView2 Runtime 和应用文件。", L"LPictureDesigner", MB_ICONERROR);
    PostQuitMessage(1);
}

bool trusted(LPWSTR uri) {
    std::wstring_view url(uri ? uri : L"");
    bool valid = url.substr(0,url.find(L'#')) == entry;
    CoTaskMemFree(uri);
    return valid;
}

void setup(ICoreWebView2Controller* host) {
    controller = host;
    check(host->get_CoreWebView2(&editor));
    resize();
    ComPtr<ICoreWebView2_3> view;
    check(editor.As(&view));
    check(view->SetVirtualHostNameToFolderMapping(L"editor.invalid", (appDir/L"gui").c_str(),
        COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_DENY));
    ComPtr<ICoreWebView2Settings> settings;
    check(editor->get_Settings(&settings));
    settings->put_AreDevToolsEnabled(FALSE);
    settings->put_AreDefaultContextMenusEnabled(FALSE);
    EventRegistrationToken token{};
    check(editor->add_NavigationStarting(Callback<ICoreWebView2NavigationStartingEventHandler>(
        [](auto*, auto* event) {
            LPWSTR uri = nullptr;
            event->get_Uri(&uri);
            return event->put_Cancel(!trusted(uri));
        }).Get(), &token));
    check(editor->add_NewWindowRequested(Callback<ICoreWebView2NewWindowRequestedEventHandler>(
        [](auto*, auto* event) { return event->put_Handled(TRUE); }).Get(), &token));
    check(editor->add_WebMessageReceived(Callback<ICoreWebView2WebMessageReceivedEventHandler>(
        [](auto*, auto* event) -> HRESULT {
            LPWSTR uri = nullptr, raw = nullptr;
            event->get_Source(&uri);
            if (!trusted(uri)) return S_OK;
            // Modal file dialogs must run outside the WebView2 callback.
            if (SUCCEEDED(event->get_WebMessageAsJson(&raw)) &&
                !PostMessageW(window,dispatch,0,reinterpret_cast<LPARAM>(raw))) CoTaskMemFree(raw);
            return S_OK;
        }).Get(), &token));
    check(editor->Navigate(entry));
}

LRESULT CALLBACK proc(HWND hwnd, UINT msg, WPARAM w, LPARAM l) {
    switch (msg) {
    case WM_SIZE: resize(); return 0;
    case WM_DPICHANGED: {
        auto rect = reinterpret_cast<RECT*>(l);
        SetWindowPos(hwnd,nullptr,rect->left,rect->top,rect->right-rect->left,rect->bottom-rect->top,SWP_NOZORDER);
        return 0;
    }
    case dispatch: {
        auto raw = reinterpret_cast<LPWSTR>(l);
        int id = 0;
        try {
            auto message = Json::parse(utf8(raw));
            id = message.at("id");
            auto op = message.at("op").get<std::string>();
            const auto& args = message.at("args");
            if (op == "render") render(id,args);
            else reply(id,workspace(op,args));
        } catch (const std::runtime_error& e) {
            reply(id,nullptr, dynamic_cast<const fs::filesystem_error*>(&e) ? "文件访问失败" : e.what());
        } catch (...) { reply(id,nullptr,"请求无效"); }
        CoTaskMemFree(raw);
        return 0;
    }
    case WM_TIMER: tick(); return 0;
    case WM_DESTROY: PostQuitMessage(0); return 0;
    }
    return DefWindowProcW(hwnd,msg,w,l);
}
}

void reply(int id, const Json& value, const std::string& error) {
    Json result = {{"id",id},{"value",value},{"error",error}};
    editor->PostWebMessageAsJson(wide(result.dump()).c_str());
}

extern "C" __declspec(dllexport) int WINAPI RunDesigner() {
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    if (FAILED(CoInitializeEx(nullptr,COINIT_APARTMENTTHREADED))) return 1;
    MSG msg{};
    try {
        wchar_t exe[32768];
        require(GetModuleFileNameW(nullptr,exe,32768) != 0);
        appDir = fs::path(exe).parent_path();
        require(fs::exists(appDir/L"gui/index.html") && fs::exists(appDir/L"frame.html"));
        WNDCLASSW wc{};
        wc.hInstance = GetModuleHandleW(nullptr);
        wc.lpfnWndProc = proc;
        wc.lpszClassName = L"LPictureDesigner";
        wc.hCursor = LoadCursorW(nullptr,IDC_ARROW);
        require(RegisterClassW(&wc) != 0);
        window = CreateWindowW(wc.lpszClassName,L"LPictureDesigner",WS_OVERLAPPEDWINDOW|WS_VISIBLE,
            CW_USEDEFAULT,CW_USEDEFAULT,CW_USEDEFAULT,CW_USEDEFAULT,nullptr,nullptr,wc.hInstance,nullptr);
        require(window != nullptr);
        PWSTR local = nullptr;
        check(SHGetKnownFolderPath(FOLDERID_LocalAppData,0,nullptr,&local));
        auto profile = fs::path(local)/L"LPictureDesigner/WebView2";
        CoTaskMemFree(local);
        check(CreateCoreWebView2EnvironmentWithOptions(nullptr,profile.c_str(),nullptr,
            Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
                [](HRESULT hr, ICoreWebView2Environment* env) -> HRESULT {
                    environment = env;
                    if (FAILED(hr) || FAILED(env->CreateCoreWebView2Controller(window,
                        Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
                            [](HRESULT status, ICoreWebView2Controller* host) -> HRESULT {
                                try { check(status); setup(host); } catch (...) { fail(); }
                                return S_OK;
                            }).Get()))) fail();
                    return S_OK;
                }).Get()));
    } catch (...) { fail(); }
    while (GetMessageW(&msg,nullptr,0,0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    stopRender();
    if (controller) controller->Close();
    editor.Reset();
    controller.Reset();
    environment.Reset();
    CoUninitialize();
    return int(msg.wParam);
}
