import type { ImageRenderer } from '@lpicturedesigner/html-to-png'
import { androidRenderer } from './android'

export type PreviewRenderer = ImageRenderer<{ html: string; scripts: boolean }, { signal: AbortSignal }>

const developmentRenderer: PreviewRenderer = {
  async renderToPng({ html, scripts }, options) {
    const response = await fetch('/render', {
      method: 'POST', headers: { 'Content-Type': 'text/html', 'X-Experimental-JS': scripts ? '1' : '0' },
      body: html, signal: options?.signal,
    })
    if (!response.ok) throw new Error(String(response.status))
    return new Uint8Array(await response.arrayBuffer())
  },
}

export const renderer = window.LPictureAndroid
  ? androidRenderer(window.LPictureAndroid)
  : developmentRenderer
