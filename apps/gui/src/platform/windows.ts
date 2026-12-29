import type { PreviewRenderer } from './index'
import type { FileSystem } from './preferences'

interface WebView {
  postMessage(message: object): void
  addEventListener(name: 'message', callback: (event: MessageEvent) => void): void
}

const webview = (window as Window & { chrome?: { webview?: WebView } }).chrome?.webview
export const windows = !!webview && location.origin === 'https://editor.invalid'
let next = 0
const pending = new Map<number, (value: unknown, error?: string) => void>()
if (windows) {
  document.documentElement.classList.add('windows')
  webview!.addEventListener('message', ({ data }) => {
    pending.get(data.id)?.(data.value, data.error)
    pending.delete(data.id)
  })
}

export function windowsRequest<T>(op: string, args: object, signal?: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const id = ++next
    const abort = () => {
      pending.delete(id)
      reject(new Error('Aborted'))
    }
    if (signal?.aborted) return abort()
    signal?.addEventListener('abort', abort, { once: true })
    pending.set(id, (value, error) => {
      signal?.removeEventListener('abort', abort)
      if (error) reject(new Error(error))
      else resolve(value as T)
    })
    try { webview!.postMessage({ id, op, args }) }
    catch (e) { pending.delete(id); reject(e) }
  })
}

let preview = 0
export const windowsRenderer: PreviewRenderer = {
  async renderToPng(source, options) {
    if (new Blob([source.html]).size > 8388608) throw new Error('413')
    const result = await windowsRequest<{ png: string; token: number }>('render', source, options?.signal)
    const raw = atob(result.png)
    const bytes = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
    preview = result.token
    return bytes
  },
}
export const windowsFiles: FileSystem = {
  exportPng: (_, filename) => windowsRequest('export', { filename, token: preview }),
}
