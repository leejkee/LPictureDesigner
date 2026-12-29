import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, readdir, mkdir, symlink, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const { chromium } = createRequire(new URL('../../packages/html-to-png/package.json', import.meta.url))('playwright-core')
const profile = await mkdtemp(resolve('native/windows/build/test-'))
const project = resolve(profile, '测试项目')
await mkdir(resolve(project, 'assets/images'), { recursive: true })
await mkdir(resolve(project, 'assets/fonts'))
await mkdir(resolve(profile, 'other'))
await symlink(resolve(profile, 'other'), resolve(project, 'outside'), 'junction')
const root = crypto.randomUUID()
const registry = 'HKCU\\Software\\LPictureDesigner\\Projects'
const register = (operation, key = root) => execFileSync('reg.exe', [operation, registry, '/v', key,
  ...(operation === 'add' ? ['/d', project] : []), '/f'], { windowsHide: true })
await writeFile(resolve(project, 'project.json'), JSON.stringify({
  version: 1, name: '测试', entry: 'index.html',
  canvas: { width: 100, height: 80, scale: 1, fullPage: false, transparent: false },
}))
await writeFile(resolve(project, 'index.html'), '<p>测试</p>')
register('add')
const app = spawn(resolve(process.argv[2] ?? 'native/windows/build/Release/LPictureDesigner.exe'), [], {
  windowsHide: false,
  env: { ...process.env, WEBVIEW2_USER_DATA_FOLDER: profile, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=0' },
})

let browser, child
try {
  for (let i = 0; i < 100 && !browser; i++) {
    await wait(150)
    const port = await readFile(resolve(profile, 'EBWebView/DevToolsActivePort'), 'utf8').catch(() => '')
    if (port) browser = await chromium.connectOverCDP('http://127.0.0.1:' + port.split(/\s/)[0])
  }
  assert(browser)
  const context = browser.contexts()[0]
  for (let i = 0; i < 60 && !context.pages().some(p => p.url().includes('editor.invalid')); i++) await wait(100)
  const page = context.pages().find(p => p.url().includes('editor.invalid'))
  assert(page, JSON.stringify([app.exitCode,context.pages().map(p => p.url())]))
  await page.waitForURL('https://editor.invalid/index.html')
  page.setDefaultTimeout(18000)
  async function ready(state = 'ready') {
    await page.waitForSelector('#status[data-state="' + state + '"]')
    console.log(await page.locator('#status').textContent(), await page.locator('#metrics').textContent())
  }
  const input = page.locator('#input')

  await ready()
  assert.match(await page.locator('#metrics').textContent(), /1080 × 1440/)
  await page.getByText('选择工作区目录').waitFor()
  await page.getByText('暂时跳过').click()
  await page.evaluate(root => localStorage.setItem('workspace', root), root)
  await page.reload()
  await page.getByText('继续使用上次的工作区').click()
  await page.getByText('工作区 · 测试项目').waitFor()
  async function create(name) {
    await page.evaluate(name => { window.prompt = () => name }, name)
    await page.getByText('新建项目').click()
  }
  await create('../越界')
  await page.getByText(/请使用有效的文件夹名称/).waitFor()
  await create('旅行海报')
  await page.waitForSelector('#tools', { state: 'hidden' })
  child = await page.evaluate(() => JSON.parse(localStorage.getItem('recent'))[0].root)
  const folder = resolve(project, '旅行海报')
  assert.deepEqual((await readdir(folder)).sort(), ['assets','index.html','project.json','script.js','style.css'])
  assert.deepEqual((await readdir(resolve(folder,'assets'))).sort(), ['fonts','images'])
  assert.equal(JSON.parse(await readFile(resolve(folder,'project.json'),'utf8')).name, '旅行海报')
  await ready()
  await page.click('#project')
  await create('旅行海报')
  await page.getByText(/已有同名文件或目录/).waitFor()
  await page.getByText('最近 · 旅行海报').click()
  await ready()
  await page.click('#fonts')
  await page.waitForSelector('#panel article')
  await page.click('#done')
  await page.evaluate(root => localStorage.setItem('recent', JSON.stringify([{root,name:'测试'}])), root)
  await page.click('#project')
  await page.getByText('最近 · 测试').click()
  await page.waitForFunction(() => document.querySelector('#input').value === '<p>测试</p>')
  await ready()
  await input.fill('<p>已编辑</p>')
  await ready()
  await page.click('#save')
  await page.getByText('项目已保存').waitFor()
  assert.equal(await readFile(resolve(project,'index.html'),'utf8'), '<p>已编辑</p>')
  for (const path of ['../project.json', 'outside/index.html', 'C:/Windows/test', 'index.html:stream']) {
    const error = await page.evaluate(({root,path}) => new Promise(resolve => {
      const view = window.chrome.webview
      function receive({data}) {
        if (data.id !== 9999) return
        view.removeEventListener('message',receive)
        resolve(data.error)
      }
      view.addEventListener('message', receive)
      view.postMessage({id:9999,op:'exists',args:{root,path}})
    }), {root,path})
    assert(error, path)
  }
  await page.click('#options')
  await page.fill('#width', '100')
  await page.fill('#height', '80')
  await page.check('#long')
  await page.check('#alpha')
  await page.selectOption('#scale', '2')
  await page.click('#apply')
  const html = '<body style="margin:0"><div style="height:160px;width:50%;background:red"></div><script>document.querySelector("div").style.background="blue"</script>'
  await input.fill(html)
  await ready()
  async function pixel(x) {
    return page.locator('#stage img').evaluate((img,x) => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img,0,0)
      return [img.naturalWidth,img.naturalHeight,...ctx.getImageData(x,10,1,1).data]
    }, x)
  }
  assert.deepEqual(await pixel(10), [200,320,255,0,0,255])
  assert.deepEqual(await pixel(180), [200,320,0,0,0,0])
  await page.click('#open-settings')
  await page.check('#scripts')
  await page.click('#back')
  await ready()
  assert.deepEqual(await pixel(10), [200,320,0,0,255,255])
  await input.fill('<img src="https://example.invalid/image.png">')
  await ready('error')
  await input.fill('<script>throw Error()</script>')
  await ready('error')
  await input.fill('<script>while(true){}</script>')
  await ready('error')
  await input.fill(html)
  await ready()
} finally {
  await browser?.close()
  app.kill()
  if (child) register('delete', child)
  register('delete')
}
