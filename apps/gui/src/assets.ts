import { byId, message, openTools, panel, tools } from './canvas'
import { dialog, fonts, native, type Directory } from './platform/workspace'
import { action, folder } from './projects'

const input = byId<HTMLTextAreaElement>('input')
const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
const fontTypes = ['font/*', 'application/x-font-ttf', 'application/x-font-opentype', 'application/octet-stream']
const pattern = (font: boolean) => font ? /\.(ttf|otf|ttc)$/i : /\.(png|jpe?g|webp|svg)$/i
function insert(markup: string) {
  input.setRangeText(markup, input.selectionStart, input.selectionEnd, 'end')
  input.dispatchEvent(new Event('input'))
  tools.close()
}
function fileName(raw: string, font: boolean) {
  const name = raw.trim().replace(/[\\/:"'<>?#%&*|\x00-\x1f]/g, '_')
  if (!pattern(font).test(name)) throw new Error('不支持的文件 ' + name)
  return name
}
function blob(bytes: Uint8Array, name: string) {
  return new Blob([new Uint8Array(bytes)], { type: /\.svg$/i.test(name) ? 'image/svg+xml' : '' })
}
async function image(bytes: Uint8Array, name: string) {
  const img = new Image()
  img.src = URL.createObjectURL(blob(bytes, name))
  try { await img.decode(); return img } finally { URL.revokeObjectURL(img.src) }
}
async function importFiles(dir: Directory, path: string, font: boolean) {
  const files = await dialog.select(font ? fontTypes : imageTypes, true)
  if (!files) return
  const errors = []
  for (const file of files) {
    try {
      const name = fileName(file.name, font)
      let target = path + '/' + name
      for (let n = 2; await dir.exists(target); n++) target = path + '/' + name.replace(/\.[^.]+$/, '-' + n + '$&')
      const bytes = await dialog.read(file)
      if (font) await new FontFace('CheckFont', new Uint8Array(bytes)).load()
      else await image(bytes, name)
      await dir.write(target, bytes)
    } catch (error) { errors.push(file.name + ' ' + (error as Error).message) }
  }
  input.dispatchEvent(new Event('input'))
  await show(font)
  message.textContent = errors.join(' · ') || '已导入 ' + files.length + ' 个文件'
}
let generation = 0
const faces = new Set<FontFace>()
function clear() {
  generation++
  for (const face of faces) document.fonts.delete(face)
  faces.clear()
}
tools.addEventListener('close', clear)
function fontButtons(row: HTMLElement, url: string, read: () => Promise<Uint8Array>, sample: HTMLInputElement) {
  action('试字', async () => {
    const id = generation
    const name = 'Sample' + faces.size
    const face = await new FontFace(name, new Uint8Array(await read())).load()
    if (id !== generation) return
    faces.add(face)
    document.fonts.add(face)
    const preview = document.createElement('p')
    preview.className = 'sample'
    preview.style.fontFamily = name
    preview.textContent = sample.value
    row.querySelector('.sample')?.remove()
    row.append(preview)
  }, row)
  action('插入字体', () => {
    const name = 'LP' + input.value.length
    insert('<style>@font-face{font-family:' + name + ';src:url("' + url + '")}</style>\n' +
      '<span style="font-family:' + name + '">示例文字</span>')
  }, row)
}
async function show(font: boolean) {
  clear()
  const id = generation
  openTools(font ? '字体' : '项目图片')
  const dir = folder()
  const path = font ? 'assets/fonts' : 'assets/images'
  const search = document.createElement('input'), sample = document.createElement('input')
  if (dir) action(font ? '导入字体' : '导入图片', () => importFiles(dir, path, font))
  else message.textContent = '请先新建项目或将当前文档另存为项目，再导入本地素材。'
  if (font) {
    search.placeholder = '搜索项目和系统字体'
    sample.value = '山川与海 · Design 123'
    sample.setAttribute('aria-label', '试字内容')
    search.oninput = () => {
      for (const row of panel.querySelectorAll('article')) {
        row.hidden = !row.textContent?.toLowerCase().includes(search.value.toLowerCase())
      }
    }
    sample.oninput = () => panel.querySelectorAll('.sample').forEach(el => el.textContent = sample.value)
    panel.append(search, sample)
  }
  if (dir) for (const file of await dir.list(path)) {
    if (id !== generation) return
    if (file.directory || !pattern(font).test(file.name)) continue
    const full = path + '/' + file.name
    const url = path + '/' + encodeURIComponent(file.name).replaceAll("'", '%27')
    const row = document.createElement('article')
    row.textContent = file.name + ' · ' + Math.ceil(file.size / 1024) + ' KB'
    const buttons = document.createElement('div')
    buttons.className = 'row'
    panel.append(row)
    if (font) fontButtons(buttons, url, () => dir.read(full), sample)
    else {
      try {
        const img = await image(await dir.read(full), file.name)
        row.prepend(img)
        row.append(' · ' + img.naturalWidth + ' × ' + img.naturalHeight)
      } catch { row.append(' · 图片不可用') }
      action('插入', () => insert('<img src="' + url + '" alt="">'), buttons)
    }
    action('改名', async () => {
      const name = prompt('新文件名（已有引用需手动修改）', file.name)
      if (!name || name === file.name) return
      await dir.rename(full, fileName(name, font))
      input.dispatchEvent(new Event('input'))
      await show(font)
    }, buttons)
    action('删除', async () => {
      if (!confirm('从项目删除 ' + file.name + '？已有引用会失效。')) return
      await dir.remove(full)
      input.dispatchEvent(new Event('input'))
      await show(font)
    }, buttons)
    row.append(buttons)
  }
  if (!font || id !== generation) return
  for (const f of await fonts.list()) {
    if (id !== generation) return
    const row = document.createElement('article')
    row.textContent = f.name + ' · ' + f.family + ' · ' + f.weight + (f.italic ? ' 斜体' : '') + ' · #' + f.index
    panel.append(row)
    if (f.size <= 8388608) fontButtons(row, 'font://system/' + f.key, () => fonts.read(f.key), sample)
    else row.append(' · 超过 8 MiB')
  }
  search.dispatchEvent(new Event('input'))
}
export function resources() {
  if (!native) return
  for (const id of ['resources', 'fonts']) {
    byId(id).hidden = false
    byId(id).onclick = () => { void show(id === 'fonts').catch(error => message.textContent = error.message) }
  }
}
