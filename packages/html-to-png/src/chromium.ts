import { existsSync } from 'node:fs'
import { readFile, realpath, stat } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { renderScript } from './script.ts'
import { chromium, type Browser } from 'playwright-core'
import { validateSize, type ImageRenderer, type PngOptions } from './index.ts'

import { openProject } from './local-project.ts'

const origin = 'https://poster.invalid'
const policy = [
  "default-src 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

export function browserOptions() {
  const locations = [
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/microsoft-edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    chromium.executablePath(),
  ]
  if (process.platform === 'win32') {
    for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]) {
      if (base) locations.push(resolve(base, 'Microsoft/Edge/Application/msedge.exe'), resolve(base, 'Google/Chrome/Application/chrome.exe'))
    }
  }
  const executablePath = process.env.LPD_BROWSER || locations.find(p => existsSync(p))
  return executablePath ? { executablePath } : { channel: 'chrome' }
}

export const chromiumRenderer: ImageRenderer = {
  async renderToPng(inputPath, options = {}) {
    const { width = 1280, height = 720, scale = 1 } = options
    validateSize(width, height, scale)
    const input = await realpath(inputPath)
    if ((await stat(input)).isDirectory()) {
      const { doc, source } = await openProject(input)
      const html = await source(!!options.scripts)
      const merged = { ...doc.canvas }
      for (const key of Object.keys(merged) as (keyof typeof merged)[]) {
        if (options[key] !== undefined) Object.assign(merged, { [key]: options[key] })
      }
      return options.scripts ? renderScript(html, merged, browserOptions()) : render({ html }, merged)
    }
    if (!/^\.html?$/i.test(extname(input)) || !(await stat(input)).isFile()) {
      throw new Error('输入必须是 HTML 文件')
    }
    if (options.scripts) return renderScript(await readFile(input, 'utf8'), options, browserOptions())
    return render({ path: input }, options)
  },
}

export async function createMemoryRenderer() {
  const browser = await chromium.launch(browserOptions())
  return {
    renderHtml: (html: string, options: PngOptions = {}) => options.scripts
      ? renderScript(html, options, browserOptions())
      : render({ html }, options, browser),
    close: () => browser.close(),
  }
}

async function render(source: { path: string } | { html: string }, options: PngOptions, shared?: Browser) {
  const { width = 1280, height = 720, scale = 1, transparent = false, fullPage = false } = options
  validateSize(width, height, scale)
  const input = 'path' in source ? source.path : 'index.html'
  const root = dirname(input)
  const entry = origin + '/' + encodeURIComponent(basename(input))
  const browser = shared ?? await chromium.launch(browserOptions())
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    javaScriptEnabled: false,
    serviceWorkers: 'block',
  })
  try {
    const page = await context.newPage()
    const failures = new Set<string>()
    page.on('console', message => {
      if (message.type() === 'error' && /violates.*Content Security Policy/i.test(message.text())
          && !/script/i.test(message.text())) failures.add(message.text())
    })
    page.on('requestfailed', request => failures.add(request.url()))
    // A virtual origin keeps the document off file:// and needs no local server.
    let opened = false
    await page.route('**/*', async route => {
      const request = route.request()
      const url = new URL(request.url())
      try {
        if (url.origin !== origin) throw new Error('禁止外部资源')
        if (request.isNavigationRequest()) {
          if (opened || url.href !== entry) throw new Error('禁止导航')
          opened = true
        }
        if ('html' in source) {
          if (!request.isNavigationRequest()) throw new Error('仅支持内嵌资源')
          return await route.fulfill({
            body: source.html,
            contentType: 'text/html; charset=utf-8',
            headers: { 'Content-Security-Policy': policy },
          })
        }
        const path = await realpath(resolve(root, decodeURIComponent(url.pathname.slice(1))))
        const rel = relative(root, path)
        if (isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep) || !(await stat(path)).isFile()) {
          throw new Error('资源超出文档目录')
        }
        await route.fulfill({ path, headers: { 'Content-Security-Policy': policy } })
      } catch {
        failures.add(url.href)
        await route.abort()
      }
    })
    await page.goto(entry, { waitUntil: 'load' })
    // Only the trusted driver evaluates code. Document scripts stay disabled.
    const size = await page.evaluate(async () => {
      await Promise.all(Array.from(document.images, image => image.decode().catch(() => {
        throw new Error('图片解码失败：' + image.currentSrc)
      })))
      await document.fonts.ready
      if (Array.from(document.fonts).some(font => font.status === 'error')) {
        throw new Error('字体加载失败')
      }
      const root = document.scrollingElement ?? document.documentElement
      return { width: root.scrollWidth, height: root.scrollHeight }
    }).catch(error => {
      if (failures.size) throw new Error('资源加载失败：' + [...failures].join(', '))
      throw error
    })
    if (fullPage) validateSize(size.width, size.height, scale)
    const png = await page.screenshot({
      type: 'png', fullPage, omitBackground: transparent, animations: 'disabled',
    })
    if (failures.size) throw new Error('资源加载失败：' + [...failures].join(', '))
    return png
  } finally {
    await context.close()
    if (!shared) await browser.close()
  }
}
