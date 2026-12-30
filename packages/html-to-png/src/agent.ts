import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { chromium } from 'playwright-core'
import { browserOptions } from './chromium.ts'

export async function doctor() {
  const browser = await chromium.launch(browserOptions()).catch((cause: Error) => {
    throw new Error('无法启动浏览器，请安装 Chrome、Edge 或 Chromium，或设置 LPD_BROWSER 为可执行文件路径。' + cause.message.slice(0, 1500))
  })
  try {
    return { node: process.version, browser: browser.version(), platform: process.platform }
  } finally {
    await browser.close()
  }
}

export async function systemFonts() {
  const run = promisify(execFile)
  let output: string
  if (process.platform === 'win32') {
    output = (await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Drawing; [System.Drawing.FontFamily]::Families.Name'])).stdout
  } else if (process.platform === 'darwin') {
    output = (await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e',
      'ObjC.import("AppKit"); ObjC.deepUnwrap($.NSFontManager.sharedFontManager.availableFontFamilies).join("\\n")'])).stdout
  } else {
    output = (await run('fc-list', ['--format=%{family[0]}\\n'])).stdout
  }
  return [...new Set(output.split(/\r?\n/).filter(Boolean))].sort()
}

export async function installSkill(agent: string | undefined, dir: string | undefined) {
  if (dir && agent) throw new Error('--dir 和 --agent 只能选择一个')
  if (!dir && agent !== 'codex' && agent !== 'claude') throw new Error('请选择 --agent codex、--agent claude 或 --dir <skills 目录>')
  const parent = dir ? resolve(dir) : join(homedir(), agent === 'codex' ? '.agents' : '.claude', 'skills')
  const target = join(parent, 'lpicturedesigner')
  const base = resolve(import.meta.dirname, '..')
  const source = existsSync(join(base, 'skills')) ? base : resolve(base, '../..')
  const skill = join(source, 'skills/lpicturedesigner')
  const files = ['SKILL.md', 'references/design.md', 'references/project.md']
  const contents = await Promise.all(files.map(file => readFile(join(skill, file), 'utf8')))
  const portable = join(base, 'lpd.cmd')
  if (existsSync(portable)) {
    contents[0] = contents[0].replace('使用 PATH 中的 `lpd`。', '在 PowerShell 中将下文的 `lpd` 替换为 `& \'' + portable.replaceAll("'", "''") + '\'`。')
  }
  if (existsSync(join(base, 'src/cli.ts'))) {
    const command = 'node "' + join(base, 'src/cli.ts') + '"'
    contents[0] = contents[0].replace('使用 PATH 中的 `lpd`。', '下文的 `lpd` 代表 `' + command + '`。')
  }
  await mkdir(parent, { recursive: true })
  await mkdir(target)
  await mkdir(join(target, 'references'))
  for (const [i, file] of files.entries()) await writeFile(join(target, file), contents[i], { flag: 'wx' })
  return { installed: target, next: '重启 Agent 以加载 Skill' }
}
