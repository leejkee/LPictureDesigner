import { readFile } from 'node:fs/promises'
import { chromium, type LaunchOptions } from 'playwright-core'
import { validateSize, type PngOptions } from './index.ts'

// No filesystem resolver or shared browser for executable documents.
export async function renderScript(html: string, options: PngOptions, launch: LaunchOptions) {
  const { width = 1280, height = 720, scale = 1 } = options
  validateSize(width, height, scale)
  if (Buffer.byteLength(html) > 8388608) throw new Error('HTML 超过 8 MiB')
  const template = await readFile(new URL('../sandbox/frame.html', import.meta.url), 'utf8')
  const source = html.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  const shell = template.replace('<!doctype html>', options.fullPage ? '<!doctype html><html data-long>' : '<!doctype html>').replace('{{SOURCE}}', () => source)
  const browser = await chromium.launch({
    ...launch,
    args: ['--disable-background-networking', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
  })
  let phase = '启动'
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
    phase = '加载文档'
    await page.goto(entry)
    phase = '等待布局'
    if (options.fullPage) {
      await page.waitForFunction(() => document.documentElement.dataset.height || document.documentElement.dataset.render)
      phase = '等待绘制'
    }
    const result = await page.waitForFunction(() => document.documentElement.dataset.render)
    if (await result.jsonValue() !== 'ready') throw new Error('脚本、内嵌资源或布局无效')
    const outputHeight = options.fullPage ? await page.evaluate(() => Number(document.documentElement.dataset.height)) : height
    validateSize(width, outputHeight, scale)
    // The child already has its final dimensions. Grow only the outer viewport,
    // leaving the document isolated and avoiding a second full-page layout.
    phase = '调整视口'
    if (outputHeight !== height) await page.setViewportSize({ width, height: outputHeight })
    phase = '截取 PNG'
    return await page.screenshot({ type: 'png', omitBackground: options.transparent })
  } catch (error) {
    if (timedOut) throw new Error('脚本渲染超时（' + phase + '）')
    throw error
  } finally {
    clearTimeout(timer)
    await browser.close()
  }
}
