import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { PNG } from 'pngjs'

const server = spawn(process.execPath, ['packages/html-to-png/src/server.ts'], {
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  await Promise.race([
    once(server.stdout, 'data', { signal: AbortSignal.timeout(30000) }),
    once(server, 'exit').then(() => { throw new Error('Service stopped') }),
  ])
  browser = await chromium.launch(process.env.LPD_BROWSER
    ? { executablePath: process.env.LPD_BROWSER } : { channel: 'chrome' })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true })
  const input = page.locator('textarea')
  const submit = page.locator('#export')
  const status = text => page.locator('#status').filter({ hasText: text }).waitFor()
  let requests = 0
  let downloads = 0
  page.on('request', req => { if (req.method() === 'POST') requests++ })
  page.on('download', () => downloads++)
  await page.goto('http://127.0.0.1:4173/')
  await status('渲染完成')
  if (process.env.MVP_SCREENSHOT) await page.screenshot({ path: process.env.MVP_SCREENSHOT })
  await page.click('#open-settings')
  await page.getByRole('heading', { name: '设置' }).waitFor()
  if (process.env.SETTINGS_SCREENSHOT) await page.screenshot({ path: process.env.SETTINGS_SCREENSHOT })
  await page.check('#scripts')
  await page.click('#back')
  await status('渲染完成')
  await page.reload()
  await page.click('#open-settings')
  assert.ok(await page.isChecked('#scripts'))
  await page.uncheck('#scripts')
  await page.goBack()
  await input.fill('')
  await status('等待输入')
  assert.ok(await submit.isDisabled())
  await input.fill('<main>old</main>')
  const html = '<body style="background:#123456"><script>document.body.remove()</script>'
  await input.fill(html)
  await page.click('#save')
  assert.equal(await page.textContent('#saved'), '已保存到内存')
  await page.click('#toggle')
  assert.ok(await input.isHidden())
  await status('渲染完成')
  const bytes = await page.locator('#stage img').evaluate(async img => {
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    canvas.getContext('2d').drawImage(img, 0, 0)
    return canvas.toDataURL().split(',')[1]
  })
  const png = PNG.sync.read(Buffer.from(bytes, 'base64'))
  assert.deepEqual([png.width, png.height], [1080, 1440])
  assert.deepEqual([...png.data.subarray(0, 3)], [18, 52, 86])
  const count = requests
  const expected = await page.locator('#stage img').evaluate(async img => {
    const buffer = await (await fetch(img.src)).arrayBuffer()
    return Array.from(new Uint8Array(buffer))
  })
  const downloadPromise = page.waitForEvent('download')
  await submit.click()
  const download = await downloadPromise
  assert.deepEqual(await readFile(await download.path()), Buffer.from(expected))
  await status('已发起下载')
  await page.click('#toggle')
  assert.equal(await input.inputValue(), html)
  assert.equal(requests, count)
  assert.equal(downloads, 1)
  await input.fill('<img src="missing.png">')
  await status('渲染失败')
  assert.ok(await submit.isDisabled())
  assert.equal(await page.textContent('#saved'), '未保存')
  await page.reload()
  await status('渲染完成')
  assert.notEqual(await input.inputValue(), html)
  // Change settings before the previous native request completes.
  await page.addInitScript(() => {
    window.jobs = []
    window.exports = []
    let scripts = true
    window.LPictureAndroid = {
      scriptsEnabled: () => scripts,
      setScriptsEnabled: enabled => { scripts = enabled },
      request(id, op, args) {
        const { path, data } = JSON.parse(args)
        window.store ??= {}
        if (op === 'write') window.store[path] = data
        if (path === 'index.html' && op === 'write') window.source = new TextDecoder().decode(Uint8Array.from(atob(data), c => c.charCodeAt(0)))
        const value = { directory: 'root', list: [], mkdir: true, info: { directory: true },
          read: window.store[path], write: true, exists: path in window.store }[op]
        window.onWorkspace(id, { value })
      },
      render: (id, html, enabled, options) => window.jobs.push({ id, enabled, canvas: JSON.parse(options) }),
      exportPng: id => window.exports.push(id),
    }
  })
  await page.route('**/png/*', route =>
    route.fulfill({ contentType: 'image/png', body: Buffer.from(expected) }))
  await page.reload()
  await page.waitForFunction(() => window.jobs.length === 1)
  await page.click('#open-settings')
  assert.ok(await page.isChecked('#scripts'))
  await page.uncheck('#scripts')
  await page.click('#back')
  await page.evaluate(() => window.onPngReady(1, true))
  await page.waitForFunction(() => window.jobs.length === 2)
  assert.ok(await submit.isDisabled())
  assert.equal(await page.locator('#stage img').count(), 0)
  assert.deepEqual(await page.evaluate(() => window.jobs.map(job => job.enabled)), [true, false])
  await page.evaluate(() => window.onPngReady(2, true))
  await status('渲染完成')
  for (const [result, message] of [
    ['cancelled', '已取消导出'], ['failed', '导出失败，请重试'], ['saved', '导出成功'],
  ]) {
    await submit.click()
    assert.ok(await submit.isDisabled())
    await page.evaluate(value => window.onExportFinished(value), result)
    await status(message)
    assert.ok(await submit.isEnabled())
  }
  assert.deepEqual(await page.evaluate(() => window.exports), [2, 2, 2])
  await page.click('#options')
  await page.fill('#width', '320')
  await page.fill('#height', '180')
  await page.check('#long')
  await page.selectOption('#scale', '2')
  await page.click('#apply')
  await page.waitForFunction(() => window.jobs.length === 3)
  assert.deepEqual(await page.evaluate(() => window.jobs.at(-1).canvas), {
    width: 320, height: 180, scale: 2, fullPage: true, transparent: false,
  })
  await page.evaluate(() => window.onPngReady(3, true))
  await status('渲染完成')
  await page.click('#expand')
  await page.click('#actual')
  await page.click('#fit')
  await page.click('#expand')
  await page.click('#project')
  page.once('dialog', dialog => dialog.accept('海报'))
  await page.getByText('另存为项目').click()
  await page.getByText('项目已保存').waitFor()
  await page.waitForFunction(() => window.jobs.length === 4)
  await page.evaluate(() => window.onPngReady(4, true))
  await status('渲染完成')
  await page.click('#project')
  await page.getByText('关闭项目').click()
  await status('等待输入')
  await page.click('#project')
  await page.getByText('最近 · 海报').click()
  await page.waitForFunction(() => window.jobs.length === 5)
  assert.equal(await input.inputValue(), await page.evaluate(() => window.source))
  assert.equal(await page.evaluate(() => window.jobs.at(-1).canvas.width), 320)
  console.log('Android viewport MVP flow passed')
} finally {
  server.kill()
  await browser?.close()
}
