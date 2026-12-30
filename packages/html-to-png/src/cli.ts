#!/usr/bin/env node
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { chromiumRenderer } from './chromium.ts'
import { defaults } from './project.ts'
import { initProject, openProject, writePng } from './local-project.ts'
import { doctor, installSkill, systemFonts } from './agent.ts'

const usage = `LPictureDesigner · lpd
  lpd doctor
  lpd init <新项目目录> [--width 1080 --height 1440 --scale 1 --transparent --full-page]
  lpd inspect <项目目录>
  lpd validate <项目目录> [--experimental-js]
  lpd assets list <项目目录>
  lpd assets import <项目目录> <本地文件>
  lpd fonts list
  lpd render <项目目录或 HTML> --output preview.png
  lpd export <项目目录或 HTML> --output final.png
  lpd skill install (--agent codex|claude 或 --dir <skills 目录>)
  lpd <项目目录或 HTML> output.png

渲染与导出共用 --width --height --scale --transparent --opaque --full-page --fixed
仅对可信设计启用 --experimental-js。覆盖 PNG 需要 --force。所有命令支持 --json。`

const args = process.argv.slice(2)
const json = args.includes('--json')
const start = performance.now()

async function run() {
  const { values: v, positionals: p } = parseArgs({
    args, allowPositionals: true,
    options: {
      width: { type: 'string' }, height: { type: 'string' }, scale: { type: 'string' },
      transparent: { type: 'boolean' }, 'full-page': { type: 'boolean' },
      'experimental-js': { type: 'boolean' }, opaque: { type: 'boolean' }, fixed: { type: 'boolean' },
      output: { type: 'string', short: 'o' }, force: { type: 'boolean' },
      agent: { type: 'string' }, dir: { type: 'string' },
      json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  })
  if (v.help || !args.length) return { help: usage }
  function check(count: number, allowed: string[] = []) {
    if (p.length !== count) throw new Error(usage)
    for (const name of Object.keys(v)) if (name !== 'json' && !allowed.includes(name)) throw new Error('不适用的参数 --' + name)
  }
  const [command, input] = p
  const scripts = v['experimental-js'] === true
  const canvas = ['width', 'height', 'scale', 'transparent', 'full-page']
  if (command === 'doctor') {
    check(1)
    return doctor()
  }
  if (command === 'skill' && input === 'install') {
    check(2, ['agent', 'dir'])
    return installSkill(v.agent, v.dir)
  }
  if (command === 'fonts' && input === 'list') {
    check(2)
    return { fonts: await systemFonts() }
  }
  if (command === 'assets' && input === 'list') {
    check(3)
    return { assets: await (await openProject(p[2])).assets() }
  }
  if (command === 'assets' && input === 'import') {
    check(4)
    return { asset: await (await openProject(p[2])).importAsset(p[3]) }
  }
  if (command === 'init') {
    check(2, canvas)
    return initProject(input, {
      width: Number(v.width ?? defaults.width), height: Number(v.height ?? defaults.height),
      scale: Number(v.scale ?? 1), fullPage: !!v['full-page'], transparent: !!v.transparent,
    })
  }
  if (command === 'inspect' || command === 'validate') {
    check(2, command === 'validate' ? ['experimental-js'] : [])
    const project = await openProject(input)
    if (command === 'inspect') return { root: project.root, ...project.doc }
    const assets = await project.assets()
    const html = await project.source(scripts)
    return { valid: true, assets, bytes: Buffer.byteLength(html), scriptsChecked: scripts }
  }
  const named = command === 'render' || command === 'export'
  check(2, [...canvas, 'experimental-js', 'force', 'opaque', 'fixed', ...(named ? ['output'] : [])])
  const output = named ? v.output : input
  if (!output || !/\.png$/i.test(output)) throw new Error(usage)
  if ((v.transparent && v.opaque) || (v.fixed && v['full-page'])) throw new Error('渲染参数相互冲突')
  const png = Buffer.from(await chromiumRenderer.renderToPng(named ? input : command, {
    width: v.width === undefined ? undefined : Number(v.width),
    height: v.height === undefined ? undefined : Number(v.height),
    scale: v.scale === undefined ? undefined : Number(v.scale),
    transparent: v.opaque ? false : v.transparent, scripts, fullPage: v.fixed ? false : v['full-page'],
  }))
  await writePng(output, png, !!v.force)
  return { output: resolve(output), width: png.readUInt32BE(16), height: png.readUInt32BE(20), bytes: png.length }
}

run().then(result => {
  if (json) console.log(JSON.stringify({ success: true, ...result, durationMs: Math.round(performance.now() - start) }))
  else if ('help' in result) console.log(result.help)
  else if ('output' in result) console.log('已导出 ' + result.output)
  else console.log(JSON.stringify(result, null, 2))
}).catch(error => {
  const message = error.code === 'EEXIST' ? '目标已存在，未覆盖 ' + error.path :
    error.message === '413' ? '展开后的文档超过 8 MiB' : error.message
  if (json) console.log(JSON.stringify({ success: false, error: message, code: error.code ?? 'LPD_ERROR' }))
  else console.error(message)
  process.exitCode = 1
})
