import { readFile } from 'node:fs/promises'
import { chromium, type LaunchOptions } from 'playwright-core'
import { validateSize, type PngOptions } from './index.ts'

// No filesystem resolver or shared browser for executable documents.
export async function renderScript(html: string, options: PngOptions, launch: LaunchOptions) {
  const { width = 1280, height = 720, scale = 1 } = options
  validateSize(width, height, scale)
  if (Buffer.byteLength(html) > 8388608) throw new Error('HTML 超过 8 MiB')
  if (options.fullPage) throw new Error('实验 JS 模式会将长图缩放至画布，不能同时使用 --full-page')
  const template = await readFile(new URL('../sandbox/frame.html', import.meta.url), 'utf8')
  const source = html.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  const shell = template.replace('{{SOURCE}}', () => source)
  const browser = await chromium.launch({
    ...launch,
    args: ['--disable-background-networking', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
  })
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    void browser.close()
  }, 10000)
  try {
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor: scale, offline: true,
      serviceWorkers: 'block', acceptDownloads: false,
    })
    const entry = 'https://preview.invalid/index.html'
    let loaded = false
    await page.context().route('**/*', route => {
      const request = route.request()
      if (loaded || request.url() !== entry || !request.isNavigationRequest()) return route.abort()
      loaded = true
      return route.fulfill({
        contentType: 'text/html; charset=utf-8', body: shell,
        headers: { 'Content-Security-Policy': "frame-src 'self'; base-uri 'none'; form-action 'none'" },
      })
    })
    await page.goto(entry)
    const result = await page.waitForFunction(() => document.documentElement.dataset.render)
    if (await result.jsonValue() !== 'ready') throw new Error('脚本、内嵌资源或布局无效')
    return await page.screenshot({ type: 'png', omitBackground: options.transparent })
  } catch (error) {
    if (timedOut) throw new Error('脚本渲染超时')
    throw error
  } finally {
    clearTimeout(timer)
    await browser.close()
  }
}
