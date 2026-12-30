import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { defaults, parseProject, project, resolveDocument, type CanvasOptions } from './project.ts'

const limit = 8 * 1024 * 1024
const folders = ['assets/images', 'assets/fonts']

async function checkedFile(path: string) {
  const info = await stat(path)
  if (!info.isFile() || info.size > limit) throw new Error('文件无效或超过 8 MiB ' + path)
}

async function within(root: string, path: string) {
  if (path.startsWith('font://')) throw new Error('请将设备字体替换为项目字体')
  const file = await realpath(resolve(root, path))
  const rel = relative(root, file)
  if (isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep))
    throw new Error('资源超出项目目录 ' + path)
  return file
}

export async function openProject(input: string) {
  const root = await realpath(input)
  async function read(path: string) {
    const file = await within(root, path)
    await checkedFile(file)
    return readFile(file)
  }
  const doc = parseProject((await read('project.json')).toString())
  async function source(scripts: boolean) {
    const html = (await read(doc.entry)).toString()
    if (!html.trim()) throw new Error('项目入口为空')
    return resolveDocument(html, read, scripts)
  }
  async function assets() {
    const files: string[] = []
    for (const path of folders) {
      const dir = await within(root, path)
      if (dir !== join(root, path)) throw new Error('素材目录不能使用链接 ' + path)
      for (const file of await readdir(dir, { withFileTypes: true })) {
        if (file.isFile()) files.push(path + '/' + file.name)
      }
    }
    return files.sort()
  }
  async function importAsset(inputFile: string) {
    const name = basename(inputFile)
    const ext = extname(name).toLowerCase()
    const folder = ['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext) ? folders[0]
      : ['.ttf', '.otf', '.ttc'].includes(ext) ? folders[1] : null
    if (!folder || /[\\/:"'<>?#%&*|\x00-\x1f]/.test(name)) throw new Error('不支持的素材名称或类型 ' + name)
    const dir = await within(root, folder)
    if (dir !== join(root, folder)) throw new Error('素材目录不能使用链接')
    await checkedFile(inputFile)
    await copyFile(inputFile, join(dir, name), constants.COPYFILE_EXCL)
    return folder + '/' + name
  }
  return { root, doc, source, assets, importAsset }
}

export async function initProject(input: string, canvas: CanvasOptions = defaults) {
  const root = resolve(input)
  const name = basename(root)
  if (!name.trim() || name !== name.trim() || /[\\/:*?"<>|\x00-\x1f]|\.$/.test(name) ||
      /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(\.|$)/i.test(name))
    throw new Error('请使用有效的项目文件夹名称')
  const doc = project(name, canvas)
  const manifest = JSON.stringify(doc, null, 2)
  parseProject(manifest)
  await mkdir(root)
  for (const folder of folders) await mkdir(join(root, folder), { recursive: true })
  const files = {
    'style.css': 'body{margin:0;background:#faf4e6;color:#144439}main{display:grid;place-items:center;min-height:100vh}h1{font:700 12vw serif}\n',
    'script.js': '',
    'index.html': '<!doctype html>\n<meta charset="utf-8">\n<link rel="stylesheet" href="style.css">\n<main><h1>新作品</h1></main>\n<script src="script.js"></script>\n',
    'project.json': manifest,
  }
  for (const [path, value] of Object.entries(files)) await writeFile(join(root, path), value, { flag: 'wx' })
  return { root, ...doc }
}

// Never follow an existing output link, even on an explicit overwrite.
export async function writePng(path: string, bytes: Uint8Array, force: boolean) {
  if (force) {
    const info = await lstat(path).catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    if (info) {
      if (!info.isFile() || info.nlink !== 1) throw new Error('不能覆盖链接或目录')
      return writeFile(path, bytes)
    }
  }
  await writeFile(path, bytes, { flag: 'wx' })
}
