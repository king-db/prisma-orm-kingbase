import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const require = createRequire(import.meta.url)
const { GeneratorProcess } = require(join(root, 'packages/generator-helper/dist/index.js'))
const { getConfig, getDMMF } = require(join(root, 'packages/internals/dist/index.js'))
/** @type {{ getNodeAPIName: (target: string, kind: 'fs') => string }} */
const { getNodeAPIName } = require(join(root, 'packages/get-platform/dist/index.js'))
const artifact = resolve(process.argv[2] || join(root, 'dist', 'prisma-kb-' + process.env.RELEASE_VERSION + '.tgz'))
const directory = mkdtempSync(join(tmpdir(), 'prisma5-kb-verify-'))
const env = {
  ...process.env,
  CHECKPOINT_DISABLE: '1',
  PRISMA_HIDE_UPDATE_MESSAGE: '1',
  PRISMA_SKIP_POSTINSTALL_GENERATE: '1',
}
for (const name of [
  'NODE_PATH',
  'PRISMA_SCHEMA_ENGINE_BINARY',
  'PRISMA_QUERY_ENGINE_LIBRARY',
  'PRISMA_QUERY_ENGINE_BINARY',
  'DATABASE_URL',
  'NPM_TOKEN',
  'NODE_AUTH_TOKEN',
])
  delete env[name]
/** @param {...string} parts */
const file = (...parts) => join(directory, ...parts)
/** @param {string} cmd @param {string[]} args */
const run = (cmd, args) =>
  execFileSync(cmd, args, { cwd: directory, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
/** @param {...string} args */
const node = (...args) => run(process.execPath, args)
/** @param {...string} args */
const cli = (...args) => node(file('node_modules/prisma-kb/build/index.js'), ...args)
try {
  writeFileSync(file('package.json'), '{"private":true,"type":"module"}')
  run('npm', [
    'install',
    '--no-audit',
    '--no-fund',
    '--prefer-offline',
    '--include=prod',
    '--install-strategy=nested',
    '--ignore-scripts=false',
    artifact,
  ])
  /** @type {{dependencies: Record<string,string>}} */
  const project = JSON.parse(readFileSync(file('package.json'), 'utf8'))
  assert.deepEqual(Object.keys(project.dependencies), ['prisma-kb'])
  /** @type {{packages: Record<string,unknown>}} */
  const lock = JSON.parse(readFileSync(file('package-lock.json'), 'utf8'))
  assert.ok(!Object.keys(lock.packages).some((key) => key.includes('node_modules/@prisma-kb/')))
  /** @type {{name: string, version: string, prisma: {unifiedPackage: boolean, engineBundleVersion: string, wasmEnginesVersion: string, enginesVersion: string}, exports: Record<string,unknown>, bin: Record<string,string>}} */
  const pkg = JSON.parse(readFileSync(file('node_modules/prisma-kb/package.json'), 'utf8'))
  assert.equal(pkg.name, 'prisma-kb')
  assert.equal(pkg.prisma.unifiedPackage, true)
  /** @type {{engineBundleVersion: string}} */
  const config = JSON.parse(readFileSync(join(root, 'scripts/kb/release-config.json'), 'utf8'))
  assert.equal(pkg.prisma.engineBundleVersion, process.env.ENGINE_BUNDLE_VERSION || config.engineBundleVersion)
  assert.match(pkg.prisma.wasmEnginesVersion, /^[a-f0-9]{40}$/)
  if (process.env.RELEASE_VERSION) assert.equal(pkg.version, process.env.RELEASE_VERSION)
  /** @param {unknown} target */
  const checkTargets = (target) => {
    if (typeof target === 'string') {
      if (!target.includes('*')) assert.ok(existsSync(file('node_modules/prisma-kb', target)), target)
    } else {
      assert.ok(target && typeof target === 'object')
      for (const item of Object.values(target)) checkTargets(item)
    }
  }
  checkTargets(pkg.exports)
  checkTargets(pkg.bin)
  node(
    '-e',
    `const assert=require('node:assert/strict'); const kb=require('prisma-kb'); assert.equal(typeof kb.PrismaClient,'function'); const e=require('prisma-kb/engines'); assert.equal(e.enginesVersion,require('prisma-kb/package.json').prisma.enginesVersion)`,
  )
  /** @type {Record<string,string>} */
  const info = JSON.parse(cli('version', '--json'))
  assert.equal(info['prisma-kb'], pkg.version)
  assert.equal(info['default-engines-hash'], pkg.prisma.enginesVersion)
  assert.ok(info['schema-engine'].includes(pkg.prisma.enginesVersion))
  for (const mode of ['mysql', 'oracle']) {
    const folder = file(mode)
    const { mkdirSync } = await import('node:fs')
    mkdirSync(folder)
    const schema = join(folder, 'schema.prisma')
    const source = `datasource db {\n provider = "kingbase-${mode}"\n url = "kingbase-${mode}://localhost/test"\n}\ngenerator client {\n provider = "prisma-client-js"\n}\ngenerator custom {\n provider = "prisma-client-js"\n output = "./generated"\n}\nmodel Example {\n id Int @id\n name String?\n}\n`
    writeFileSync(schema, source)
    cli('validate', '--schema', schema)
    cli('generate', '--schema', schema)
    assert.match(readFileSync(file('node_modules/.prisma/client/index.js'), 'utf8'), /prisma-kb\/runtime\/library/)
    assert.equal(existsSync(file('node_modules/@prisma-kb/client')), false)
    node(
      '--input-type=module',
      '-e',
      `import assert from 'node:assert/strict'; import {PrismaClient,Prisma} from 'prisma-kb'; import {PrismaClient as Alias} from 'prisma-kb/client'; import {PrismaClient as Custom} from './${mode}/generated/index.js'; assert.equal(Prisma.prismaVersion.client,${JSON.stringify(
        pkg.version,
      )}); for(const Type of [PrismaClient,Alias,Custom]) {const p=new Type(); await p.$disconnect()}`,
    )
    node(
      '-e',
      `const assert=require('node:assert/strict');const {PrismaClient,Prisma}=require('prisma-kb');assert.equal(Prisma.prismaVersion.client,${JSON.stringify(
        pkg.version,
      )});new PrismaClient().$disconnect()`,
    )
    // Exercise the installed generator with TypedSQL metadata without a database.
    const sqlSource = source.replace(
      'provider = "prisma-client-js"',
      'provider = "prisma-client-js"\n previewFeatures = ["typedSql"]',
    )
    const config = await getConfig({ datamodel: sqlSource })
    const generator = new GeneratorProcess(file('node_modules/prisma-kb/generator-build/index.js'), { isNode: true })
    try {
      await generator.init()
      await generator.generate({
        datamodel: sqlSource,
        schemaPath: schema,
        datasources: config.datasources,
        dmmf: await getDMMF({ datamodel: sqlSource }),
        generator: {
          ...config.generators[0],
          output: { value: file('node_modules/prisma-kb'), fromEnvVar: null },
          isCustomOutput: false,
        },
        otherGenerators: [],
        binaryPaths: {
          libqueryEngine: {
            [info['computed-binarytarget']]: file(
              'node_modules/prisma-kb/engines',
              getNodeAPIName(info['computed-binarytarget'], 'fs'),
            ),
          },
        },
        version: pkg.prisma.enginesVersion,
        typedSql: [
          {
            name: 'packageEntryCheck',
            source: 'SELECT 1 AS value',
            parameters: [],
            resultColumns: [{ name: 'value', typ: 'int', nullable: false }],
          },
        ],
      })
    } finally {
      generator.stop()
    }
    node(
      '--input-type=module',
      '-e',
      "import assert from 'node:assert/strict'; import {packageEntryCheck} from 'prisma-kb/sql'; assert.equal(packageEntryCheck().sql, 'SELECT 1 AS value')",
    )
    node(
      '-e',
      "const assert=require('node:assert/strict'); const {packageEntryCheck}=require('prisma-kb/sql'); assert.equal(packageEntryCheck().sql, 'SELECT 1 AS value')",
    )
    console.log(`kingbase-${mode}: default and custom generation, CJS/ESM and TypedSQL imports OK`)
  }
  for (const extension of ['cts', 'mts']) {
    writeFileSync(
      file('check.' + extension),
      `import { PrismaClient, Prisma } from 'prisma-kb'\nimport { PrismaClient as Alias } from 'prisma-kb/client'\nimport { packageEntryCheck } from 'prisma-kb/sql'\nconst client = new PrismaClient()\nconst query: Prisma.ExampleFindManyArgs = {where: {id: 1}}\nclient.example.findMany(query)\nclient.$queryRawTyped(packageEntryCheck())\nnew Alias()\n`,
    )
  }
  execFileSync(
    process.execPath,
    [
      require.resolve('typescript/bin/tsc'),
      '--strict',
      '--noEmit',
      '--target',
      'es2022',
      '--module',
      'nodenext',
      '--typeRoots',
      join(root, 'node_modules/@types'),
      '--types',
      'node',
      'check.cts',
      'check.mts',
    ],
    { cwd: directory, env, stdio: 'inherit' },
  )
  // Installing into an existing project should also generate the client automatically.
  writeFileSync(
    file('package.json'),
    JSON.stringify({ ...project, private: true, type: 'module', prisma: { schema: 'oracle/schema.prisma' } }),
  )
  rmSync(file('node_modules/.prisma/client'), { recursive: true, force: true })
  delete env.PRISMA_SKIP_POSTINSTALL_GENERATE
  run('npm', ['rebuild', 'prisma-kb', '--ignore-scripts=false'])
  assert.match(readFileSync(file('node_modules/.prisma/client/schema.prisma'), 'utf8'), /kingbase-oracle/)
  node('--input-type=module', '-e', "import {PrismaClient} from 'prisma-kb'; await new PrismaClient().$disconnect()")
  console.log(
    `Verified prisma-kb@${pkg.version}: isolated installation, engines, generation, TypedSQL, TypeScript and automatic postinstall generation`,
  )
} finally {
  rmSync(directory, { recursive: true, force: true })
}
