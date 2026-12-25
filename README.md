# LPictureDesigner

LLM 驱动的图片海报设计工具，使用静态 HTML、CSS、SVG 和本地资源构建图片内容。
当前产品 MVP-001 面向 Android 12+。手机端只展示 PNG，后台渲染时禁止执行设计文档脚本。

应用目标平台为 Android 12（API 31）及以上版本、Windows 10 和 Windows 11。

## Android 测试包

在 [GitHub Releases](https://github.com/leejkee/LPictureDesigner/releases) 选择测试版本，下载 `LPictureDesigner-debug.apk`。同页提供 SHA-256 校验文件。后台请使用同一标签的源码，启动方式见下文。调试签名可能随构建更换，若签名冲突，需卸载旧测试包再安装。

推送到 main、创建或更新拉取请求、手动运行 Android CI 时，工作流构建调试 APK，保存为 `android-debug` 构建产物。发布测试版时，从目标提交创建并推送一个新标签，例如 `v0.1.0-test.2`。匹配 `v*-test.*` 的标签在检查和构建均通过后自动发布 GitHub 预发布版。

## 开始开发

建议使用 Node.js 24 和 `package.json` 指定的 pnpm 10.30.2。
在仓库根目录执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm mvp
```

保持服务运行。电脑上可打开 http://127.0.0.1:4173/ 调试。更改前端或后台后重启服务以重新构建。执行 `pnpm build` 生成 `apps/gui/dist/`。
提交前执行 `pnpm check`，依次进行类型检查和生产构建。
GitHub Actions 在推送和创建或更新拉取请求时运行相同检查。

## MVP-001 · Android 预览

1. 电脑安装 Chrome 或 Chromium，按上节运行服务。服务只监听本机回环地址，复用下述 CLI 渲染模块。使用可信开发机，手机输入的内容会经 USB 发送给它。
2. Android 12 及以上设备启用 USB 调试，连接电脑并授权。使用 Android SDK Platform Tools 执行 `adb reverse tcp:4173 tcp:4173`。重新连接设备后可能需要重新执行。
3. 安装调试 APK，打开 LPictureDesigner。可通过 `adb install -r native/android/build/LPictureDesigner-debug.apk` 安装本地生成的调试包。若自行编译，在 `native/android` 下用 JDK 17 和 Android SDK 35 运行 `./gradlew assembleDebug`（Windows 使用 `gradlew.bat`），产物位于 `build/outputs/apk/debug/`。
4. 替换示例 HTML 即可预览。支持内嵌样式、SVG 及 data URL，输入上限为 8 MiB。当前画布固定为 1080 × 1440 CSS 像素，超出部分会裁切。
5. 点击「保存」将草稿保存到会话内存。点击 HTML 栏可收起或展开。刷新页面或关闭应用后不保留内容。渲染完成后点击「导出」仅显示成功提示，不生成本地文件。
6. 调试结束后可用 `adb reverse --remove tcp:4173` 解除转发，并用 Ctrl+C 停止后台。

后台提供同源 `POST /render`，请求为 `text/html`，响应为 `image/png`。不接受来自用户的文件路径。后台对每次请求使用独立浏览器上下文，关闭缓存。当前无离线模式，不提供公网访问。

运行 `pnpm check` 后，确保端口 4173 空闲，执行 `pnpm test:mvp` 可在 Chromium 手机视口验证交互。该测试需要 Chrome，或通过 `LPD_BROWSER` 指定 Chromium 路径。真机验收还需检查软键盘、旋转、断开 USB 和重连。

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

输出目录须已存在。输出单边上限 16384 像素，总计不超过 6400 万像素。请把 CSS、图片和字体放在输入 HTML 所在目录或子目录，通过相对路径引用。导出禁用页面脚本并限制外部资源。建议随文档提供字体，避免系统字体差异影响换行。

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
- `native/windows/` 和 `native/android/` 分别预留给独立构建的 C++ DLL 和 Kotlin AAR。

预留目录随首个模块创建。原生构建的临时输出放在各自的 `build/` 下。
提交依赖变更时一并提交 `pnpm-lock.yaml`。本地配置放在 `.env.local`，
可提交不含密钥的 `.env.example`。不要将密钥放入会打包到客户端的 `VITE_*` 变量。

开发前阅读 [协作规则](AGENTS.md)、[需求规格](SPEC.md) 和 [架构说明](ARCHITECTURE.md)。
