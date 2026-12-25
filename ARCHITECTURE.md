## 项目结构和技术栈

### Gui
- 使用原生 HTML、CSS 和 TypeScript 构建编辑器界面。
- 宿主通过 DOM 和 CSS 自定义属性调整预览文档的内容与样式。

### Design Document
- 设计文档由静态 HTML、CSS、SVG 和本地资源组成，不依赖脚本。
- 可访问 DOM 的 HTML 预览通过 iframe 的 srcdoc 加载，禁止将文档直接插入宿主 DOM。
- sandbox 仅保留 allow-same-origin 供宿主访问 DOM，禁止启用 allow-scripts。
- 导出时同样禁止执行设计文档中的脚本。

### Application
- TypeScript
- 平台无关的逻辑和业务管理

### Platform Interface

- TypeScript
- 定义统一的平台能力接口和数据类型
    - FileSystem
    - Database
    - Fonts
    - Dialog
    - ImageRenderer

### Platform Adapter

- TypeScript
- Windows Adapter
- Android Adapter

### Native Implementation

- Windows: C++20 (DLL, C ABI, CMake)
- Android: Kotlin (Android AAR, Gradle)
- 独立构建、测试、预编译包随目标平台包一起打包

### 目标平台

- Android 12 及以上版本，Gradle 配置使用 `minSdk = 31`。
- Windows 仅支持 Windows 10 和 Windows 11。

### Runtime Host

- Windows: WebView2-based Host(TBD)
- Android: Capacitor / Android WebView

### Database
- SQLite
- TypeScript + SQL 实现数据访问和版本迁移
- Native实现数据库底层驱动

### Project Management

- pnpm workspace
- Github Actions

### HTML 转 PNG 工具

- `packages/html-to-png/src/index.ts` 定义平台无关的 ImageRenderer 接口和尺寸校验。
- 首个适配器通过 Node.js 和 playwright-core 驱动本机 Chromium。命令行负责写文件，渲染接口返回 PNG 字节。
- 桌面工具与 GUI 分开运行。GUI 不引入 Node.js 依赖，后续原生宿主可独立实现同一接口。

### MVP-001 Android 渲染流程

- Android WebView 加载后台提供的 GUI。开发机通过 USB 和 `adb reverse` 将设备回环地址连接至本机服务，服务仅监听回环地址。仅用于开发调试。
- 后台在有 Node.js、Chromium 的主机上复用 CLI 渲染模块，接收内存 HTML，返回 PNG 字节。无需在手机安装 Node.js。当前版本需要连接该服务。
- GUI 直接显示 PNG，避免二次执行或解析用户输入。草稿与手动保存的快照分开管理。导出按钮只更新状态。
