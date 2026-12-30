// Bootstrap from a clean checkout without installing anything globally.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const agent = process.argv[2]
if (!['codex', 'claude'].includes(agent) || process.argv.length !== 3)
  throw new Error('npm run setup:agent -- codex 或 npm run setup:agent -- claude')
if (Number(process.versions.node.split('.')[0]) < 24) throw new Error('需要 Node.js 24 或更高版本')
const root = resolve(import.meta.dirname, '..')
const home = resolve(process.env.LPD_AGENT_HOME || homedir())
const skill = join(home, agent === 'codex' ? '.agents' : '.claude', 'skills/lpicturedesigner')
const install = join(home, '.lpicturedesigner', agent)
const pkg = 'packages/html-to-png'
const cli = join(install, pkg, 'src/cli.ts')
const installed = existsSync(skill) || existsSync(install)
if (installed && !(existsSync(cli) && existsSync(join(skill, 'SKILL.md'))))
  throw new Error('已有 Skill 或安装目录，未覆盖。请检查 ' + skill + ' 和 ' + install)

const test = mkdtempSync(join(tmpdir(), 'lpd-check-'))
function run(...args) {
  const line = execFileSync(process.execPath, [cli, ...args, '--json'], { cwd: test, encoding: 'utf8' })
  const result = JSON.parse(line)
  if (!result.success) throw new Error(result.error)
  return result
}

let created = false
try {
  if (!installed) {
    mkdirSync(join(home, '.lpicturedesigner'), { recursive: true })
    mkdirSync(install)
    created = true
    // Only copy the renderer and its lockfile. A later checkout can be moved or removed.
    for (const path of ['package.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml',
      pkg + '/package.json', pkg + '/src', pkg + '/sandbox', 'skills/lpicturedesigner']) {
      cpSync(join(root, path), join(install, path), { recursive: true })
    }
    const { packageManager } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    execFileSync(process.execPath, [process.env.npm_execpath, 'exec', '--yes', '--package', packageManager,
      '--', 'pnpm', 'install', '--prod', '--frozen-lockfile', '--ignore-scripts'], { cwd: install, stdio: 'inherit' })
  }
  const { browser } = run('doctor')
  run('init', 'poster', '--width', '320', '--height', '240')
  run('validate', 'poster')
  const png = run('render', 'poster', '-o', 'check.png')
  const bytes = readFileSync(png.output)
  if (bytes.readUInt32BE(0) !== 0x89504e47 || bytes.readUInt32BE(16) !== 320 || bytes.readUInt32BE(20) !== 240)
    throw new Error('PNG 验证失败')
  if (!installed) run('skill', 'install', '--dir', dirname(skill))
  console.log(JSON.stringify({ success: true, reused: installed, browser, cli, skill, verified: '320x240 PNG' }))
} catch (error) {
  if (created) rmSync(install, { recursive: true, force: true })
  if (error.stdout) console.error(error.stdout.toString())
  throw error
} finally {
  rmSync(test, { recursive: true, force: true })
}
