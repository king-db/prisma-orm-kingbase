const { execFileSync } = require('node:child_process')
const { copyFileSync, existsSync, mkdirSync } = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, '..')
execFileSync(process.execPath, [path.join(root, 'engines/dist/scripts/postinstall.js')], { stdio: 'inherit' })
const generated = path.join(root, '../.prisma/client')
mkdirSync(generated, { recursive: true })
for (const name of ['index', 'default', 'edge', 'wasm', 'index-browser']) {
  for (const extension of ['js', 'd.ts']) {
    const destination = path.join(generated, name + '.' + extension)
    if (!existsSync(destination)) copyFileSync(path.join(__dirname, 'default-index.' + extension), destination)
  }
}
if (!process.env.PRISMA_SKIP_POSTINSTALL_GENERATE) {
  try {
    execFileSync(process.execPath, [path.join(root, 'build/index.js'), 'generate', '--postinstall', 'prisma-kb'], {
      cwd: process.env.INIT_CWD || process.cwd(),
      stdio: ['ignore', 'ignore', 'pipe'],
    })
  } catch {
    // Projects without a schema finish setup with `prisma-kb init` and `generate`.
  }
}
