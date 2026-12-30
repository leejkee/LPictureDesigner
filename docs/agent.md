# 使用 Agent 制图

工具包包含 lpd 命令和 LPictureDesigner Skill。Agent 可以直接编辑项目文件，运行命令检查和渲染，再查看 PNG 调整设计。桌面应用可选，适合之后手动编辑。渲染需要 Edge、Chrome 或 Chromium。仅有 WebView2 运行时还不够。

登录 GitHub，打开[最近成功的主分支构建](https://github.com/leejkee/LPictureDesigner/actions/workflows/check.yml?query=branch%3Amain+is%3Asuccess)，从页面底部的 Artifacts 下载对应工具包。选择包含 Agent 工具的构建。构建产物有保留期限。当前桌面版安装包不包含 CLI。

## Windows 10 / 11 x64 便携包

从 GitHub Actions 的 **agent-windows-x64** 构建产物下载并解压完整目录。如果解压后还有一层 ZIP，继续解压至能看到 lpd.cmd。将文件夹保留在固定位置。工具包自带 Node.js。在此目录打开 PowerShell，按使用的 Agent 选择一条安装命令。

```powershell
.\lpd.cmd doctor --json
.\lpd.cmd skill install --agent codex
.\lpd.cmd skill install --agent claude
```

重启 Agent 后，Skill 会使用便携目录中的命令。无需修改 PATH。在其他目录手动操作时，使用 lpd.cmd 的完整路径。

## 已有 Node.js 24 或更高版本

从 **agent-cli** 构建产物解压得到 tgz，在该文件所在目录运行以下命令。安装包已包含运行依赖，无需克隆仓库。确保 npm 的全局命令目录在 PATH 中。

```sh
npm install -g --offline ./lpicturedesigner-cli-0.1.0-test.1.tgz
lpd doctor --json
lpd skill install --agent codex
```

Claude Code 用户把最后一行的 codex 换成 claude。其他兼容 SKILL.md 的工具可用 `lpd skill install --dir <技能父目录>`。Codex 安装到 `~/.agents/skills/lpicturedesigner`，Claude Code 安装到 `~/.claude/skills/lpicturedesigner`。不会覆盖已有目录。升级或移动便携包时，先备份并移走旧的 Skill 目录，再安装。卸载时移走该目录，删除便携包或运行 `npm uninstall -g lpicturedesigner-cli`。

## 第一次制图

重启 Agent，发送以下请求。

> 使用 lpicturedesigner 制作一张 1080 × 1440 的春游海报。标题是「山野来信」，用松绿和暖黄表现山间日出。请先渲染并查看 PNG，检查文字和边缘，最后交付 PNG 和可编辑项目。

也可以在终端手动试用。便携版将下文的 `lpd` 换成 `.\lpd.cmd`。

```sh
lpd init poster --width 1080 --height 1440 --json
lpd inspect poster --json
lpd validate poster --json
lpd render poster -o draft.png --json
lpd export poster -o final.png --scale 2 --json
```

打开桌面版或 Android 版，在「项目」中选择「打开项目目录」，选中 poster。跨设备复制时保留整个目录和空的素材子目录。

运行 `lpd --help` 查看命令。浏览器识别失败时可设置环境变量 LPD_BROWSER 指向浏览器程序。仅对可信文档开启实验脚本。validate 检查项目结构和引用，图片解码和排版仍需渲染确认。
