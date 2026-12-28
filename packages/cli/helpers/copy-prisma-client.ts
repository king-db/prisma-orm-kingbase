import { existsSync } from 'fs'
import { copySync } from 'fs-extra'
import packlist from 'npm-packlist'
import path from 'path'

export async function copyPrismaClient() {
  // that's where we want to copy the local client for @prisma/studio
  const releaseDirectory = process.env.PRISMA_KB_RELEASE_DIR
  const clientCopyPath = releaseDirectory
    ? path.join(releaseDirectory, 'prisma-client')
    : path.join(__dirname, '..', 'prisma-client')

  // we resolve where the client is located via our own dependencies
  const clientPath = path.dirname(require.resolve('@prisma-kb/client/package.json'))

  const clientFiles: string[] = await packlist({ path: clientPath })

  // we copy each file that we found in pkg to a new destination
  for (const file of clientFiles) {
    if (file.includes('wasm') === false) {
      const stagedFile = releaseDirectory && path.join(releaseDirectory, file)
      const from = stagedFile && existsSync(stagedFile) ? stagedFile : path.join(clientPath, file)
      const to = path.join(clientCopyPath, file)
      copySync(from, to, { overwrite: true, recursive: true })
    }
  }
}
