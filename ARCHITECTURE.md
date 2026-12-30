## 项目结构和技术栈

### Gui
- 使用原生 HTML、CSS 和 TypeScript 构建编辑器界面。
- 宿主通过 DOM 和 CSS 自定义属性调整预览文档的内容与样式。

### Design Document
- 默认设计文档由静态 HTML、CSS、SVG 和本地资源组成，不依赖脚本。
- 可访问 DOM 的 HTML 预览通过 iframe 的 srcdoc 加载，禁止将文档直接插入宿主 DOM。
- Android 预览默认启用受限脚本，CLI 默认禁用。FR-006 实验模式使用独立的 sandbox iframe，仅开启 allow-scripts，禁止 allow-same-origin，内层通过内容安全策略限制资源。宿主只接收有界的布局高度与完成状态。
- Android 实验渲染在独立进程的非导出服务内执行。输入和 PNG 使用临时共享内存，阻塞或崩溃后释放任务。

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

### MVP-001 Android 离线渲染流程

- GUI 由 Vite 构建，Gradle 将产物打入 APK。宿主只从包内加载受信任的界面，应用不申请网络或存储权限。
- TypeScript 应用层负责草稿、内存快照、渲染顺序与状态。通过 ImageRenderer 接口调用 Android TypeScript 适配器。浏览器开发时可切换为原有 HTTP 适配器。
- Kotlin 宿主负责消息桥和内存 PNG 传输。独立 Gradle 库 `:renderer` 生成 AAR，在单独的 WebView 里渲染 HTML，不开放宿主桥、文件和网络访问。
- 设计画布默认为 1080 × 1440。等待可见帧后截取 Bitmap，在工作线程编码 PNG。宿主缓存最新 PNG，按渲染编号导出，避免二次执行文档。
- TypeScript 平台适配器将文件导出和设置请求交给 Kotlin 宿主。宿主调用系统 ACTION_CREATE_DOCUMENT，独立的 `:storage` AAR 负责写入授权 URI 和读写 SharedPreferences。浏览器开发使用下载和 localStorage。
- 只有受信任的 GUI 可访问原生桥。系统选择器返回的 URI 不交给脚本或 GUI。

### MVP-002 离线项目

- TypeScript 的 projects、assets 和 canvas 模块管理项目、素材和画布。platform/workspace 通过 Dialog、Directory、Fonts 接口调用宿主。Android 的 storage AAR 在串行工作队列访问 DocumentsContract 和 SystemFonts。持久目录授权使用不透明标识，临时文件选择仅保留最近一批。
- Android 工作区持久化系统选择器授予的目录树 URI，新建项目单独记录同一授权树内的文档 URI。切换工作区只影响新建项目，读取和保存始终按项目标识定位。
- html-to-png/project 提供项目格式校验与资源解析。parse5 在编辑器 DOM 之外解析 HTML，CSS 使用 postcss-value-parser。仅将显式引用的本地资源内嵌到渲染副本。脚本不能回调文件系统。项目不能覆盖用户的脚本开关。
- GUI 与 CLI 直接调用 ImageRenderer。CLI 使用 Chromium 适配器，Android 通过消息桥传递画布参数，脚本服务只接收内存文档和渲染参数。静态长图仅由外层测量高度，子框架没有脚本权限。Android 在分配位图前校验实际输出尺寸和进程内存上限。

### 外部 Agent 工具

- packages/html-to-png 的 CLI 入口沿用 Chromium 适配器。local-project 在 Node.js 侧限制项目路径和文件大小，校验和渲染复用同一个资源解析函数。原有 pnpm png 调用保留。
- skills/lpicturedesigner 提供 SKILL.md、项目规范和视觉复核说明。由外部 Agent 直接编辑项目并读取输出。skill install 只写入新技能目录。仓库接入入口 npm run setup:agent 还在用户目录保存独立的 CLI 与生产依赖，通过实际 PNG 验证后再写入 Skill。两种方式均不改 PATH、模型或应用设置。
- pnpm pack:cli 将 TypeScript 编译为 JavaScript，按锁文件实际安装的依赖制作可离线安装的 npm 包。Windows 工具包另附 Node.js 及许可证，使用系统浏览器。CI 在仓库之外运行安装测试。
