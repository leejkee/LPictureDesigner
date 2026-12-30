// Run the installed executable outside the repository and away from its node_modules.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, writeFile, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { PNG } from 'pngjs'

const exe = resolve(process.argv[2])
const js = exe.endsWith('.js')
const cwd = await mkdtemp(join(tmpdir(), 'lpd agent '))
function run(args, ok = true) {
  const result = spawnSync(js ? process.execPath : exe, [...(js ? [exe] : []), ...args, '--json'], { cwd, encoding: 'utf8', timeout: 45000, shell: false })
  if (result.error) throw result.error
  assert.equal(result.status, ok ? 0 : 1, result.stderr + result.stdout)
  const data = JSON.parse(result.stdout)
  assert.equal(data.success, ok, result.stdout)
  return data
}
run(['doctor'])
const skills = ['skill', 'install', '--dir', 'my skills']
const { installed } = run(skills)
assert.match(await readFile(join(installed, 'SKILL.md'), 'utf8'), /^---\nname: lpicturedesigner/)
await readFile(join(installed, 'references/project.md'))
run(skills, false)
const project = '旅行 poster'
const init = ['init', project, '--width', '320', '--height', '240']
const info = run(init)
assert.equal(run(['inspect', project]).updatedAt, info.updatedAt)
run(init, false)
run(['init', 'AUX.txt'], false)
run(['init', 'huge', '--width', '20000'], false)
run(['validate', project])
await writeFile(join(cwd, project, 'index.html'), '<!doctype html><link rel="stylesheet" href="style.css"><img src="assets/images/dot.svg"><script src="script.js"></script>')
run(['validate', project], false)
await writeFile(join(cwd, 'dot.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"><rect width="30" height="30" fill="red"/></svg>')
const add = ['assets', 'import', project, 'dot.svg']
assert.equal(run(add).asset, 'assets/images/dot.svg')
run(add, false)
assert.deepEqual(run(['assets', 'list', project]).assets, ['assets/images/dot.svg'])
assert.ok(run(['fonts', 'list']).fonts.length)
run(['validate', project, '--experimental-js'])
const preview = ['render', project, '-o', 'draft.png']
assert.equal(run(preview).width, 320)
run(preview, false)
const draft = PNG.sync.read(await readFile(join(cwd, 'draft.png')))
assert.deepEqual([...draft.data.subarray(0, 4)], [255, 0, 0, 255])
await writeFile(join(cwd, project, 'script.js'), 'document.body.style.background="blue"')
const final = run(['export', project, '-o', 'final.png', '--scale', '2', '--experimental-js'])
assert.deepEqual([final.width, final.height], [640, 480])
const png = PNG.sync.read(await readFile(final.output))
assert.deepEqual([...png.data.subarray(-4)], [0, 0, 255, 255])
await writeFile(join(cwd, 'single.html'), '<h1>Single</h1>')
run(['single.html', 'legacy.png', '--width', '80', '--height', '60'])
if (process.platform !== 'win32') {
  await symlink(join(cwd, 'dot.svg'), join(cwd, project, 'outside.svg'))
  await writeFile(join(cwd, project, 'index.html'), '<img src="outside.svg">')
  run(['validate', project], false)
  await symlink('single.html', join(cwd, 'overwrite.png'))
  run(['export', 'single.html', '-o', 'overwrite.png', '--force'], false)
  assert.equal(await readFile(join(cwd, 'single.html'), 'utf8'), '<h1>Single</h1>')
}
console.log('Installed CLI, Skill, projects, offline assets and PNG pixels passed')
