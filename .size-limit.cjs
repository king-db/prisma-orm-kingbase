const client = require('./packages/client/package.json')
const cli = require('./packages/cli/package.json')

/** @param {{ name: string, version: string }} pkg */
function tarball(pkg) {
  return `${pkg.name.replace(/^@/, '').replace('/', '-')}-${pkg.version}.tgz`
}

module.exports = [
  {
    path: 'packages/client/runtime/library.js',
    gzip: false,
  },
  {
    path: 'packages/client/runtime/library.d.ts',
    gzip: false,
  },
  {
    path: 'packages/client/runtime/binary.js',
    gzip: false,
  },
  {
    path: 'packages/client/runtime/binary.d.ts',
    gzip: false,
  },
  {
    path: 'packages/client/runtime/edge.js',
    gzip: false,
  },
  {
    path: 'packages/client/runtime/edge-esm.js',
    gzip: false,
  },
  {
    path: 'packages/client/runtime/wasm.js',
    gzip: false,
  },
  {
    path: 'packages/client/runtime/index-browser.js',
    gzip: false,
  },
  {
    path: 'packages/client/runtime/index-browser.d.ts',
    gzip: false,
  },
  {
    path: 'packages/cli/build/index.js',
    gzip: false,
  },
  {
    path: `packages/client/${tarball(client)}`,
    gzip: false,
  },
  {
    path: `packages/cli/${tarball(cli)}`,
    gzip: false,
  },
  {
    path: 'packages/bundle-size/da-workers-libsql/output.tgz',
    gzip: false,
  },
  {
    path: 'packages/bundle-size/da-workers-neon/output.tgz',
    gzip: false,
  },
  {
    path: 'packages/bundle-size/da-workers-pg/output.tgz',
    gzip: false,
  },
  {
    path: 'packages/bundle-size/da-workers-pg-worker/output.tgz',
    gzip: false,
  },
  {
    path: 'packages/bundle-size/da-workers-planetscale/output.tgz',
    gzip: false,
  },
  {
    path: 'packages/bundle-size/da-workers-d1/output.tgz',
    gzip: false,
  },
]
