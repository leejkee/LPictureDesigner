import { resources } from './assets'
import { canvasControls, fit, output, byId } from './canvas'
import { dirty, documentSource, projects, saveDraft, savedText } from './projects'
import { files, preferences, renderer } from './platform'
import example from './example.html?raw'

const input = document.querySelector<HTMLTextAreaElement>('#input')!
const scripts = document.querySelector<HTMLInputElement>('#scripts')!
const settings = document.querySelector<HTMLElement>('#settings')!
const openSettings = document.querySelector<HTMLButtonElement>('#open-settings')!
const back = document.querySelector<HTMLButtonElement>('#back')!
const note = document.querySelector<HTMLElement>('#preference-note')!

function showSettings(open: boolean) {
  settings.hidden = !open
  for (const panel of document.querySelectorAll<HTMLElement>('body > header, main, footer')) {
    panel.hidden = open
  }
  if (open) back.focus()
  else openSettings.focus()
}
openSettings.onclick = () => {
  history.pushState({ settings: true }, '', '#settings')
  showSettings(true)
}
back.onclick = () => history.back()
window.addEventListener('popstate', () => showSettings(Boolean(history.state?.settings)))
if (history.state?.settings) showSettings(true)

scripts.checked = preferences.scriptsEnabled()
scripts.onchange = () => {
  try {
    preferences.setScriptsEnabled(scripts.checked)
  } catch {
    scripts.checked = !scripts.checked
    note.textContent = '设置保存失败，请重试。'
    return
  }
  note.textContent = scripts.checked ? '已开启并保存。' : '已关闭并保存。'
  edit()
}
const save = document.querySelector<HTMLButtonElement>('#save')!
const toggle = document.querySelector<HTMLButtonElement>('#toggle')!
const exportButton = document.querySelector<HTMLButtonElement>('#export')!
const saved = document.querySelector('#saved')!
const status = document.querySelector<HTMLElement>('#status')!
const hint = document.querySelector<HTMLElement>('#hint')!
const stage = document.querySelector('#stage')!


let revision = 0
let rendering = false
let exporting = false
let preview: HTMLImageElement | undefined

function setStatus(state: 'idle' | 'busy' | 'ready' | 'error', message: string) {
  status.dataset.state = state
  status.textContent = message
  exportButton.disabled = exporting || !preview
}

function updateSaveState() {
  saved.textContent = dirty() ? '未保存' : savedText()
  save.disabled = !dirty() || !input.value.trim()
}

save.onclick = async () => {
  save.disabled = true
  try { await saveDraft() }
  catch (error) { setStatus('error', '保存失败 ' + (error as Error).message) }
  finally { updateSaveState() }
}

toggle.onclick = () => {
  input.hidden = !input.hidden
  toggle.setAttribute('aria-expanded', String(!input.hidden))
}

exportButton.onclick = async () => {
  if (!preview || exporting) return
  const current = revision
  exporting = true
  setStatus('busy', '正在导出…')
  const outcome = await files.exportPng(preview.src, output.filename).catch(() => 'failed' as const)
  exporting = false
  if (current !== revision) {
    exportButton.disabled = !preview
    return
  }
  const messages = {
    saved: '导出成功', cancelled: '已取消导出', failed: '导出失败，请重试', download: '已发起下载',
  }
  setStatus(outcome === 'failed' ? 'error' : 'ready', messages[outcome])
}

// Keep at most one request in flight and coalesce edits into the next frame.
async function renderLatest() {
  if (rendering || !input.value.trim()) return
  rendering = true
  const current = revision
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 35000)
  let url: string | undefined
  try {
    const start = performance.now()
    const html = await documentSource(scripts.checked)
    if (current !== revision) return
    const png = await renderer.renderToPng({ html, scripts: scripts.checked, canvas: output.canvas }, { signal: controller.signal })
    url = URL.createObjectURL(new Blob([new Uint8Array(png)], { type: 'image/png' }))
    const image = new Image()
    image.alt = 'PNG 预览'
    image.src = url
    await image.decode()
    if (current !== revision) return
    preview = image
    stage.append(image)
    fit()
    byId('metrics').textContent = image.naturalWidth + ' × ' + image.naturalHeight + ' px · ' + Math.round(performance.now() - start) + ' ms'
    url = undefined
    hint.hidden = true
    setStatus('ready', '渲染完成')
  } catch (error) {
    if (current !== revision) return
    status.dataset.error = error instanceof Error ? error.message : "Unknown"
    hint.textContent = error instanceof Error && error.message === '413'
      ? 'HTML 超过 8 MB' : scripts.checked ? '请检查脚本、资源或执行时间' : '请检查 HTML 和内嵌资源'
    if (error instanceof Error && /[一-龥]/.test(error.message)) hint.textContent = error.message
    if (status.dataset.error === 'Render failed') hint.textContent += '，或降低画布尺寸和倍率'
    setStatus('error', '渲染失败')
  } finally {
    clearTimeout(timer)
    if (url) URL.revokeObjectURL(url)
    rendering = false
    if (current !== revision) void renderLatest()
  }
}

function edit() {
  delete status.dataset.error
  byId('metrics').textContent = ''
  revision++
  updateSaveState()
  if (preview) {
    preview.remove()
    URL.revokeObjectURL(preview.src)
    preview = undefined
  }
  hint.hidden = false
  if (!input.value.trim()) {
    hint.textContent = '在编辑框中输入 HTML'
    setStatus('idle', '等待输入')
    return
  }
  hint.textContent = '正在生成预览…'
  setStatus('busy', '渲染中')
  void renderLatest()
}

input.value = example
projects(edit)
resources()
canvasControls(edit)
input.addEventListener('input', edit)
edit()
