import fs from 'fs/promises'
import os from 'os'
import path from 'path'

import { findPrismaClientDir } from '../get-generators/generatorResolvers/prisma-client-js/auto-installation/findPrismaClientDir'

let directory: string
beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'prisma5-client-resolve-'))
})
afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true })
})

async function install(name: string, unified = false) {
  const destination = path.join(directory, 'node_modules', name)
  await fs.mkdir(destination, { recursive: true })
  await fs.writeFile(
    path.join(destination, 'package.json'),
    JSON.stringify({
      name,
      version: '5.22.0-kb.2',
      prisma: { unifiedPackage: unified },
    }),
  )
  return destination
}

test('the unified CLI package supplies its own client without installing a split client', async () => {
  const unified = await install('prisma-kb', true)
  expect(await findPrismaClientDir(directory)).toBe(await fs.realpath(unified))
})

test('a legacy CLI without a client is not mistaken for a unified installation', async () => {
  await install('prisma-kb')
  expect(await findPrismaClientDir(directory)).toBeUndefined()
})

test('existing split workspace packages still resolve the neighboring client', async () => {
  await install('prisma-kb')
  const client = await install('@prisma-kb/client')
  expect(await findPrismaClientDir(directory)).toBe(await fs.realpath(client))
})
