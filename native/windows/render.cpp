#include "app.h"
#include <functional>
#include <wincrypt.h>

namespace {
ComPtr<ICoreWebView2Controller> controller;
ComPtr<ICoreWebView2> view;
HWND surface;
int active, width, height, scale;
bool polling, fullPage, finished;
ULONGLONG deadline;
std::string bootstrap;

void validate() {
    require(width > 0 && height > 0 && (scale == 1 || scale == 2 || scale == 4));
    require(std::max(width,height) <= 16384/scale && width*height*scale*scale <= 64000000);
}

void failed() {
    previewId = 0;
    finished = true;
}

void protocol(LPCWSTR method, Json params, std::function<void()> next) {
    check(view->CallDevToolsProtocolMethod(method,wide(params.dump()).c_str(),
        Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
            [id=active,next](HRESULT hr, LPCWSTR) -> HRESULT {
                if (active != id) return S_OK;
                try { check(hr); next(); } catch (...) { failed(); }
                return S_OK;
            }).Get()));
}

void bounds() {
    validate();
    SetWindowPos(surface, HWND_BOTTOM, 0, 0, width*scale, height*scale, SWP_NOACTIVATE);
    check(controller->put_Bounds({0,0,width*scale,height*scale}));
}

void capture() {
    ComPtr<IStream> stream;
    check(CreateStreamOnHGlobal(nullptr,TRUE,&stream));
    check(view->CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,stream.Get(),
        Callback<ICoreWebView2CapturePreviewCompletedHandler>(
            [id=active,stream](HRESULT hr) -> HRESULT {
                if (active != id) return S_OK;
                try {
                    check(hr);
                    STATSTG stat{};
                    check(stream->Stat(&stat,STATFLAG_NONAME));
                    auto size = stat.cbSize.LowPart;
                    require(size >= 24);
                    check(stream->Seek({},STREAM_SEEK_SET,nullptr));
                    std::vector<BYTE> bytes(size);
                    ULONG count;
                    check(stream->Read(bytes.data(),size,&count));
                    require(count == size);
                    auto pixelSize = [&](int offset) {
                        return (bytes[offset+2] << 8) | bytes[offset+3];
                    };
                    require(pixelSize(16) == width*scale && pixelSize(20) == height*scale);
                    constexpr DWORD flags = CRYPT_STRING_BASE64 | CRYPT_STRING_NOCRLF;
                    require(CryptBinaryToStringA(bytes.data(),size,flags,nullptr,&count));
                    preview.resize(count);
                    require(CryptBinaryToStringA(bytes.data(),size,flags,preview.data(),&count));
                    preview.resize(count);
                    previewId = id;
                    finished = true;
                } catch (...) { failed(); }
                return S_OK;
            }).Get()));
}
void load() {
    std::ifstream file(appDir/L"frame.html",std::ios::binary);
    std::string shell(std::istreambuf_iterator<char>(file), {});
    shell.insert(shell.find('>')+1,fullPage ? "<html data-defer data-long>" : "<html data-defer>");
    check(view->NavigateToString(wide(shell).c_str()));
}

void setup(ICoreWebView2Controller* host, bool transparent) {
    controller = host;
    check(host->get_CoreWebView2(&view));
    ComPtr<ICoreWebView2Controller3> dpi;
    check(controller.As(&dpi));
    check(dpi->put_ShouldDetectMonitorScaleChanges(FALSE));
    check(dpi->put_RasterizationScale(scale));
    bounds();
    ComPtr<ICoreWebView2Settings> settings;
    check(view->get_Settings(&settings));
    check(settings->put_IsWebMessageEnabled(FALSE));
    check(settings->put_AreHostObjectsAllowed(FALSE));
    check(settings->put_AreDefaultScriptDialogsEnabled(FALSE));
    check(settings->put_AreDevToolsEnabled(FALSE));
    EventRegistrationToken token{};
    check(view->add_NewWindowRequested(Callback<ICoreWebView2NewWindowRequestedEventHandler>(
        [](auto*,auto* e) { return e->put_Handled(TRUE); }).Get(),&token));
    check(view->add_PermissionRequested(Callback<ICoreWebView2PermissionRequestedEventHandler>(
        [](auto*,auto* e) { return e->put_State(COREWEBVIEW2_PERMISSION_STATE_DENY); }).Get(),&token));
    auto restrictNavigation = Callback<ICoreWebView2NavigationStartingEventHandler>(
        [](auto*,auto* e) -> HRESULT {
            LPWSTR raw = nullptr;
            e->get_Uri(&raw);
            std::wstring_view url(raw ? raw : L"");
            bool allow = url == L"about:blank" || url == L"about:srcdoc";
            CoTaskMemFree(raw);
            return e->put_Cancel(!allow);
        });
    check(view->add_NavigationStarting(Callback<ICoreWebView2NavigationStartingEventHandler>(
        [first=true](auto*, auto* e) mutable {
            bool cancel = !first;
            first = false;
            return e->put_Cancel(cancel);
        }).Get(),&token));
    check(view->add_FrameNavigationStarting(restrictNavigation.Get(),&token));
    check(view->AddWebResourceRequestedFilter(L"*",COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL));
    check(view->add_WebResourceRequested(Callback<ICoreWebView2WebResourceRequestedEventHandler>(
        [](auto*,auto* e) -> HRESULT {
            ComPtr<ICoreWebView2WebResourceResponse> blocked;
            environment->CreateWebResourceResponse(nullptr,403,L"Blocked",L"",&blocked);
            return e->put_Response(blocked.Get());
        }).Get(),&token));
    check(view->add_NavigationCompleted(Callback<ICoreWebView2NavigationCompletedEventHandler>(
        [id=active](auto*,auto* e) -> HRESULT {
            if (active != id || bootstrap.empty()) return S_OK;
            BOOL ok = FALSE;
            e->get_IsSuccess(&ok);
            if (!ok || FAILED(view->ExecuteScript(wide(bootstrap).c_str(),nullptr))) failed();
            else polling = true;
            bootstrap.clear();
            return S_OK;
        }).Get(),&token));
    protocol(L"Network.emulateNetworkConditions",{{"offline",true},{"latency",0},{"downloadThroughput",-1},{"uploadThroughput",-1}},
        [transparent]() {
            if (!transparent) return load();
            protocol(L"Emulation.setDefaultBackgroundColorOverride",{{"color",{{"r",0},{"g",0},{"b",0},{"a",0}}}},
                load);
        });
}
}

void stopRender() {
    finished = false;
    active = 0;
    polling = false;
    KillTimer(window,1);
    bootstrap.clear();
    if (controller) controller->Close();
    view.Reset();
    controller.Reset();
    if (surface) DestroyWindow(surface);
    surface = nullptr;
}

void tick() {
    if (!active) return;
    // Close only after the COM callback returns to the window message loop.
    if (finished) {
        int id = active;
        stopRender();
        if (previewId == id) reply(id,{{"token",id},{"png",preview}});
        else reply(id,nullptr,"Render failed");
        return;
    }
    if (GetTickCount64() > deadline) return failed();
    if (!polling) return;
    polling = false;
    if (FAILED(view->ExecuteScript(L"({...document.documentElement.dataset})",
        Callback<ICoreWebView2ExecuteScriptCompletedHandler>(
            [id=active](HRESULT hr, LPCWSTR raw) -> HRESULT {
                if (active != id) return S_OK;
                try {
                    check(hr);
                    auto state = Json::parse(utf8(raw));

                    auto status = state.value("render","");
                    require(status != "failed");
                    if (fullPage && state.contains("height")) {
                        int measured = std::stoi(state.at("height").get<std::string>());
                        if (height != measured) {
                            height = measured;
                            bounds();
                            polling = true;
                            return S_OK;
                        }
                    }
                    if (status == "ready") capture();
                    else polling = true;
                } catch (...) { failed(); }
                return S_OK;
            }).Get()))) failed();
}

void render(int id, const Json& args) {
    stopRender();
    const auto& canvas = args.at("canvas");
    width = canvas.at("width");
    height = canvas.at("height");
    scale = canvas.at("scale");
    fullPage = canvas.at("fullPage");
    bool transparent = canvas.at("transparent");
    validate();
    const auto& source = args.at("html");
    require(source.get_ref<const std::string&>().size() <= 8388608);
    auto nonce = args.at("scripts").get<bool>() ? "" : uniqueId();
    // Pass the document as a JSON string after navigation (NavigateToString has a size limit).
    bootstrap = "document.getElementById('source').value=" + source.dump() + ";startPreview('" + nonce + "')";
    surface = CreateWindowW(L"STATIC",nullptr,WS_CHILD|WS_VISIBLE|WS_DISABLED,0,0,width,height,
        window,nullptr,GetModuleHandleW(nullptr),nullptr);
    require(surface != nullptr);
    SetWindowPos(surface,HWND_BOTTOM,0,0,width,height,SWP_NOACTIVATE);
    active = id;
    deadline = GetTickCount64()+12000;
    SetTimer(window,1,50,nullptr);
    if (FAILED(environment->CreateCoreWebView2Controller(surface,
        Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
            [id,transparent](HRESULT hr, ICoreWebView2Controller* host) -> HRESULT {
                if (id != active) { if (host) host->Close(); return S_OK; }
                try { check(hr); setup(host,transparent); } catch (...) { failed(); }
                return S_OK;
            }).Get()))) failed();
}
