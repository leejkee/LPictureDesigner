import type { CanvasOptions } from '@lpicturedesigner/html-to-png/project'
import type { Preferences, FileSystem } from './preferences'
import type { ImageRenderer } from '@lpicturedesigner/html-to-png'
import { androidFiles, androidRenderer } from './android'
import { windows, windowsFiles, windowsRenderer } from './windows'

export type PreviewRenderer = ImageRenderer<{ html: string; scripts: boolean; canvas: CanvasOptions }, { signal: AbortSignal }>

const developmentRenderer: PreviewRenderer = {
  async renderToPng({ html, scripts, canvas }, options) {
    const response = await fetch('/render', {
      method: 'POST', headers: { 'X-Canvas': JSON.stringify(canvas), 'Content-Type': 'text/html', 'X-Experimental-JS': scripts ? '1' : '0' },
      body: html, signal: options?.signal,
    })
    if (!response.ok) throw new Error(String(response.status))
    return new Uint8Array(await response.arrayBuffer())
  },
}

export const renderer = window.LPictureAndroid
  ? androidRenderer(window.LPictureAndroid)
  : windows ? windowsRenderer : developmentRenderer

export const preferences: Preferences = window.LPictureAndroid ?? {
  scriptsEnabled: () => localStorage.getItem('scripts') === 'true',
  setScriptsEnabled: enabled => localStorage.setItem('scripts', String(enabled)),
}

export const files: FileSystem = window.LPictureAndroid ? androidFiles(window.LPictureAndroid) : windows ? windowsFiles : {
  async exportPng(previewUrl, filename) {
    const link = document.createElement('a')
    link.href = previewUrl
    link.download = filename
    link.click()
    return 'download'
  },
}
