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
        const { path, data, root } = JSON.parse(args)
        window.stores ??= { root: {}, work: {}, second: {} }
        const store = window.stores[root]
        if (op === 'directory') return window.onWorkspace(id, { value: window.picked })
        if (!store) return window.onWorkspace(id, { error: '目录已失效' })
        if (op === 'createDirectory') {
          const key = root + '/' + path
          if (window.stores[key]) return window.onWorkspace(id, { error: '已有同名文件或目录' })
          window.stores[key] = {}
          return window.onWorkspace(id, { value: key })
        }
        if (op === 'write') store[path] = data
        if (path === 'index.html' && op === 'write') window.source = new TextDecoder().decode(Uint8Array.from(atob(data), c => c.charCodeAt(0)))
        const value = { list: [], mkdir: true, info: { name: root, directory: true },
          read: store[path], write: true, exists: path in store }[op]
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
  await page.getByText('选择工作区目录').click()
  await page.getByText('暂时跳过').click()
  await page.evaluate(() => { window.picked = 'root' })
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
  await page.evaluate(() => window.onPngReady(5, true))
  await status('渲染完成')
  await page.click('#project')
  await page.evaluate(() => { window.picked = 'work' })
  await page.getByText('选择工作区', { exact: true }).click()
  await page.getByText('工作区 · work').waitFor()
  const create = async name => {
    page.once('dialog', dialog => dialog.accept(name))
    await page.getByText('新建项目').click()
  }
  await create('../越界')
  await page.getByText(/请使用有效的文件夹名称/).waitFor()
  await create('旅行海报')
  await page.waitForFunction(() => window.jobs.length === 6)
  await page.evaluate(() => window.onPngReady(6, true))
  await status('渲染完成')
  assert.deepEqual(await page.evaluate(() => Object.keys(window.stores['work/旅行海报']).sort()),
    ['index.html', 'project.json', 'script.js', 'style.css'])
  await page.click('#project')
  await create('旅行海报')
  await page.getByText(/已有同名文件或目录/).waitFor()
  await page.evaluate(() => { window.picked = 'second' })
  await page.getByText('更换工作区').click()
  await page.getByText('工作区 · second').waitFor()
  await page.click('#done')
  await input.fill('<main>original project</main>')
  await page.waitForFunction(() => window.jobs.length === 7)
  await page.evaluate(() => window.onPngReady(7, true))
  await status('渲染完成')
  await page.click('#save')
  await page.getByText('项目已保存').waitFor()
  assert.equal(await page.evaluate(() => atob(window.stores['work/旅行海报']['index.html'])), '<main>original project</main>')
  assert.deepEqual(await page.evaluate(() => window.stores.second), {})
  await page.reload()
  await page.getByText('继续使用上次的工作区').click()
  await page.getByText('工作区 · second').waitFor()
  await page.evaluate(() => localStorage.setItem('workspace', 'expired'))
  await page.reload()
  await page.getByText('继续使用上次的工作区').click()
  await page.getByText(/无法访问工作区/).waitFor()
  await page.getByText('暂时跳过').click()
  console.log('Android viewport MVP flow passed')
} finally {
  server.kill()
  await browser?.close()
}
