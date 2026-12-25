# LPictureDesigner Specification

## 1. Overview

LPictureDesigner 是一款基于 HTML 和 CSS 的内容生产工具，
通过 LLM 辅助用户完成图文内容的生成、修改和导出。

## 2. Goals

- 降低重复性图文内容的制作成本。
- 支持通过自然语言生成和修改内容。
- 支持通过 CSS 快速切换视觉风格。
- 支持 Windows 和 Android。

## 3. Non-Goals

- 不提供手动 HTML 源码编辑功能。
- 不提供自由画布式图形编辑功能。

## 4. Functional Requirements


### FR-001 Main Window

Status: Experimental

主窗口暂时采用以下布局：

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

### FR-003 Theme Switching

Status: Draft

用户可以通过切换 CSS 改变当前文档的视觉风格。
具体交互方式待定。

## 5. Open Questions
(Do not impl now)

- 是否需要多标签页？
- 是否需要支持拖拽导入素材？
- LLM 修改内容后是否需要用户确认？
- 是否需要提供历史版本管理？
