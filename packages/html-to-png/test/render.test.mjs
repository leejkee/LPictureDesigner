import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { PNG } from 'pngjs'
import { chromiumRenderer } from '../src/chromium.ts'

async function fixture(t, html) {
  const dir = await mkdtemp(join(tmpdir(), 'poster-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await writeFile(join(dir, 'style.css'), 'img{display:block}body{margin:0}main{height:100px;width:50vw;background:#123456}')
  await writeFile(join(dir, 'dot.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>')
  const input = join(dir, '测试 poster.html')
  await writeFile(input, '<!doctype html><link rel="stylesheet" href="style.css">' + html)
  return options => chromiumRenderer.renderToPng(input, options)
}

test('relative assets, disabled scripts, CSS layout, alpha and 2x density', async t => {
  const render = await fixture(t, `<main><img src="dot.svg" onload="document.body.remove()"></main>
    <script>document.body.remove()</script><script src="data:text/javascript,document.body.remove()"></script>`)
  const { width, height, data } = PNG.sync.read(await render({
    width: 80, height: 40, scale: 2, transparent: true,
  }))
  assert.deepEqual([width, height], [160, 80])
  const pixel = x => [...data.subarray(x * 4, x * 4 + 4)]
  assert.deepEqual(pixel(5), [255, 0, 0, 255])
  assert.deepEqual(pixel(79), [18, 52, 86, 255])
  assert.equal(pixel(80)[3], 0)
})

test('full page includes content below the viewport', async t => {
  const render = await fixture(t, '<main></main>')
  const png = PNG.sync.read(await render({ width: 80, height: 40, fullPage: true }))
  assert.equal(png.height, 100)
})

test('missing local resources fail the export', async t => {
  const render = await fixture(t, '<img src="missing.png">')
  await assert.rejects(render(), /missing.png/)
})

test('reject invalid dimensions before launching a browser', async () => {
  await assert.rejects(chromiumRenderer.renderToPng('test.html', { width: 0 }), /正整数/)
})

test('a symlink cannot load files outside the design directory', { skip: process.platform === 'win32' }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'link-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const input = join(dir, 'index.html')
  await writeFile(input, '<link rel="stylesheet" href="outside.css">')
  await symlink(import.meta.dirname + '/../package.json', join(dir, 'outside.css'))
  await assert.rejects(chromiumRenderer.renderToPng(input), /outside.css/)
})

test('experimental scripts can draw but cannot access parent or storage; long content fits', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dynamic-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const input = join(dir, 'poster.html')
  const options = { scripts: true, width: 120, height: 100 }
  await writeFile(input, `<!doctype html><body style="margin:0"><canvas width="120" height="300" style="display:block"></canvas>
    <script>
      let isolated = 0
      try { parent.document.title } catch { isolated++ }
      try { localStorage.setItem("a","b") } catch { isolated++ }
      if (isolated === 2) {
        const ctx = document.querySelector('canvas').getContext('2d')
        ctx.fillStyle = 'red'
        ctx.fillRect(0, 240, 120, 60)
      }
    </script>`)
  const png = PNG.sync.read(await chromiumRenderer.renderToPng(input, options))
  const index = (90 * png.width + 60) * 4
  assert.deepEqual([...png.data.subarray(index, index + 4)], [255, 0, 0, 255])
  await writeFile(input, '<script src="https://example.invalid/script.js"></script>')
  await assert.rejects(chromiumRenderer.renderToPng(input, options), /脚本/)
})

test('a stalled script times out and the next render succeeds', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'timeout-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const input = join(dir, 'poster.html')
  await writeFile(input, '<script>while(true){}</script>')
  await assert.rejects(chromiumRenderer.renderToPng(input, { scripts: true }), /超时/)
  await writeFile(input, '<body>ok</body>')
  assert.ok((await chromiumRenderer.renderToPng(input, { scripts: true })).length)
})

test('project CSS, local JS, alpha, long output and explicit overrides', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'project-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await writeFile(join(dir, 'project.json'), JSON.stringify({
    version: 1, name: 'Example', entry: 'index.html',
    canvas: { width: 80, height: 40, scale: 2, transparent: true, fullPage: true },
  }))
  await writeFile(join(dir, 'index.html'), '<!doctype html><link rel="stylesheet" href="style.css"><body><main></main><script src="script.js"></script>')
  await writeFile(join(dir, 'style.css'), 'body{margin:0}main{width:40px;height:100px;background:url("dot.svg")}')
  await writeFile(join(dir, 'dot.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>')
  await writeFile(join(dir, 'script.js'), 'document.querySelector("main").style.height="150px"')
  for (const scripts of [false, true]) {
    const png = PNG.sync.read(await chromiumRenderer.renderToPng(dir, { scripts }))
    assert.deepEqual([png.width, png.height], [160, scripts ? 300 : 200])
    assert.deepEqual([...png.data.subarray(0, 4)], [255, 0, 0, 255])
    const bottom = (png.height - 1) * png.width * 4
    const rows = Array.from({ length: png.height }, (_, y) => png.data[y * png.width * 4])
    assert.deepEqual([...png.data.subarray(bottom, bottom + 4)], [255, 0, 0, 255],
      'scripts=' + scripts + ' last red row=' + rows.lastIndexOf(255))
    assert.equal(png.data.at(-1), 0)
  }
  const fixed = PNG.sync.read(await chromiumRenderer.renderToPng(dir, { fullPage: false, scale: 1 }))
  assert.deepEqual([fixed.width, fixed.height], [80, 40])
})

test('project resolver rejects network, traversal and unsupported files before reading', async () => {
  const { resolveDocument } = await import('../src/project.ts')
  let reads = 0
  for (const ref of ['../x.png', '%2e%2e/x.png', '/x.png', 'https://cdn.invalid/x.png', 'file:///x.png', 'x.json']) {
    await assert.rejects(resolveDocument('<img src="' + ref + '">', async () => { reads++ }, true))
  }
  assert.equal(reads, 0)
})
