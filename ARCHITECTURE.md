## 项目结构和技术栈

### Gui
- Web(Vue Components, HTML, CSS)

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

### Platform Adapter

- TypeScript
- Windows Adapter
- Android Adapter

### Native Implementation

- Windows: C++20 (DLL, C ABI, CMake)
- Android: Kotlin (Android AAR, Gradle)
- 独立构建、测试、预编译包随目标平台包一起打包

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