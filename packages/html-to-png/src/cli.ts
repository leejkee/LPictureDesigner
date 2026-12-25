import { writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { chromiumRenderer } from './chromium.ts'

const usage = 'pnpm png input.html output.png [--width 1280] [--height 720] [--scale 1] [--transparent] [--full-page | --experimental-js] [--force]'

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      width: { type: 'string' }, height: { type: 'string' }, scale: { type: 'string' },
      transparent: { type: 'boolean' }, 'full-page': { type: 'boolean' },
      'experimental-js': { type: 'boolean' },
      force: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help) return console.log(usage)
  const [input, output] = positionals
  if (positionals.length !== 2 || !/\.png$/i.test(output)) throw new Error(usage)
  const png = await chromiumRenderer.renderToPng(input, {
    width: values.width === undefined ? undefined : Number(values.width),
    height: values.height === undefined ? undefined : Number(values.height),
    scale: values.scale === undefined ? undefined : Number(values.scale),
    transparent: values.transparent,
    scripts: values['experimental-js'],
    fullPage: values['full-page'],
  })
  await writeFile(output, png, { flag: values.force ? 'w' : 'wx' })
  console.log('已导出 ' + output)
}

main().catch(error => {
  console.error(error.code === 'EEXIST' ? '输出文件已存在，使用 --force 覆盖' : error.message)
  process.exitCode = 1
})
