import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import semver from 'semver'

const root = fileURLToPath(new URL('../../', import.meta.url))
/** @param {string} file */
const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
/**
 * @typedef {object} WorkspacePackage
 * @property {string} name
 * @property {string} version
 * @property {string} license
 * @property {string} homepage
 * @property {string} bugs
 * @property {{ url: string }} repository
 * @property {Record<string,string>} engines
 * @property {Record<string,string>} scripts
 * @property {Record<string,string>} bin
 * @property {Record<string,string>} dependencies
 * @property {Record<string,string>} optionalDependencies
 * @property {string[]} files
 * @property {Record<string,unknown>} exports
 */
/** @type {WorkspacePackage} */
const cli = read(join(root, 'packages/cli/package.json'))
/** @type {WorkspacePackage} */
const client = read(join(root, 'packages/client/package.json'))
/** @type {WorkspacePackage} */
const engine = read(join(root, 'packages/engines/package.json'))
/** @type {{ prisma: { enginesVersion: string } }} */
const revision = read(join(root, 'packages/engines-version/package.json'))
/** @type {{ engineBundleVersion: string }} */
const config = read(join(root, 'scripts/kb/release-config.json'))
const version = process.env.RELEASE_VERSION || cli.version
const enginesVersion = process.env.PRISMA_KB_ENGINES_VERSION || revision.prisma.enginesVersion
const wasmVersion = process.env.ENGINE_BUNDLE_VERSION || config.engineBundleVersion
const tag = process.env.CUSTOM_DIST_TAG || 'legacy5'
const action = process.argv[2]
if (!semver.valid(version) || !/^5\.22\.0-kb\.[1-9]\d*$/.test(version))
  throw new Error('Set RELEASE_VERSION to a new 5.22.0-kb.N version')
if (!/^[a-f0-9]{40}$/.test(enginesVersion)) throw new Error('Invalid native engine revision')
if (!semver.valid(wasmVersion) || semver.major(wasmVersion) !== 5) throw new Error('Invalid V5 engine bundle version')
if (!/^[a-z][a-z0-9._-]*$/i.test(tag) || semver.validRange(tag) || tag === 'latest')
  throw new Error('Use legacy5 or another V5-specific npm tag')
if (process.argv.length > 3 || (action && !['--dry-run', '--publish'].includes(action)))
  throw new Error('Expected --dry-run, --publish or no arguments')
const output = join(root, 'dist')
const temporary = mkdtempSync(join(tmpdir(), 'prisma5-kb-pack-'))
const directory = join(temporary, 'package')
mkdirSync(directory)
for (const name of ['engines/dist/scripts', 'runtime', 'scripts', 'generator-build'])
  mkdirSync(join(directory, name), { recursive: true })
/** @param {string} cmd @param {string[]} args @param {import('node:child_process').ExecFileSyncOptions} options */
const run = (cmd, args, options = {}) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', ...options })

/** @param {string} folder */
function removeBuildMetadata(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const file = join(folder, entry.name)
    if (entry.isDirectory()) removeBuildMetadata(file)
    else if (entry.name.endsWith('.map') || entry.name.endsWith('.meta.json')) rmSync(file)
  }
}

try {
  // Build workspace prerequisites even on a fresh checkout. In particular,
  // the Client build helper imports the compiled internals package itself.
  const prerequisiteEnv = { ...process.env, DEV: '', WATCH: '', CI: '1' }
  for (const key of [
    'PRISMA_KB_RELEASE_VERSION',
    'PRISMA_KB_RELEASE_DIR',
    'PRISMA_KB_ENGINES_VERSION',
    'PRISMA_KB_SCHEMA_WASM',
  ])
    delete prerequisiteEnv[key]
  const prerequisiteArgs = [
    '--recursive',
    '--workspace-concurrency=2',
    '--filter=prisma-kb^...',
    '--filter=@prisma-kb/client^...',
    'run',
    'build',
  ]
  if (basename(process.env.npm_execpath || '').startsWith('pnpm')) {
    run(process.execPath, [process.env.npm_execpath, ...prerequisiteArgs], { env: prerequisiteEnv })
  } else {
    run('pnpm', prerequisiteArgs, { env: prerequisiteEnv })
  }
  let bundleDirectory = process.env.PRISMA_KB_ENGINE_BUNDLE
  if (!bundleDirectory) {
    const install = join(temporary, 'wasm')
    mkdirSync(install)
    writeFileSync(join(install, 'package.json'), '{"private":true}')
    run(
      'npm',
      [
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--package-lock=false',
        '@prisma-kb/engine-bundle@' + wasmVersion,
      ],
      { cwd: install },
    )
    bundleDirectory = join(install, 'node_modules/@prisma-kb/engine-bundle')
  }
  bundleDirectory = realpathSync(resolve(bundleDirectory))
  /** @type {{name: string, version: string, prisma: {enginesVersion: string, wasmBuildProfile: string}}} */
  const wasm = read(join(bundleDirectory, 'package.json'))
  if (
    wasm.name !== '@prisma-kb/engine-bundle' ||
    wasm.version !== wasmVersion ||
    !/^[a-f0-9]{40}$/.test(wasm.prisma?.enginesVersion || '')
  ) {
    throw new Error('Engine bundle name, version or source metadata does not match this release')
  }
  if (action === '--publish' && wasm.prisma.wasmBuildProfile !== 'release')
    throw new Error('Publish with a release-profile engine bundle')
  const wasmDirectory = join(bundleDirectory, 'prisma-schema-wasm')
  const schema = read(join(wasmDirectory, 'package.json'))
  if (schema.name !== '@prisma-kb/prisma-schema-wasm' || schema.version !== wasm.version)
    throw new Error('Schema Wasm module does not match the engine bundle')
  const buildEnv = {
    ...process.env,
    PRISMA_KB_RELEASE_VERSION: version,
    PRISMA_KB_ENGINES_VERSION: enginesVersion,
    PRISMA_KB_RELEASE_DIR: directory,
    PRISMA_KB_SCHEMA_WASM: wasmDirectory,
    DEV: '',
    WATCH: '',
    IGNORE_EXTERNALS: '',
    CI: '1',
  }
  for (const name of ['engines', 'client', 'cli']) {
    run(process.execPath, ['--import', 'tsx', 'helpers/build.ts'], { cwd: join(root, 'packages', name), env: buildEnv })
  }
  /** @param {string} source @param {string} target */
  const copy = (source, target) =>
    cpSync(join(root, 'packages', source), join(directory, target), {
      recursive: true,
      force: false,
      filter: (file) => !file.endsWith('.map') && !file.endsWith('.meta.json'),
    })
  /** @param {string} file @param {string} data */
  const write = (file, data) => writeFileSync(join(directory, file), data)
  /** @param {string} file @param {string} name @param {string} target */
  const relocate = (file, name, target) => {
    const contents = readFileSync(join(directory, file), 'utf8')
    const replaced = contents.replaceAll(`"${name}"`, `"${target}"`).replaceAll(`'${name}'`, `'${target}'`)
    if (contents === replaced) throw new Error('Missing expected reference in ' + file + ': ' + name)
    write(file, replaced)
  }
  for (const file of client.files) {
    if (file.startsWith('!') || file === 'README.md') continue
    copy('client/' + file, file)
  }
  const studioClient = read(join(directory, 'prisma-client/package.json'))
  studioClient.version = version
  write('prisma-client/package.json', JSON.stringify(studioClient, null, 2) + '\n')
  copy('cli/preinstall', 'preinstall')
  copy('cli/scripts/preinstall-entry.js', 'scripts/preinstall-entry.js')
  copy('engines/dist/index.js', 'engines/dist/index.js')
  copy('engines/dist/index.d.ts', 'engines/dist/index.d.ts')
  copy('engines/dist/scripts/postinstall.js', 'engines/dist/scripts/postinstall.js')
  copy('engines-version/index.d.ts', 'engines/version.d.ts')
  write('engines/version.js', "exports.enginesVersion = require('../package.json').prisma.enginesVersion\n")
  relocate('engines/dist/index.js', '@prisma-kb/engines-version', '../version.js')
  relocate('engines/dist/index.d.ts', '@prisma-kb/engines-version', '../version.js')
  relocate('engines/dist/scripts/postinstall.js', '@prisma-kb/engines-version', '../../version.js')
  relocate('scripts/default-index.d.ts', '@prisma-kb/client/runtime/library', 'prisma-kb/runtime/library')
  rmSync(join(directory, 'scripts/postinstall.js'))
  cpSync(join(root, 'scripts/kb/postinstall.cjs'), join(directory, 'scripts/postinstall.cjs'))
  for (const file of ['README.md', 'LICENSE']) cpSync(join(root, file), join(directory, file))
  write('index.js', "module.exports = require('.prisma/client/default')\n")
  write(
    'index.mjs',
    "export * from '../.prisma/client/default.js'\nimport client from '../.prisma/client/default.js'\nexport default client\n",
  )
  write('index.d.ts', "export * from '.prisma/client/default'\n")
  relocate('sql.mjs', '../../.prisma/client/sql/index.mjs', '../.prisma/client/sql/index.mjs')
  copy('client/default.js', 'client.js')
  copy('client/default.d.ts', 'client.d.ts')
  const dependencies = { ...engine.dependencies }
  delete dependencies['@prisma-kb/engines-version']
  for (const [name, spec] of Object.entries(dependencies)) {
    if (name.startsWith('@prisma/') && spec === 'workspace:*') dependencies[name] = '5.22.0'
    if (name.startsWith('@prisma-kb/') || !semver.valid(dependencies[name]))
      throw new Error('Unresolved distribution dependency: ' + name)
  }
  const exports = { ...client.exports }
  delete exports['./*']
  exports['.'] = {
    types: './index.d.ts',
    browser: './index-browser.js',
    import: './index.mjs',
    require: './index.js',
    default: './index.js',
  }
  exports['./client'] = {
    types: './client.d.ts',
    import: './index.mjs',
    require: './client.js',
    default: './client.js',
  }
  exports['./index'] = exports['.']
  exports['./engines'] = { types: './engines/dist/index.d.ts', default: './engines/dist/index.js' }
  exports['./build/index.js'] = './build/index.js'
  exports['./runtime/*'] = './runtime/*'
  write(
    'package.json',
    JSON.stringify(
      {
        name: 'prisma-kb',
        version,
        description: 'Prisma 5 CLI and Client for KingbaseES MySQL and Oracle modes',
        license: cli.license,
        repository: { type: 'git', url: cli.repository.url },
        homepage: cli.homepage,
        bugs: cli.bugs,
        engines: cli.engines,
        main: './index.js',
        module: './index.mjs',
        types: './index.d.ts',
        browser: './index-browser.js',
        exports,
        bin: cli.bin,
        prisma: {
          unifiedPackage: true,
          enginesVersion,
          engineBundleVersion: wasm.version,
          wasmEnginesVersion: wasm.prisma.enginesVersion,
          wasmBuildProfile: wasm.prisma.wasmBuildProfile,
          prismaCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
        },
        scripts: { preinstall: cli.scripts.preinstall, postinstall: 'node scripts/postinstall.cjs' },
        dependencies,
        optionalDependencies: cli.optionalDependencies,
        publishConfig: { access: 'public' },
      },
      null,
      2,
    ) + '\n',
  )
  mkdirSync(output, { recursive: true })
  removeBuildMetadata(directory)
  const filename = execFileSync('npm', ['pack', '--silent', '--ignore-scripts', '--pack-destination', output], {
    cwd: directory,
    encoding: 'utf8',
  }).trim()
  const artifact = join(output, basename(filename))
  if (!existsSync(artifact)) throw new Error('npm did not produce the expected package')
  console.log(artifact)
  if (action) {
    run(process.execPath, ['scripts/kb/verify.mjs', artifact])
    run('npm', [
      'publish',
      artifact,
      '--access',
      'public',
      '--tag',
      tag,
      ...(action === '--dry-run' ? ['--dry-run'] : []),
    ])
  }
} finally {
  rmSync(temporary, { recursive: true, force: true })
}
