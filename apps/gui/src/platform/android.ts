import type { Preferences, FileSystem, ExportResult } from './preferences'
import type { PreviewRenderer } from './index'

interface AndroidBridge extends Preferences {
  request(id: number, op: string, args: string): void
  exportPng(id: number, filename: string): void
  render(id: number, html: string, scripts: boolean, options: string): void
}

declare global {
  interface Window {
    onExportFinished?: (status: ExportResult) => void
    LPictureAndroid?: AndroidBridge
    onPngReady?: (id: number, ok: boolean) => void
  }
}

let sequence = 0

export function androidRenderer(bridge: AndroidBridge): PreviewRenderer {
  return {
    async renderToPng({ html, scripts, canvas }, options) {
      if (new Blob([html]).size > 8 * 1024 * 1024) throw new Error('413')
      const id = ++sequence
      const signal = options?.signal
      const controller = new AbortController()
      const abort = () => controller.abort()
      if (signal?.aborted) throw new Error('Aborted')
      signal?.addEventListener('abort', abort, { once: true })
      try {
        await new Promise<void>((resolve, reject) => {
          controller.signal.addEventListener('abort', () => reject(new Error('Aborted')), { once: true })
          window.onPngReady = (requestId, ok) => {
            if (id !== requestId) return
            if (ok) resolve()
            else reject(new Error('Render failed'))
          }
          bridge.render(id, html, scripts, JSON.stringify(canvas))
        })
        const response = await fetch('/png/' + id, { signal }).catch(() => { throw new Error('PNG transfer failed') })
        if (!response.ok) throw new Error('PNG unavailable')
        return new Uint8Array(await response.arrayBuffer())
      } finally {
        signal?.removeEventListener('abort', abort)
        delete window.onPngReady
      }
    },
  }
}

export function androidFiles(bridge: AndroidBridge): FileSystem {
  return {
    exportPng(_url, filename) {
      return new Promise(resolve => {
        window.onExportFinished = result => {
          delete window.onExportFinished
          resolve(result)
        }
        bridge.exportPng(sequence, filename)
      })
    },
  }
}
