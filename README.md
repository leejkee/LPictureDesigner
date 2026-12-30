# LPictureDesigner

LLM 驱动的图片海报设计工具，使用静态 HTML、CSS、SVG 和本地资源构建图片内容。
Android 12+ 和 Windows 桌面应用均可在本机渲染并导出 PNG。Android 默认启用受限 JavaScript，Windows 默认关闭。

应用目标平台为 Android 12（API 31）及以上版本、Windows 10 和 Windows 11。

## 工作区与项目

Windows 和 Android 启动时会提示选择工作区。选择一个可写目录，或继续使用上次的工作区。点击「新建项目」并输入名称，例如「旅行海报」，应用会创建 `工作区/旅行海报/`，初始化项目文件和素材目录，并打开新项目。工作区可以包含其他文件，遇到同名文件或目录时会提示换名。

Android 通过系统选择器持久授权本地可写目录。目录被移动、删除或撤销授权后，请重新选择。无需全盘存储权限。

选择「暂时跳过」可继续编辑临时文档。之后可在「项目」中选择或更换工作区。更换工作区只影响新建项目，已有项目保留在原位置。「另存为项目」仍需单独选择空文件夹。

## Windows 桌面应用

从 [GitHub Releases](https://github.com/leejkee/LPictureDesigner/releases) 下载 Windows x64 试用版 ZIP 和 SHA-256 文件。试用版未做代码签名。

Windows 10 / 11 x64 需要安装 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。解压完整的 `LPictureDesigner-Windows-x64.zip`，运行目录中的 `LPictureDesigner.exe`。应用使用随包提供的界面和 DLL，运行时无需 Node.js 或本地服务器。

从「项目」打开已有项目目录，或将临时文档另存到空文件夹。项目结构和素材限制与下文 Android 离线项目相同。请使用本机普通目录，项目路径不支持网络共享和目录联接。最近项目和脚本偏好保存在当前 Windows 用户的配置中。系统字体标识仅适用于本机。点击「导出」选择保存位置，写入当前预览的 PNG。只对可信文档开启实验脚本。

### 构建和测试

准备 Visual Studio 2022 的「使用 C++ 的桌面开发」工作负载、Windows SDK、CMake 3.24+、Node.js 24 和 pnpm。在仓库根目录执行以下命令。首次配置会下载并校验 WebView2 SDK 和 nlohmann/json。

```powershell
pnpm install --frozen-lockfile
pnpm build:windows
pnpm test:windows
```

可执行文件位于 `native/windows/build/Release/`，便携包位于 `native/windows/build/LPictureDesigner-Windows-x64.zip`。测试需要交互式桌面，会打开应用窗口，使用独立 WebView2 配置和临时项目，结束时移除测试项目的注册表标识。

推送到 main、提交拉取请求或手动运行 CI 时，Windows 任务会构建便携包，解压后运行 WebView2 自动化测试，并保存 `windows-x64` 构建产物。推送 `windows-v*-test.*` 标签（例如 `windows-v0.2.0-test.1`）会在共享检查和 Windows 测试通过后，将同一份 ZIP 和 SHA-256 文件发布为 GitHub 预发布版。两端分别使用独立的发布标签。

## Android 测试包

在 [GitHub Releases](https://github.com/leejkee/LPictureDesigner/releases) 选择测试版本，下载 `LPictureDesigner-debug.apk`。同页提供 SHA-256 校验文件。从 v0.1.0-test.2 起，安装 APK 即可离线使用，无需电脑、USB 或网络。调试签名可能随构建更换，若签名冲突，需卸载旧测试包再安装。

推送到 main、创建或更新拉取请求、手动运行 Desktop and Android CI 时，工作流构建调试 APK，保存为 `android-debug` 构建产物。发布测试版时，从目标提交创建并推送一个新标签，例如 `v0.1.0-test.2`。匹配 `v*-test.*` 的 Android 标签在检查和构建均通过后自动发布 GitHub 预发布版。

## 浏览器开发与 CLI 调试

建议使用 Node.js 24 和 `package.json` 指定的 pnpm 10.30.2。
在仓库根目录执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm mvp
```

保持服务运行。电脑上可打开 http://127.0.0.1:4173/ 调试。更改前端或后台后重启服务以重新构建。执行 `pnpm build` 生成 `apps/gui/dist/`。
提交前执行 `pnpm check`，依次进行类型检查和生产构建。
GitHub Actions 在推送和创建或更新拉取请求时运行相同检查。

## MVP-002 · Android 离线项目

- 点击「项目」新建项目，或选择包含 project.json 的目录打开已有项目。可以从最近列表重新打开，系统授权失效时重新选择目录。导入 HTML 仅读取一个文件，另存为后再导入关联素材。
- 项目包含 project.json、index.html、style.css、script.js、assets/images、assets/fonts。保存时有可用预览就生成 preview.png。HTML 编辑与画布修改需点保存。素材操作直接写入磁盘，重名导入追加序号，改名或删除后手动更新引用。
- 「素材」可导入 PNG、JPEG、WebP、SVG。「字体」可试字并插入系统字体或项目 TTF、OTF、TTC。系统标识仅适用于本机，跨设备请使用有授权的项目字体。字体集合由 WebView 选择默认字形。过大的系统字体只能通过可用的 CSS 字体族名称引用。
- 在 HTML 使用相对路径，例如 `<img src="assets/images/photo.png">`。支持 link 样式表、CSS url()、@font-face 和开启脚本后引用的本地 script。解析器将引用内嵌到临时副本，原始源码不变。暂不解析 CSS @import、srcset 或 JS 动态拼接的路径。禁用联网，无 CDN 回退。单文件和展开后的渲染输入均限制 8 MiB。
- 「画布与导出」修改布局尺寸、透明、倍率、文件名。长图模式保留最小画布高度并向下扩展。支持双指缩放、拖动、适应、1:1 和全屏。Android 会按可用堆上限进一步限制输出，失败时可降低倍率或缩小画布。
- CLI 可执行 `pnpm png ./poster out.png --scale 2 --full-page --experimental-js`。目录模式默认读取项目画布，显式参数优先，`--fixed` 和 `--opaque` 可关闭长图和透明。CLI 不读取 Android 设备字体。

## Android 临时文档

1. 在 Android 12 及以上设备安装 APK，打开 LPictureDesigner。可以用飞行模式验证离线冷启动。
2. 替换示例 HTML 即可预览。图片和字体使用 data URL，CSS 和 SVG 内嵌，输入上限为 8 MiB。默认画布为 1080 × 1440。
3. 点击「保存」将草稿保存到会话内存。点击 HTML 栏可收起或展开。重启应用不保留内容。渲染完成后点击「导出」，在 Android 系统文件选择器中确认 PNG 的文件名和保存位置。导出与预览使用同一张图片，无需再次渲染。
4. 状态栏显示导出结果。取消或失败后可以直接重试。应用不申请全盘读写权限。

### 设置与实验 JS

Android 首次使用默认开启。点击顶部齿轮进入「设置」，切换「JavaScript」后自动保存并重新渲染，重启后保留。仅用于可信文档，粘贴其他来源的内容前请先关闭。浏览器开发环境和 CLI 保持默认关闭。

- 支持内联脚本为图片赋值、计算布局和 Canvas 绘图。图片、字体需使用 data URL。脚本不应依赖网络、相对文件、宿主桥或持久存储。
- 等待页面加载、图片解码、字体就绪与连续布局高度稳定后截图。长图最多 16384 CSS 像素高，等比缩入现有画布。任意延迟任务、无限动画不保证能截到预期时刻。
- Android 使用独立进程与临时共享内存，脚本任务约 10 秒超时。沙箱与超时不能保证防住任意内存或 CPU 耗尽。
- CLI 示例为 `pnpm png input.html output.png --width 1080 --height 1440 --experimental-js`。单文件脚本模式需自包含，可与 `--full-page` 同用。

Android 构建需要 JDK 17、Android SDK 35 和上述前端工具。每次更改 GUI 后重新构建静态资源。

```sh
pnpm install --frozen-lockfile
pnpm check
cd native/android
./gradlew :assembleDebug :renderer:assembleDebug
./gradlew :connectedDebugAndroidTest
```

Windows 使用 `gradlew.bat`。APK 位于 `native/android/build/outputs/apk/debug/`，渲染库 AAR 位于 `native/android/renderer/build/outputs/aar/`。最后一步需要设备或模拟器。CI 运行 Android 12 模拟器测试，检查目录选择取消、工作区子目录读写与重名保护、无联网权限、PNG 尺寸、像素、脚本隔离、设置持久化与 PNG 写入。

浏览器开发仍可运行 `pnpm mvp` 和原有同源 `POST /render` 服务。Android 包使用本机 Kotlin 渲染，字体和部分 CSS 滤镜可能与桌面 Chromium 存在差异。

## HTML 转 PNG 命令行工具

在仓库根目录使用 Node.js 24、pnpm 和已安装的 Chrome 或 Chromium。先按上文安装依赖，导出无需启动开发服务器。

```sh
pnpm png apps/gui/src/example.html poster.png --width 1080 --height 1440
pnpm png apps/gui/src/example.html poster-2x.png --width 1080 --height 1440 --scale 2
pnpm test:png
```

工具尝试使用系统 Chromium、Playwright 已安装的 Chromium 或 Google Chrome。
如果找不到浏览器，可将环境变量 `LPD_BROWSER` 设为 Chrome、Edge 或 Chromium 的可执行文件绝对路径。

| 参数 | 行为 |
| --- | --- |
| `--width`、`--height` | 以 CSS 像素定义视口，默认 1280 × 720。默认裁去视口外的内容 |
| `--scale` | 正整数倍率，默认 1。上例 2 倍输出 2160 × 2880，布局宽高不变 |
| `--full-page` | 包含视口外的页面内容，实际尺寸随页面变化 |
| `--transparent` | 移除浏览器默认白底，保留文档自身的背景色 |
| `--force` | 允许覆盖已有 PNG |

输出目录须已存在。输出单边上限 16384 像素，总计不超过 6400 万像素。请把 CSS、图片和字体放在输入 HTML 所在目录或子目录，通过相对路径引用。默认导出禁用页面脚本并限制外部资源。建议随文档提供字体，避免系统字体差异影响换行。

### 在 Node.js 工具中复用

工作区调用方声明 `@lpicturedesigner/html-to-png` 为 `workspace:*` 依赖。平台无关代码只需引用包根入口的 `ImageRenderer` 类型。

```ts
import { chromiumRenderer } from '@lpicturedesigner/html-to-png/chromium'

const png = await chromiumRenderer.renderToPng('poster/index.html', {
  width: 1080, height: 1440, scale: 2,
})
```

## 目录约定

- `apps/gui/` 包含原生 HTML、CSS 和 TypeScript 界面，由 Vite 构建。
- `packages/` 预留给平台无关的应用逻辑、平台接口和各平台的 TypeScript 适配器。
- `native/windows/` 和 `native/android/` 分别包含 Windows C++ 宿主与 DLL、Android Kotlin 宿主与 AAR。

预留目录随首个模块创建。原生构建的临时输出放在各自的 `build/` 下。
提交依赖变更时一并提交 `pnpm-lock.yaml`。本地配置放在 `.env.local`，
可提交不含密钥的 `.env.example`。不要将密钥放入会打包到客户端的 `VITE_*` 变量。

开发前阅读 [协作规则](AGENTS.md)、[需求规格](SPEC.md) 和 [架构说明](ARCHITECTURE.md)。
