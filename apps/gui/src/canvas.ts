import { validateSize } from '@lpicturedesigner/html-to-png'
import { defaults } from '@lpicturedesigner/html-to-png/project'

export const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const field = (id: string) => byId<HTMLInputElement>(id)
export const tools = byId<HTMLDialogElement>('tools')
export const message = byId('message')
export const panel = byId('panel')
const form = byId<HTMLFormElement>('dimensions')
export const output = { canvas: { ...defaults }, filename: 'LPicture.png' }
export function openTools(title: string) {
  byId('title').textContent = title
  panel.replaceChildren()
  message.textContent = ''
  form.hidden = true
  if (!tools.open) tools.showModal()
  tools.scrollTop = 0
}
byId('done').onclick = () => tools.close()

export function canvasControls(edit: () => void) {
  const w = field('width'), h = field('height')
  let ratio = 1
  const reset = () => {
    ratio = +w.value / +h.value
    field('preset').value = w.value + '×' + h.value
  }
  byId('options').onclick = () => {
    openTools('画布与导出')
    form.hidden = false
    const c = output.canvas
    w.value = String(c.width)
    h.value = String(c.height)
    field('scale').value = String(c.scale)
    field('long').checked = c.fullPage
    field('alpha').checked = c.transparent
    field('filename').value = output.filename
    reset()
  }
  field('preset').onchange = () => {
    if (!field('preset').value) return
    ;[w.value, h.value] = field('preset').value.split('×')
    reset()
  }
  field('lock').onchange = reset
  byId('rotate').onclick = () => {
    ;[w.value, h.value] = [h.value, w.value]
    reset()
  }
  for (const input of [w, h]) input.oninput = () => {
    field('preset').value = ''
    if (!field('lock').checked) return
    if (input === w) h.value = String(Math.round(+w.value / ratio))
    else w.value = String(Math.round(+h.value * ratio))
  }
  form.onsubmit = event => {
    event.preventDefault()
    try {
      const width = +w.value, height = +h.value, scale = +field('scale').value
      validateSize(width, height, scale)
      const name = field('filename').value.trim().replace(/\.png$/i, '')
      if (!name || /[\\/:*?"<>|]/.test(name)) throw new Error('请填写有效的文件名')
      output.filename = name + '.png'
      const canvas = { width, height, scale, transparent: field('alpha').checked, fullPage: field('long').checked }
      tools.close()
      if (JSON.stringify(canvas) === JSON.stringify(output.canvas)) return
      output.canvas = canvas
      edit()
    } catch (error) {
      message.textContent = (error as Error).message
    }
  }
}

const stage = byId('stage')
let zoom = 0, x = 0, y = 0
function paint() {
  const img = stage.querySelector('img')
  if (!img) return
  const fit = Math.min(stage.clientWidth / img.naturalWidth, stage.clientHeight / img.naturalHeight)
  const factor = zoom || fit
  const limit = (v: number, size: number) => Math.sign(v) * Math.min(Math.abs(v), Math.max(0, size / 2))
  x = limit(x, img.naturalWidth * factor - stage.clientWidth)
  y = limit(y, img.naturalHeight * factor - stage.clientHeight)
  img.style.width = img.naturalWidth * factor + 'px'
  img.style.transform = 'translate(' + x + 'px,' + y + 'px)'
}
export function fit() { zoom = x = y = 0; paint() }
byId('fit').onclick = fit
byId('actual').onclick = () => { zoom = 1; x = y = 0; paint() }
byId('expand').onclick = () => {
  const full = byId('canvas').classList.toggle('full')
  byId('expand').textContent = full ? '退出' : '全屏'
  fit()
}
new ResizeObserver(paint).observe(stage)
const points = new Map<number, PointerEvent>()
stage.onpointerdown = e => { stage.setPointerCapture(e.pointerId); points.set(e.pointerId, e) }
stage.onpointerup = stage.onpointercancel = e => { points.delete(e.pointerId) }
stage.onpointermove = e => {
  const prev = points.get(e.pointerId), img = stage.querySelector('img')
  if (!prev || !img) return
  const other = [...points.values()].find(p => p !== prev)
  if (other) {
    const distance = (p: PointerEvent) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY)
    zoom = Math.min(8, Math.max(0.01, img.width / img.naturalWidth * distance(e) / Math.max(1, distance(prev))))
  } else {
    x += e.clientX - prev.clientX
    y += e.clientY - prev.clientY
  }
  points.set(e.pointerId, e)
  paint()
}
