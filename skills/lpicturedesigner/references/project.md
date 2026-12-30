# 项目约定

- project.json 使用 version 1，入口固定为 index.html。canvas 包含 width、height、scale（1、2 或 4）、transparent、fullPage。宽高是布局像素，倍率只改变输出分辨率。CLI 参数只覆盖本次渲染，需保留的设置写入项目。
- 保留 assets/images、assets/fonts 和入口引用的 style.css、script.js。使用相对路径。单文件和展开后的 HTML 各不超过 8 MiB。输出单边最多 16384 像素，总计最多 6400 万像素。
- 使用 `lpd assets import poster photo.jpg --json` 复制 PNG、JPEG、WebP、SVG、TTF、OTF、TTC。用 `lpd assets list poster --json` 检查路径。例如 `<img src="assets/images/photo.jpg" alt="">`。
- 用 `lpd fonts list --json` 查本机字体，跨设备优先使用获授权的项目字体，例如 `@font-face{font-family:Poster;src:url("assets/fonts/title.ttf")}`。
- 不引用 CDN、远程字体、设备字体标识或项目外路径。使用 link 而非 CSS @import。不依赖脚本拼接文件路径。
- 只对已审查且可信的脚本，在 validate、render 和 export 中一致指定 --experimental-js。validate 只检查引用，不执行脚本。禁止网络请求、宿主访问、持久存储和无限动画。
- 透明输出需同时清除页面自身的背景色并启用 --transparent。长图用 --full-page，确保内容自然撑高页面。--fixed 和 --opaque 可关闭对应选项。
