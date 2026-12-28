import type { Plugin } from 'esbuild'
import fs from 'fs'
import path from 'path'

/** Apply distribution names and versions without rewriting workspace manifests. */
export function kbReleasePlugin(version: string): Plugin {
  const packages = path.resolve(__dirname, '../../../packages')
  const wasmDirectory = process.env.PRISMA_KB_SCHEMA_WASM
  return {
    name: 'kb-release',
    setup(build) {
      if (process.cwd() === path.join(packages, 'cli')) {
        // The engine wrapper must retain its own __dirname after installation.
        build.onResolve({ filter: /^@prisma-kb\/engines$/ }, () => ({
          path: '../engines/dist/index.js',
          external: true,
        }))
      }
      if (wasmDirectory) {
        build.onResolve({ filter: /^@prisma-kb\/prisma-schema-wasm$/ }, () => ({
          path: require.resolve(path.resolve(wasmDirectory)),
        }))
      }
      build.onLoad({ filter: /[/\\](cli|client|engines-version|internals)[/\\]package\.json$/ }, ({ path: file }) => {
        if (path.dirname(path.dirname(file)) !== packages) return
        const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
        const name: unknown = manifest.name
        if (typeof name === 'string' && ['prisma-kb', '@prisma-kb/client', '@prisma-kb/engines-version'].includes(name))
          manifest.version = version
        if (manifest.name === '@prisma-kb/client') manifest.name = 'prisma-kb'
        if (manifest.name === '@prisma-kb/engines-version' && process.env.PRISMA_KB_ENGINES_VERSION) {
          manifest.prisma.enginesVersion = process.env.PRISMA_KB_ENGINES_VERSION
        }
        if (manifest.name === '@prisma/internals' && wasmDirectory) {
          manifest.dependencies['@prisma-kb/prisma-schema-wasm'] = JSON.parse(
            fs.readFileSync(path.join(wasmDirectory, 'package.json'), 'utf8'),
          ).version
        }
        return { loader: 'json', contents: JSON.stringify(manifest) }
      })
    },
  }
}
