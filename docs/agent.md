# 使用 Agent 制图

工具包包含 lpd 命令和 LPictureDesigner Skill。Agent 可以直接编辑项目文件，运行命令检查和渲染，再查看 PNG 调整设计。桌面应用可选，适合之后手动编辑。渲染需要 Edge、Chrome 或 Chromium。仅有 WebView2 运行时还不够。

## 自动接入

以下步骤由收到仓库链接和安装请求的 Agent 执行。只浏览仓库时无需安装。请在实际执行制图的环境中操作，云端安装不会同步到用户电脑。

1. 确认当前是 Codex 还是 Claude Code。检查下文对应的 Skill 目录。若已有 SKILL.md，先阅读，用其记录的命令运行 `doctor --json`，成功即可直接制图。不要覆盖用户已有的 Skill。
2. 确认有 Node.js 24+、npm、Git 和可启动的 Edge、Chrome 或 Chromium。如果浏览器没有被识别，设置 `LPD_BROWSER` 为其可执行文件路径。缺少运行环境时说明缺项，按用户授权处理。Windows 也可使用下方自带 Node.js 的便携包。
3. 将仓库克隆到新的临时目录，或复用已有的可信仓库副本。在仓库根目录只运行对应 Agent 的一条安装命令。首次安装需要访问 npm。无需预装 pnpm、修改 PATH 或使用管理员权限。

```sh
git clone --depth 1 https://github.com/leejkee/LPictureDesigner.git
cd LPictureDesigner
```

| 当前 Agent | 安装命令 | 安装后的 Skill |
| --- | --- | --- |
| Codex | `npm run setup:agent -- codex` | `~/.agents/skills/lpicturedesigner/SKILL.md` |
| Claude Code | `npm run setup:agent -- claude` | `~/.claude/skills/lpicturedesigner/SKILL.md` |

4. 命令将独立的 CLI 和锁定版本的依赖装到 `~/.lpicturedesigner/<agent>/`，检查浏览器，创建并校验临时项目，实际渲染一张 320 × 240 的 PNG。通过后才安装 Skill。检查退出码及最后一行 JSON 中的 `success`、`cli`、`skill` 和 `verified`。如失败请报告具体原因，不要声称已接入。
5. 当前会话立即阅读返回的 skill 目录中的 SKILL.md 和相关参考文件。回到用户工作目录，将下列 `<cli>` 替换为 JSON 中的 cli 绝对路径，保留引号。无需等待重启或依赖全局 lpd 命令。

```sh
node "<cli>" init poster --width 1080 --height 1440 --json
```

按用户要求在新目录中编辑 HTML 和 CSS，再运行以下命令。已有同名项目时换一个目录名，避免覆盖。只有接入请求时，内置验证已足够，无需创建额外作品。

```sh
node "<cli>" validate poster --json
node "<cli>" render poster -o poster.png --json
```

查看生成的 PNG，检查排版后交付成品和项目目录。若无法看图，请明确说明。告知用户安装位置和验证结果。后续调用复用 Skill 记录的路径。卸载时移走对应的 Skill 目录及 `~/.lpicturedesigner/<agent>/`。以下手动方式无需重复执行。

## 手动下载工具包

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
