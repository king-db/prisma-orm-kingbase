export const PRISMA_KB_ENGINES_MIRROR = 'https://lifeng5210.github.io/prisma-engines-binaries'

/** Use the Kingbase mirror unless the caller has configured a mirror. */
export function configureEnginesMirror(): void {
  if (process.env.PRISMA_BINARIES_MIRROR === undefined && process.env.PRISMA_ENGINES_MIRROR === undefined) {
    process.env.PRISMA_ENGINES_MIRROR = PRISMA_KB_ENGINES_MIRROR
  }
}
