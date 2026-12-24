const { readFileSync, readdirSync, writeFileSync } = require('node:fs')
const path = require('node:path')

/** @param {string} command */
function kingbaseCli(command) {
  return command.replace(/\b((?:pnpm|yarn)(?:\s+exec)?|npx|npm\s+exec)\s+prisma(?=\s|$)/g, '$1 prisma-kb')
}

/**
 * @param {string} directory
 * @param {Record<string, string>} tarballs
 */
function preparePackageManifests(directory, tarballs) {
  let updated = 0
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory() && !['node_modules', '.git'].includes(entry.name)) {
      updated += preparePackageManifests(file, tarballs)
    } else if (entry.isFile() && (entry.name === 'package.json' || entry.name.endsWith('.package.json'))) {
      const manifest = /** @type {Record<string, Record<string, string>>} */ (JSON.parse(readFileSync(file, 'utf8')))
      let changed = false
      for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
        for (const [name, spec] of Object.entries(manifest[field] || {})) {
          const targetName = name === 'prisma' ? 'prisma-kb' : name
          if (
            Object.hasOwn(tarballs, targetName) &&
            typeof spec === 'string' &&
            /^(file:)?\/tmp\/[^/]+\.tgz$/.test(spec)
          ) {
            const target = `${spec.startsWith('file:') ? 'file:' : ''}/tmp/${tarballs[targetName]}`
            if (targetName !== name && Object.hasOwn(manifest[field], targetName)) {
              throw new Error(`Conflicting CLI dependencies in ${file}`)
            }
            if (target !== spec || targetName !== name) {
              delete manifest[field][name]
              manifest[field][targetName] = target
              changed = true
            }
          }
        }
      }
      for (const [name, command] of Object.entries(manifest.scripts || {})) {
        const result = kingbaseCli(command).replace(/(^|[;&|]\s*)prisma(?=\s|$)/g, '$1prisma-kb')
        if (result !== command) {
          manifest.scripts[name] = result
          changed = true
        }
      }
      if (changed) {
        writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n')
        updated++
      }
    } else if (entry.isFile() && /^_steps\.(?:ts|cts)$/.test(entry.name)) {
      const source = readFileSync(file, 'utf8')
      // Adapt only shell invocations in the disposable copy, preserving assertions and Prisma model paths.
      const result = source.replace(/\$`([^`]+)`/g, (match, command) =>
        typeof command === 'string' ? '$`' + kingbaseCli(command) + '`' : match,
      )
      if (result !== source) {
        writeFileSync(file, result)
        updated++
      }
    }
  }
  return updated
}

module.exports = { preparePackageManifests }

if (require.main === module) {
  const [directory, mapFile] = process.argv.slice(2)
  if (!directory || !mapFile) throw new Error('Expected a fixture directory and local package map')
  const tarballs = /** @type {Record<string, string>} */ (JSON.parse(readFileSync(mapFile, 'utf8')))
  preparePackageManifests(directory, tarballs)
}
