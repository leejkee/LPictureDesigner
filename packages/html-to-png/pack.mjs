import { cp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { findPackageJSON } from 'node:module'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(import.meta.dirname, '../..')
const stage = resolve(root, 'dist/cli')
const manifest = async path => JSON.parse(await readFile(path, 'utf8'))
const packages = new Map()

// Materialize the lockfile-resolved dependency tree without pnpm symlinks.
async function bundle(parent) {
  const deps = {}
  for (const name of Object.keys((await manifest(parent)).dependencies ?? {})) {
    const file = await realpath(findPackageJSON(name, pathToFileURL(parent)))
    deps[name] = (await manifest(file)).version
    if (packages.has(name)) {
      if (packages.get(name) !== file) throw new Error('Multiple versions of ' + name)
      continue
    }
    packages.set(name, file)
    await cp(dirname(file), resolve(stage, 'node_modules', name), {
      recursive: true, filter: path => !path.endsWith('node_modules'),
    })
    await bundle(file)
  }
  return deps
}
await mkdir(stage, { recursive: true })
const dependencies = await bundle(resolve(import.meta.dirname, 'package.json'))
await writeFile(resolve(stage, 'package.json'), JSON.stringify({
  name: 'lpicturedesigner-cli', version: '0.1.0-test.1', type: 'module', private: true,
  engines: { node: '>=24' }, bin: { lpd: 'bin/cli.js' },
  dependencies, bundleDependencies: Object.keys(dependencies),
}, null, 2))
await cp(resolve(import.meta.dirname, 'sandbox'), resolve(stage, 'sandbox'), { recursive: true })
await cp(resolve(root, 'skills/lpicturedesigner'), resolve(stage, 'skills/lpicturedesigner'), { recursive: true })
await cp(resolve(root, 'docs/agent.md'), resolve(stage, 'README.md'))
