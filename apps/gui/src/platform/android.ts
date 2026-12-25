import type { PreviewRenderer } from './index'

interface AndroidBridge {
  render(id: number, html: string, scripts: boolean): void
}

declare global {
  interface Window {
    LPictureAndroid?: AndroidBridge
    onPngReady?: (id: number, ok: boolean) => void
  }
}

export function androidRenderer(bridge: AndroidBridge): PreviewRenderer {
  let sequence = 0
  return {
    async renderToPng({ html, scripts }, options) {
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
          bridge.render(id, html, scripts)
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
