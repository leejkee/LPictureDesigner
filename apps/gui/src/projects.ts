import { defaults, parseProject, project, resolveDocument } from '@lpicturedesigner/html-to-png/project'
import { byId, message, openTools, output, panel, tools } from './canvas'
import { dialog, directory, fonts, native, type Directory } from './platform/workspace'

const input = byId<HTMLTextAreaElement>('input')
const empty = '<!doctype html>\n<link rel="stylesheet" href="style.css">\n<body>\n  <h1>新作品</h1>\n  <script src="script.js"></script>\n</body>'
const manifest = 'project.json'
const folders = ['assets', 'assets/images', 'assets/fonts']
type Recent = { root: string; name: string }
let current: Recent | undefined
let saved = ''
let busy = false
let refresh: () => void

function key() { return JSON.stringify([input.value, output.canvas]) }
export function dirty() { return saved !== key() }
export function savedText() { return current ? '项目已保存' : '已保存到内存' }
export function folder() { return current && directory(current.root) }

export async function documentSource(scripts: boolean) {
  const dir = folder()
  const source = input.value
  if (!dir && !source.includes('font://system/')) return source
  return resolveDocument(source, async path => {
    if (path.startsWith('font://system/')) return fonts.read(path.slice('font://system/'.length))
    if (!dir) throw new Error('请先另存为项目')
    return dir.read(path)
  }, scripts)
}

function recent(): Recent[] { return JSON.parse(localStorage.getItem('recent') ?? '[]') }
function load(html: string, item?: Recent, canvas = defaults, persisted = true) {
  current = item
  if (item) localStorage.setItem('recent', JSON.stringify([item, ...recent().filter(r => r.root !== item.root)].slice(0, 8)))
  input.value = html
  output.canvas = { ...canvas }
  saved = persisted ? key() : ''
  tools.close()
  refresh()
}

async function thumbnail(dir: Directory) {
  const img = byId('stage').querySelector('img')
  if (!img) {
    if (await dir.exists('preview.png')) await dir.remove('preview.png')
    return
  }
  const canvas = document.createElement('canvas')
  const ratio = Math.min(1, 320 / Math.max(img.naturalWidth, img.naturalHeight))
  canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio))
  canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio))
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve))
  if (blob) await dir.write('preview.png', new Uint8Array(await blob.arrayBuffer()))
}

async function persist(item: Recent, html: string, canvas = output.canvas) {
  const dir = directory(item.root)
  await dir.writeText('index.html', html)
  await dir.writeText(manifest, JSON.stringify(project(item.name, canvas), null, 2))
}

export async function saveDraft() {
  const snapshot = key()
  if (current) {
    const dir = directory(current.root)
    await persist(current, input.value)
    if (snapshot === key()) await thumbnail(dir)
  }
  saved = snapshot
}

async function create(fresh: boolean) {
  const name = prompt('项目名称', current && !fresh ? current.name + ' 副本' : '新作品')?.trim()
  if (!name) return
  message.textContent = '请选择或创建一个空文件夹'
  const root = await dialog.directory()
  if (!root) return
  const dir = directory(root)
  if ((await dir.list()).length) throw new Error('请使用空文件夹，避免覆盖原文件')
  const previous = fresh ? undefined : folder()
  for (const path of folders) await dir.mkdir(path)
  for (const path of ['style.css', 'script.js']) {
    await dir.writeText(path, previous && await previous.exists(path) ? await previous.text(path) : '')
  }
  if (previous) {
    async function copyTree(source: Directory, path: string) {
      for (const file of await source.list(path)) {
        const child = path + '/' + file.name
        if (file.directory) {
          await dir.mkdir(child)
          await copyTree(source, child)
        } else await dir.write(child, await source.read(child))
      }
    }
    await copyTree(previous, 'assets')
  }
  const item = { name, root }
  const html = fresh ? empty : input.value
  const canvas = fresh ? defaults : output.canvas
  await persist(item, html, canvas)
  if (!fresh) await thumbnail(dir)
  load(html, item, canvas)
}

function leave() { return !dirty() || confirm('当前编辑尚未保存，放弃修改？') }
async function open(root: string | null) {
  if (!root) return
  const dir = directory(root)
  const doc = parseProject(await dir.text(manifest))
  for (const path of folders) if (!(await dir.info(path)).directory) throw new Error('缺少目录 ' + path)
  const html = await dir.text(doc.entry)
  if (!html.trim()) throw new Error('项目入口为空')
  load(html, { root, name: doc.name }, doc.canvas)
}

export function action(label: string, run: () => Promise<void> | void, parent: HTMLElement = panel) {
  const button = document.createElement('button')
  button.textContent = label
  button.onclick = async () => {
    if (busy) return
    busy = true
    button.disabled = true
    message.textContent = ''
    try { await run() } catch (error) { message.textContent = (error as Error).message }
    finally { button.disabled = busy = false }
  }
  parent.append(button)
}

export function projects(edit: () => void) {
  refresh = edit
  if (!native) return
  saved = key()
  byId('project').hidden = false
  byId('project').onclick = () => {
    openTools(current?.name ?? '临时文档')
    message.textContent = '新建和另存为时，请选择空文件夹。'
    action('新建项目', async () => { if (leave()) await create(true) })
    action('打开项目目录', async () => { if (leave()) await open(await dialog.directory()) })
    action('导入单个 HTML', async () => {
      if (!leave()) return
      const [file] = await dialog.select(['text/html', 'text/plain', 'application/octet-stream']) ?? []
      if (file) load(new TextDecoder().decode(await dialog.read(file)), undefined, defaults, false)
    })
    action('另存为项目', () => create(false))
    if (current) action('关闭项目', () => { if (leave()) load('') })
    for (const item of recent()) {
      const row = document.createElement('article')
      action('最近 · ' + item.name, async () => { if (leave()) await open(item.root) }, row)
      panel.append(row)
      void directory(item.root).read('preview.png').then(bytes => {
        const img = new Image()
        img.src = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/png' }))
        img.onload = img.onerror = () => URL.revokeObjectURL(img.src)
        row.prepend(img)
      }).catch(() => {})
    }
  }
}
