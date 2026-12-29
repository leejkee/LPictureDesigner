#include "app.h"
#include <shlobj.h>
#include <wincrypt.h>

namespace {
constexpr size_t limit = 8388608;
std::map<std::string, fs::path> imports, fonts;
constexpr auto roots = L"Software\\LPictureDesigner\\Projects";

std::string read(const fs::path& path) {
    auto size = fs::file_size(path);
    if (size > limit) throw std::runtime_error("单个文件超过 8 MiB");
    std::vector<BYTE> bytes(size);
    std::ifstream input(path, std::ios::binary);
    require(bool(input.read(reinterpret_cast<char*>(bytes.data()), size)));
    if (!size) return {};
    DWORD count = 0;
    constexpr DWORD flags = CRYPT_STRING_BASE64 | CRYPT_STRING_NOCRLF;
    require(CryptBinaryToStringA(bytes.data(), DWORD(size), flags, nullptr, &count));
    std::string text(count, 0);
    require(CryptBinaryToStringA(bytes.data(), DWORD(size), flags, text.data(), &count));
    text.resize(count);
    return text;
}

// Replace only after a successful close, without truncating hard links.
void write(const fs::path& path, const std::string& text, bool png = false) {
    DWORD size = 0;
    std::vector<BYTE> bytes;
    if (!text.empty()) {
        require(CryptStringToBinaryA(text.c_str(), 0, CRYPT_STRING_BASE64, nullptr, &size, nullptr, nullptr));
        require(png || size <= limit);
        bytes.resize(size);
        require(CryptStringToBinaryA(text.c_str(), 0, CRYPT_STRING_BASE64, bytes.data(), &size, nullptr, nullptr));
    }
    auto tmp = path.parent_path() / (uniqueId() + ".tmp");
    HANDLE file = CreateFileW(tmp.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW, 0, nullptr);
    require(file != INVALID_HANDLE_VALUE);
    DWORD done = 0;
    bool ok = !size || (WriteFile(file, bytes.data(), size, &done, nullptr) && done == size);
    if (!CloseHandle(file) || !ok || !MoveFileExW(tmp.c_str(), path.c_str(), MOVEFILE_REPLACE_EXISTING)) {
        DeleteFileW(tmp.c_str());
        require(false);
    }
}

fs::path selected(IShellItem* item) {
    PWSTR raw = nullptr;
    check(item->GetDisplayName(SIGDN_FILESYSPATH, &raw));
    fs::path path(raw);
    CoTaskMemFree(raw);
    return path;
}

std::string remember(const fs::path& path) {
    auto key = uniqueId();
    require(RegSetKeyValueW(HKEY_CURRENT_USER, roots, wide(key).c_str(), REG_SZ,
        path.c_str(), DWORD((path.native().size()+1)*sizeof(wchar_t))) == ERROR_SUCCESS);
    return key;
}

Json choose(bool folder, const Json& args) {
    ComPtr<IFileOpenDialog> dialog;
    check(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&dialog)));
    DWORD flags = FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST | FOS_NOCHANGEDIR;
    if (folder) flags |= FOS_PICKFOLDERS;
    else {
        flags |= FOS_FILEMUSTEXIST;
        if (args.at("multiple").get<bool>()) flags |= FOS_ALLOWMULTISELECT;
        auto type = args.at("types").at(0).get<std::string>();
        COMDLG_FILTERSPEC filter = type.starts_with("font") ? COMDLG_FILTERSPEC{L"字体", L"*.ttf;*.otf;*.ttc"}
            : type.starts_with("image") ? COMDLG_FILTERSPEC{L"图片", L"*.png;*.jpg;*.jpeg;*.webp;*.svg"}
            : COMDLG_FILTERSPEC{L"HTML", L"*.html;*.htm;*.txt"};
        check(dialog->SetFileTypes(1, &filter));
    }
    check(dialog->SetOptions(flags));
    auto hr = dialog->Show(window);
    if (hr == HRESULT_FROM_WIN32(ERROR_CANCELLED)) return nullptr;
    check(hr);
    ComPtr<IShellItemArray> items;
    check(dialog->GetResults(&items));
    DWORD count;
    check(items->GetCount(&count));
    Json result = Json::array();
    if (!folder) imports.clear();
    for (DWORD i = 0; i < count; ++i) {
        ComPtr<IShellItem> item;
        check(items->GetItemAt(i, &item));
        auto path = selected(item.Get());
        if (folder) {
            path = fs::canonical(path);
            require(path.root_name().native().size() == 2);
            return remember(path);
        }
        auto key = uniqueId();
        imports[key] = path;
        result.push_back({{"key",key},{"name",utf8(path.filename())}});
    }
    return result;
}

Json savePng(const Json& args) {
    require(previewId == args.at("token") && !preview.empty());
    ComPtr<IFileSaveDialog> dialog;
    check(CoCreateInstance(CLSID_FileSaveDialog, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&dialog)));
    COMDLG_FILTERSPEC filter{L"PNG", L"*.png"};
    check(dialog->SetFileTypes(1, &filter));
    check(dialog->SetDefaultExtension(L"png"));
    check(dialog->SetFileName(wide(args.at("filename")).c_str()));
    auto hr = dialog->Show(window);
    if (hr == HRESULT_FROM_WIN32(ERROR_CANCELLED)) return "cancelled";
    check(hr);
    ComPtr<IShellItem> item;
    check(dialog->GetResult(&item));
    auto path = selected(item.Get());
    require(!_wcsicmp(path.extension().c_str(), L".png"));
    write(path, preview, true);
    return "saved";
}

Json listFonts() {
    Json result = Json::array();
    fonts.clear();
    for (auto root : {HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER}) {
        HKEY key;
        if (RegOpenKeyExW(root, L"Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts", 0, KEY_READ, &key)) continue;
        wchar_t name[512], data[4096], system[MAX_PATH];
        GetWindowsDirectoryW(system, MAX_PATH);
        for (DWORD i = 0;; ++i) {
            DWORD n = 512, size = sizeof(data), type;
            auto rc = RegEnumValueW(key, i, name, &n, nullptr, &type, reinterpret_cast<BYTE*>(data), &size);
            if (rc == ERROR_NO_MORE_ITEMS) break;
            if (rc || type != REG_SZ || size >= sizeof(data)) continue;
            data[size/2] = 0;
            auto path = fs::path(system) / L"Fonts" / data;
            auto ext = path.extension().wstring();
            if (_wcsicmp(ext.c_str(),L".ttf") && _wcsicmp(ext.c_str(),L".otf") && _wcsicmp(ext.c_str(),L".ttc")) continue;
            std::error_code ec;
            auto bytes = fs::file_size(path, ec);
            if (ec) continue;
            auto id = std::to_string(std::hash<std::wstring>{}(path.native()));
            fonts[id] = path;
            auto label = utf8(name);
            auto family = label.substr(0, label.rfind(" ("));
            result.push_back({{"name",label},{"family",family},{"key",id},{"size",bytes},{"index",0},
                {"weight",family.find("Bold") != std::string::npos ? 700 : 400},
                {"italic",family.find("Italic") != std::string::npos}});
        }
        RegCloseKey(key);
    }
    return result;
}

void rejectLink(const fs::path& path) {
    auto flags = GetFileAttributesW(path.c_str());
    if (flags == INVALID_FILE_ATTRIBUTES) {
        auto error = GetLastError();
        require(error == ERROR_FILE_NOT_FOUND || error == ERROR_PATH_NOT_FOUND);
    } else require(!(flags & FILE_ATTRIBUTE_REPARSE_POINT));
}

fs::path resolve(const std::string& key, const std::string& relative) {
    wchar_t buffer[32768];
    DWORD size = sizeof(buffer);
    require(!RegGetValueW(HKEY_CURRENT_USER, roots, wide(key).c_str(), RRF_RT_REG_SZ, nullptr, buffer, &size));
    fs::path path(buffer);
    require(fs::is_directory(path));
    fs::path prefix;
    for (auto& part : path) {
        prefix /= part;
        if (prefix.is_absolute()) rejectLink(prefix);
    }
    if (relative.empty()) return path;
    require(relative.find_first_of("\\:<>\"|?*") == std::string::npos && relative.front() != '/');
    for (auto& part : fs::path(wide(relative))) {
        auto s = part.native();
        require(!s.empty() && s.back() != '.' && s.back() != ' ' &&
            std::none_of(s.begin(),s.end(),[](wchar_t c){ return c < 32; }));
        path /= part;
        rejectLink(path);
    }
    return path;
}

Json info(const fs::path& path) {
    rejectLink(path);
    bool dir = fs::is_directory(path);
    return {{"name", utf8(path.filename())}, {"directory",dir}, {"size",dir ? 0 : fs::file_size(path)}};
}
}

Json workspace(const std::string& op, const Json& args) {
    if (op == "directory" || op == "select") return choose(op == "directory", args);
    if (op == "export") return savePng(args);
    if (op == "fonts") return listFonts();
    if (op == "font") {
        if (fonts.empty()) listFonts();
        return read(fonts.at(args.at("key").get<std::string>()));
    }
    if (op == "import") return read(imports.at(args.at("key").get<std::string>()));
    auto root = args.at("root").get<std::string>();
    auto relative = args.at("path").get<std::string>();
    auto path = resolve(root, relative);
    if (op == "list") {
        Json files = Json::array();
        for (auto& entry : fs::directory_iterator(path)) files.push_back(info(entry.path()));
        return files;
    }
    if (op == "info") return info(path);
    require(!relative.empty());
    if (op == "exists") return fs::exists(path);
    if (op == "createDirectory") {
        require(relative.find('/') == std::string::npos);
        if (!CreateDirectoryW(path.c_str(), nullptr)) {
            if (GetLastError() == ERROR_ALREADY_EXISTS)
                throw std::runtime_error("工作区已有同名文件或目录，请换一个名称");
            throw std::runtime_error("无法创建项目，请检查目录权限或更换工作区");
        }
        return remember(path);
    }
    if (op == "mkdir") require(fs::create_directory(path));
    else if (op == "read") return read(path);
    else if (op == "write") write(path, args.at("data"));
    else if (op == "delete") require(fs::remove(path));
    else {
        std::string dest;
        if (op == "rename") {
            auto name = args.at("name").get<std::string>();
            require(!name.empty() && name.find('/') == std::string::npos);
            dest = relative.substr(0, relative.rfind('/')+1) + name;
        } else dest = args.at("target").get<std::string>();
        auto target = resolve(root,dest);
        if (op == "copy") fs::copy_file(path,target);
        else {
            require(op == "rename" || op == "move");
            require(MoveFileW(path.c_str(),target.c_str()));
        }
    }
    return true;
}
