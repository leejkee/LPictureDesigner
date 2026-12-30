import { parse, serialize, type DefaultTreeAdapterMap } from 'parse5'
import values from 'postcss-value-parser'
import { validateSize } from './index.ts'

export const defaults = { width: 1080, height: 1440, scale: 1, transparent: false, fullPage: false }
export type CanvasOptions = typeof defaults

export function project(name: string, canvas = defaults) {
  return { version: 1, name, entry: 'index.html', canvas, updatedAt: new Date().toISOString() }
}

export function parseProject(text: string) {
  const doc = JSON.parse(text)
  if (doc?.version !== 1 || doc.entry !== 'index.html' || typeof doc.name !== 'string' || !doc.canvas)
    throw new Error('项目格式或版本不支持')
  const { width, height, scale, transparent, fullPage } = doc.canvas
  validateSize(width, height, scale)
  if (![1, 2, 4].includes(scale) || typeof transparent !== 'boolean' || typeof fullPage !== 'boolean')
    throw new Error('项目画布参数无效')
  return { ...project(doc.name, { width, height, scale, transparent, fullPage }),
    updatedAt: typeof doc.updatedAt === 'string' ? doc.updatedAt : undefined }
}

const mime: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml',
  webp: 'image/webp', ttf: 'font/ttf', otf: 'font/otf', ttc: 'font/collection',
}
export function encode(bytes: Uint8Array) {
  let text = ''
  for (let i = 0; i < bytes.length; i += 16384) text += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(text)
}

function local(ref: string, base: string) {
  const path = decodeURIComponent(ref.trim())
  if (!path || /[:\\?#\x00-\x1f]/.test(path) || path.startsWith('/')) throw new Error('仅支持项目内资源 ' + ref)
  const parts = base.split('/').slice(0, -1)
  for (const part of path.split('/')) {
    if (part === '..') {
      if (!parts.pop()) throw new Error('资源超出项目目录 ' + ref)
    } else if (part && part !== '.') parts.push(part)
  }
  return parts.join('/')
}

// Parse inertly. No document nodes or file handles enter the editor DOM.
export async function resolveDocument(html: string, read: (path: string) => Promise<Uint8Array>, scripts: boolean) {
  const tree = parse(html)
  const cache = new Map<string, string>()
  let budget = 8388608
  async function resource(ref: string, base = '', kind = 'asset') {
    if (kind === 'asset' && /^(data:|#)/i.test(ref)) return ref
    const system = /^font:\/\/system\/[\w.-]+$/.test(ref)
    const path = system ? ref : local(ref, base)
    const ext = path.split('.').pop()!.toLowerCase()
    const type = system ? 'font/ttf' : Object.prototype.hasOwnProperty.call(mime, ext) ? mime[ext] : ''
    if (kind === 'asset' ? !type : system || kind !== ext) throw new Error('不支持的资源 ' + ref)
    if (!cache.has(path)) {
      const bytes = await read(path)
      cache.set(path, type ? 'data:' + type + ';base64,' + encode(bytes) : new TextDecoder().decode(bytes))
    }
    const value = cache.get(path)!
    budget -= value.length
    if (budget < 0) throw new Error('内嵌资源总量超过 8 MiB')
    return value
  }
  async function css(source: string, base = '') {
    const ast = values(source)
    const urls: values.FunctionNode[] = []
    ast.walk(node => {
      if (node.type === 'word' && node.value.toLowerCase() === '@import') throw new Error('请使用 link 引入本地 CSS')
      if (node.type === 'function' && node.value.toLowerCase() === 'url') urls.push(node)
    })
    for (const url of urls) {
      const item = url.nodes[0]
      if (item) item.value = await resource(item.value, base)
    }
    return ast.toString()
  }
  async function visit(node: DefaultTreeAdapterMap['node']) {
    if ('tagName' in node) {
      const attr = (key: string) => node.attrs.find(a => a.name === key)
      const style = attr('style')
      if (style) style.value = await css(style.value)
      const tag = node.tagName
      const href = attr('href')
      const src = attr('src')
      if (tag === 'img' && src) src.value = await resource(src.value)
      if (tag === 'image' && href) href.value = await resource(href.value)
      if (tag === 'style') for (const child of node.childNodes) {
        if ('value' in child) child.value = await css(child.value)
      }
      const inline = (name: string, value: string) => {
        node.nodeName = node.tagName = name
        node.attrs = node.attrs.filter(a => ['media', 'type', 'id'].includes(a.name))
        node.childNodes = [{ nodeName: '#text', value, parentNode: node }]
      }
      if (tag === 'link' && href && attr('rel')?.value.toLowerCase() === 'stylesheet') {
        const source = await resource(href.value, '', 'css')
        inline('style', (await css(source, local(href.value, ''))).replace(/<\/style/gi, '<\\/style'))
      }
      if (tag === 'script' && src && scripts) {
        inline('script', (await resource(src.value, '', 'js')).replace(/<\/script/gi, '<\\/script'))
      }
    }
    if ('childNodes' in node) for (const child of node.childNodes) await visit(child)
  }
  await visit(tree)
  const result = serialize(tree)
  if (new TextEncoder().encode(result).length > 8388608) throw new Error('413')
  return result
}
