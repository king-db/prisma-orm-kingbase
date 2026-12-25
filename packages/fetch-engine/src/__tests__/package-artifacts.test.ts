import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, join } from 'path'

const { preparePackageManifests } = require('../../../client/tests/e2e/_utils/prepare-packages.cjs') as {
  preparePackageManifests: (directory: string, tarballs: Record<string, string>) => number
}

const sizeConfig = require.resolve('../../../../.size-limit.cjs')
let directory: string

function fixture(file: string, manifest: Record<string, unknown>) {
  const path = join(directory, file)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(manifest))
  return () => JSON.parse(readFileSync(path, 'utf8')) as Record<string, Record<string, string>>
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'prisma5-package-artifacts-'))
})

afterEach(() => {
  rmSync(directory, { recursive: true, force: true })
  jest.resetModules()
})

test('prepares nested fixture templates with the current CLI, client and internal package versions', () => {
  const read = fixture('nested/original.package.json', {
    dependencies: { '@prisma-kb/client': 'file:/tmp/prisma-kb-client-0.0.0.tgz' },
    devDependencies: { prisma: '/tmp/prisma-0.0.0.tgz' },
    optionalDependencies: { '@prisma-kb/engines': '/tmp/prisma-kb-engines-0.0.0.tgz' },
    scripts: { build: 'prisma generate' },
  })
  expect(
    preparePackageManifests(directory, {
      'prisma-kb': 'prisma-kb-5.22.0-kb.99.tgz',
      '@prisma-kb/client': 'prisma-kb-client-5.22.0-kb.99.tgz',
      '@prisma-kb/engines': 'prisma-kb-engines-5.22.0-kb.99.tgz',
    }),
  ).toBe(1)
  expect(read()).toEqual({
    dependencies: { '@prisma-kb/client': 'file:/tmp/prisma-kb-client-5.22.0-kb.99.tgz' },
    devDependencies: { 'prisma-kb': '/tmp/prisma-kb-5.22.0-kb.99.tgz' },
    optionalDependencies: { '@prisma-kb/engines': '/tmp/prisma-kb-engines-5.22.0-kb.99.tgz' },
    scripts: { build: 'prisma-kb generate' },
  })
})

test('preserves registry requirements, nonlocal dependencies and peer dependency test scenarios', () => {
  const original = {
    dependencies: { '@prisma-kb/client': '0.0.1', unknown: 'file:/tmp/unknown.tgz' },
    devDependencies: { 'prisma-kb': 'file:../custom.tgz' },
    peerDependencies: { prisma: '^5.0.0' },
  }
  const read = fixture('package.json', original)
  expect(preparePackageManifests(directory, { 'prisma-kb': 'prisma-kb-next.tgz' })).toBe(0)
  expect(read()).toEqual(original)
})

test('updates subsequent versions without rewriting source files or installed modules', () => {
  const source = fixture('source/package.json', { dependencies: { 'prisma-kb': '/tmp/old.tgz' } })
  const read = fixture('container/package.json', source())
  const installed = fixture('container/node_modules/package/package.json', source())
  const copy = join(directory, 'container')
  expect(preparePackageManifests(copy, { 'prisma-kb': 'first.tgz' })).toBe(1)
  expect(preparePackageManifests(copy, { 'prisma-kb': 'first.tgz' })).toBe(0)
  expect(preparePackageManifests(copy, { 'prisma-kb': 'next.tgz' })).toBe(1)
  expect(read().dependencies['prisma-kb']).toBe('/tmp/next.tgz')
  expect(source().dependencies['prisma-kb']).toBe('/tmp/old.tgz')
  expect(installed().dependencies['prisma-kb']).toBe('/tmp/old.tgz')
})

test('adapts shell CLI invocations without altering assertions, model paths or already adapted commands', () => {
  const file = join(directory, '_steps.ts')
  const source = [
    'await $`pnpm exec prisma generate --schema prisma/schema.prisma`',
    'await $`yarn prisma generate`',
    'await $`npx prisma -v`',
    'await $`pnpm prisma-kb generate`',
    'expect(message).toBe("pnpm prisma generate")',
    'await $`rm -f prisma/client/query-engine*`',
  ].join('\n')
  writeFileSync(file, source)
  expect(preparePackageManifests(directory, {})).toBe(1)
  expect(readFileSync(file, 'utf8')).toBe(
    source
      .replace('$`pnpm exec prisma ', () => '$`pnpm exec prisma-kb ')
      .replace('$`yarn prisma ', () => '$`yarn prisma-kb ')
      .replace('$`npx prisma ', () => '$`npx prisma-kb '),
  )
})

test('rejects conflicting CLI dependencies instead of silently discarding a fixture scenario', () => {
  fixture('package.json', { dependencies: { prisma: '/tmp/old.tgz', 'prisma-kb': '5.22.0' } })
  expect(() => preparePackageManifests(directory, { 'prisma-kb': 'new.tgz' })).toThrow('Conflicting CLI dependencies')
})

test('size checks follow each split package name and version while preserving other entries', () => {
  const config = require(sizeConfig) as { path: string }[]
  const client = require('../../../client/package.json') as { name: string; version: string }
  const cli = require('../../../cli/package.json') as { name: string; version: string }
  expect(config.filter(({ path }) => /packages\/(client|cli)\/.*\.tgz$/.test(path))).toEqual([
    { path: `packages/client/${client.name.slice(1).replace('/', '-')}-${client.version}.tgz`, gzip: false },
    { path: `packages/cli/${cli.name}-${cli.version}.tgz`, gzip: false },
  ])
  expect(config.some(({ path }) => path === 'packages/client/runtime/library.js')).toBe(true)
})

test('size checks select future versions without manually editing file paths', () => {
  jest.doMock('../../../client/package.json', () => ({ name: '@prisma-kb/client', version: '5.22.0-kb.100' }))
  jest.doMock('../../../cli/package.json', () => ({ name: 'prisma-kb', version: '5.22.0-kb.101' }))
  try {
    const config = require(sizeConfig) as { path: string }[]
    expect(config.map(({ path }) => path)).toEqual(
      expect.arrayContaining([
        'packages/client/prisma-kb-client-5.22.0-kb.100.tgz',
        'packages/cli/prisma-kb-5.22.0-kb.101.tgz',
      ]),
    )
  } finally {
    jest.dontMock('../../../client/package.json')
    jest.dontMock('../../../cli/package.json')
  }
})
