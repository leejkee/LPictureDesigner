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
