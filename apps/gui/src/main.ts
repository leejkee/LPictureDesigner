import { renderer } from './platform'
import example from './example.html?raw'

const input = document.querySelector<HTMLTextAreaElement>('#input')!
const scripts = document.querySelector<HTMLInputElement>('#scripts')!
scripts.checked = false
scripts.addEventListener('change', edit)
const save = document.querySelector<HTMLButtonElement>('#save')!
const toggle = document.querySelector<HTMLButtonElement>('#toggle')!
const exportButton = document.querySelector<HTMLButtonElement>('#export')!
const saved = document.querySelector('#saved')!
const status = document.querySelector<HTMLElement>('#status')!
const hint = document.querySelector<HTMLElement>('#hint')!
const stage = document.querySelector('#stage')!

let snapshot = ''
let revision = 0
let rendering = false
let preview: HTMLImageElement | undefined

function setStatus(state: 'idle' | 'busy' | 'ready' | 'error', message: string) {
  status.dataset.state = state
  status.textContent = message
  exportButton.disabled = state !== 'ready'
}

function updateSaveState() {
  const dirty = snapshot !== input.value
  saved.textContent = dirty ? '未保存' : snapshot ? '已保存到内存' : ''
  save.disabled = !dirty || !input.value.trim()
}

save.onclick = () => {
  snapshot = input.value
  updateSaveState()
}

toggle.onclick = () => {
  input.hidden = !input.hidden
  toggle.setAttribute('aria-expanded', String(!input.hidden))
}

exportButton.onclick = () => {
  // MVP-001 intentionally performs no download or file operation.
  setStatus('ready', '导出成功')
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
    const png = await renderer.renderToPng({ html: input.value, scripts: scripts.checked }, { signal: controller.signal })
    url = URL.createObjectURL(new Blob([new Uint8Array(png)], { type: 'image/png' }))
    const image = new Image()
    image.alt = 'PNG 预览'
    image.src = url
    await image.decode()
    if (current !== revision) return
    preview = image
    stage.append(image)
    url = undefined
    hint.hidden = true
    setStatus('ready', '渲染完成')
  } catch (error) {
    if (current !== revision) return
    status.dataset.error = error instanceof Error ? error.message : "Unknown"
    hint.textContent = error instanceof Error && error.message === '413'
      ? 'HTML 超过 8 MB' : scripts.checked ? '请检查脚本、资源或执行时间' : '请检查 HTML 和内嵌资源'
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
input.addEventListener('input', edit)
edit()
