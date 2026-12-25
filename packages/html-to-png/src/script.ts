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
    let outputHeight = height
    if (options.fullPage) {
      // A clipped cross-origin child may not receive animation frames. Once the
      // child has decoded assets and reported a stable height, expose it fully
      // and observe layout from the trusted outer document.
      const measured = await page.waitForFunction(() => document.documentElement.dataset.height ||
        (document.documentElement.dataset.render === 'failed' && '-1'))
      outputHeight = Number(await measured.jsonValue())
      if (outputHeight === -1) throw new Error('脚本、内嵌资源或布局无效')
      validateSize(width, outputHeight, scale)
      phase = '调整视口'
      await page.setViewportSize({ width, height: outputHeight })
      phase = '等待绘制'
      await page.waitForFunction(h => innerHeight === h, outputHeight)
    }
    const result = await page.waitForFunction(() => document.documentElement.dataset.render, null, {
      timeout: options.fullPage ? 4000 : 10000, polling: 50,
    }).catch(async error => {
      if (timedOut) throw error
      const outer = await page.evaluate(() => document.querySelector('iframe')?.offsetHeight)
      const child = await page.frames()[1]?.evaluate(() => [innerWidth, innerHeight, document.documentElement.scrollHeight])
      throw new Error('绘制确认超时 ' + JSON.stringify({ outer, child, outputHeight }))
    })
    if (await result.jsonValue() !== 'ready') throw new Error('脚本、内嵌资源或布局无效')
    phase = '截取 PNG'
    const png = await page.screenshot({
      type: 'png', omitBackground: options.transparent,
      ...(options.fullPage && { fullPage: true, clip: { x: 0, y: 0, width, height: outputHeight } }),
    })
    if (png.readUInt32BE(16) !== width * scale || png.readUInt32BE(20) !== outputHeight * scale)
      throw new Error('PNG 尺寸与画布不一致')
    return png
  } catch (error) {
    if (timedOut) throw new Error('脚本渲染超时（' + phase + '）')
    throw error
  } finally {
    clearTimeout(timer)
    await browser.close()
  }
}
