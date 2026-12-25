import assert from 'node:assert/strict'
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
  await submit.click()
  await status('导出成功')
  await page.click('#toggle')
  assert.equal(await input.inputValue(), html)
  assert.equal(requests, count)
  assert.equal(downloads, 0)
  await input.fill('<img src="missing.png">')
  await status('渲染失败')
  assert.ok(await submit.isDisabled())
  assert.equal(await page.textContent('#saved'), '未保存')
  await page.reload()
  await status('渲染完成')
  assert.notEqual(await input.inputValue(), html)
  console.log('Android viewport MVP flow passed')
} finally {
  server.kill()
  await browser?.close()
}
