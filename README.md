# LPictureDesigner

LPictureDesigner 是一款离线制图工具，能把你粘贴或导入的 HTML 做成海报、图文卡片和长图。

它用设备自带的浏览器引擎按 HTML 和 CSS 排版，将画面渲染成 PNG，导出时直接保存你看到的预览图。

## 下载安装

| 系统 | 试用版下载 | 安装方式 |
| --- | --- | --- |
| Windows 10 / 11（x64） | [下载 Windows 便携包](https://github.com/leejkee/LPictureDesigner/releases/download/windows-v0.2.0-test.1/LPictureDesigner-Windows-x64.zip) | 完整解压 ZIP，打开文件夹中的 `LPictureDesigner.exe`。 |
| Android 12 及以上 | [下载 Android 安装包](https://github.com/leejkee/LPictureDesigner/releases/download/v0.2.0-test.2/LPictureDesigner-debug.apk) | 在手机上打开 APK，按系统提示安装。 |

Windows 试用版尚未签名。如果电脑缺少 [Microsoft Edge WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)，请先安装。

[查看所有版本和更新说明](https://github.com/leejkee/LPictureDesigner/releases)

## 让 Agent 帮你制图

使用 Codex 或 Claude Code 时，可以[安装独立的 CLI 和 Skill](docs/agent.md)，让 Agent 按你的描述制作海报、查看预览并交付 PNG 和可编辑项目。Windows 便携工具包自带运行环境，无需安装桌面版。

## 导出第一张海报

1. 打开应用，点击「暂时跳过」，就能看到内置的「山海之间」海报。
2. 直接使用示例，或在 HTML 编辑框中粘贴自己的内容。也可以点击「项目」→「导入单个 HTML」打开本地文件。
3. 点击「画布与导出」，选择尺寸和输出倍率，按需开启「长图」或「透明背景」，再点击「应用并预览」。
4. 等底部显示「渲染完成」，点击右上角「导出」，选择 PNG 的保存位置。

**想以后继续编辑？** 临时文档的「保存」只在本次使用期间有效。退出前，点击「项目」→「另存为项目」，选择一个空文件夹。下次可以从「项目」里的最近列表打开。

**想使用自己的图片和字体？** 新建或打开项目后，从「素材」和「字体」导入本地文件。应用不会下载网页里的网络图片或字体。

请仅对可信的 HTML 开启 JavaScript。点击顶部齿轮即可更改设置。此选项在 Android 上默认开启，在 Windows 上默认关闭。

## 应用截图

桌面上可以一边编辑 HTML，一边查看海报效果。

![桌面编辑界面，左侧为 HTML，右侧为「山海之间」海报预览](docs/screenshots/editor.png)

手机上点击「HTML」即可收起编辑框，留出更多空间查看海报。

<p align="center">
  <img src="docs/screenshots/preview.png" width="42%" alt="手机上收起编辑框后的海报预览">
  <img src="docs/screenshots/canvas.png" width="42%" alt="手机上的画布与导出设置，可调整宽高、长图、透明背景和倍率">
</p>
