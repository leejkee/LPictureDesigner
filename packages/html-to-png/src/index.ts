// Dimensions are CSS pixels. Scale changes pixel density, never the layout.
export interface PngOptions {
  width?: number
  height?: number
  scale?: number
  transparent?: boolean
  fullPage?: boolean
  scripts?: boolean
}

export interface ImageRenderer<Source = string, Options = PngOptions> {
  renderToPng(source: Source, options?: Options): Promise<Uint8Array>
}

export function validateSize(width: number, height: number, scale: number) {
  if (![width, height, scale].every(n => Number.isSafeInteger(n) && n > 0)) {
    throw new Error('宽度、高度和倍率必须是正整数')
  }
  if (Math.max(width, height) * scale > 16384 || width * height * scale ** 2 > 64000000) {
    throw new Error('PNG 单边不得超过 16384 像素，总像素不得超过 6400 万')
  }
}
