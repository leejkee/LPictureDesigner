import { encode } from '@lpicturedesigner/html-to-png/project'
import { windows, windowsRequest } from './windows'

export interface FileInfo { name: string; directory: boolean; size: number }
export interface SystemFont {
  key: string; family: string; name: string; weight: number; italic: boolean; index: number; size: number
}
export interface Selected { key: string; name: string }
export interface Dialog {
  directory(): Promise<string | null>
  select(types: string[], multiple?: boolean): Promise<Selected[] | null>
  read(file: Selected): Promise<Uint8Array>
}
export interface Fonts {
  list(): Promise<SystemFont[]>
  read(key: string): Promise<Uint8Array>
  available(key: string): Promise<boolean>
}

type Reply = { value: unknown; error?: string }
declare global {
  interface Window { onWorkspace?: (id: number, reply: Reply) => void }
}
let sequence = 0
const pending = new Map<number, (reply: Reply) => void>()
window.onWorkspace = (id, reply) => {
  pending.get(id)?.(reply)
  pending.delete(id)
}
function request<T>(op: string, args: object = {}) {
  if (windows) return windowsRequest<T>(op, args)
  return new Promise<T>((resolve, reject) => {
    const id = ++sequence
    pending.set(id, ({ value, error }) => error ? reject(new Error(error)) : resolve(value as T))
    try {
      window.LPictureAndroid!.request(id, op, JSON.stringify(args))
    } catch (error) {
      pending.delete(id)
      reject(error)
    }
  })
}
function decode(data: string) {
  return Uint8Array.from(atob(data), char => char.charCodeAt(0))
}

export const native = windows || !!window.LPictureAndroid?.request
export const dialog: Dialog = {
  directory: () => request('directory'),
  select: (types, multiple = false) => request('select', { types, multiple }),
  read: file => request<string>('import', file).then(decode),
}
export const fonts: Fonts = {
  list: () => request('fonts'),
  read: key => request<string>('font', { key }).then(decode),
  available: async key => (await fonts.list()).some(font => font.key === key),
}

export function directory(root: string) {
  const read = (path: string) => request<string>('read', { root, path }).then(decode)
  const write = (path: string, data: Uint8Array) => request<boolean>('write', { root, path, data: encode(data) })
  return {
    root, read, write,
    text: async (path: string) => new TextDecoder().decode(await read(path)),
    writeText: (path: string, text: string) => write(path, new TextEncoder().encode(text)),
    list: (path = '') => request<FileInfo[]>('list', { root, path }),
    info: (path: string) => request<FileInfo>('info', { root, path }),
    exists: (path: string) => request<boolean>('exists', { root, path }),
    mkdir: (path: string) => request<boolean>('mkdir', { root, path }),
    createDirectory: (name: string) => request<string>('createDirectory', { root, path: name }),
    remove: (path: string) => request<boolean>('delete', { root, path }),
    rename: (path: string, name: string) => request<boolean>('rename', { root, path, name }),
    copy: (path: string, target: string) => request<boolean>('copy', { root, path, target }),
    move: (path: string, target: string) => request<boolean>('move', { root, path, target }),
  }
}
export type Directory = ReturnType<typeof directory>
