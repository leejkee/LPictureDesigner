# LPictureDesigner Specification

## 1. Overview

LPictureDesigner 是一款基于 HTML 和 CSS 的内容生产工具，
通过 LLM 辅助用户完成图文内容的生成、修改和导出。

## 2. Goals

- 降低重复性图文内容的制作成本。
- 支持通过自然语言生成和修改内容。
- 支持通过 CSS 快速切换视觉风格。
- Android 最低支持 Android 12（API 31）。
- Windows 仅支持 Windows 10 和 Windows 11。

## 3. Non-Goals

- 正式编辑器不提供手动 HTML 源码编辑功能。MVP-001 例外，允许直接输入 HTML 验证渲染流程。
- 不提供自由画布式图形编辑功能。

## 4. Functional Requirements


### FR-001 Main Window

Status: Experimental

后续主窗口暂定以下布局，MVP-001 使用 FR-005 的移动端布局。

- 顶部：工具栏
- 左侧：资源管理器
- 中间：内容预览区域
- 右侧：LLM 对话区域

允许在实际使用后调整布局。

### FR-002 Document Preview

Status: Approved

- 支持渲染 HTML 文档。
- 支持加载 CSS 样式。
- 支持预览本地图片资源。
- 默认禁止使用 JavaScript，显式启用 FR-006 时例外。预览与导出时不得执行文档中的内联脚本、外部脚本、事件处理代码或 `javascript:` 链接。宿主可通过 TypeScript 调整文档参数。

### FR-003 Theme Switching

Status: Draft

用户可以通过切换 CSS 改变当前文档的视觉风格。
具体交互方式待定。

### FR-004 HTML to PNG（基础工具）

Status: Approved

提供可独立调用、可供后续应用复用的 HTML 转 PNG 工具。

- 从本地 HTML 渲染一张 PNG，支持相对路径引用的 CSS、字体和图片。
- 遵守 FR-002 的脚本限制。默认导出不执行脚本。
- 提供指定视口尺寸的导出方式。缺少必要资源时报告错误。
- 独立于主窗口和 LLM 服务运行。

### FR-005 MVP-001 · Android HTML 预览与模拟导出

Status: Approved

Android 12+ GUI 和后台渲染服务均在手机上运行。安装 APK 后可在飞行模式下冷启动并完成以下流程，无需电脑、USB、Node.js 或网络权限。FR-004 的 CLI 保留作桌面工具，Android 通过同一平台接口使用本机 WebView 完成转换。不开发 Windows 原生端。

1. 在可展开、收起的输入框中粘贴或编辑 HTML。输入后立即预览当前草稿，无需等待保存。
2. 点击「保存」才将当前 HTML 保存到本次会话内存。编辑后标记未保存，收起编辑框不丢失内容。保存后可选择只看预览，重新展开可继续编辑。
3. 不读取或写入用户文件，不持久化 HTML 或 PNG。使用内嵌 CSS、图片、字体和 SVG。默认不执行文档脚本。
4. 状态栏区分等待输入、渲染中、渲染完成和失败。只允许最新输入更新预览与状态。空内容、渲染中或失败时禁用导出。
5. 最新 PNG 渲染完成后可点击「导出」，仅将状态栏改为「导出成功」。点击不触发转换、下载、分享或文件写入。后续真实导出复用此入口。

### FR-006 受限脚本渲染

Status: Experimental

- 默认关闭。用户可为可信的自包含文档显式启用内联 JavaScript，用于 DOM 排版、图片赋值与 Canvas 绘制。输出仍为静态 PNG。
- 文档与编辑器分离，禁止访问宿主 DOM、原生桥、持久存储、外部脚本、网络和本地文件。禁止弹窗及导航。
- 等待图片解码、字体就绪和布局稳定。长图缩放到画布内。脚本报错或超时应报告失败，随后仍可渲染新文档。
- 不改变内存保存和模拟导出的行为。

## 5. Open Questions
(Do not impl now)

- 是否需要多标签页？
- 是否需要支持拖拽导入素材？
- LLM 修改内容后是否需要用户确认？
- 是否需要提供历史版本管理？
