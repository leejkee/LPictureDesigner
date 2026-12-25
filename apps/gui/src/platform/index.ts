import type { ImageRenderer } from '@lpicturedesigner/html-to-png'
import { androidRenderer } from './android'

export type PreviewRenderer = ImageRenderer<{ html: string }, { signal: AbortSignal }>

const developmentRenderer: PreviewRenderer = {
  async renderToPng({ html }, options) {
    const response = await fetch('/render', {
      method: 'POST', headers: { 'Content-Type': 'text/html' },
      body: html, signal: options?.signal,
    })
    if (!response.ok) throw new Error(String(response.status))
    return new Uint8Array(await response.arrayBuffer())
  },
}

export const renderer = window.LPictureAndroid
  ? androidRenderer(window.LPictureAndroid)
  : developmentRenderer
