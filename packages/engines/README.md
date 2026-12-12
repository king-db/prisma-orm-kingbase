# `@prisma-kb/engines`

⚠️ **Warning**: This package is intended for Prisma's internal use.
Its release cycle does not follow SemVer, which means we might release breaking changes (change APIs, remove functionality) without any prior warning.

The postinstall hook downloads the selected Query Engine and Schema Engine for the current platform from the Kingbase mirror at `https://lifeng5210.github.io/prisma-engines-binaries`. Prisma 5 artifacts are stored under `all_commits/<engine-commit>/<platform>/`. The current publication covers Linux x64 with OpenSSL 3 and Windows x64.

The engines version to be downloaded is directly determined by the version of its `@prisma-kb/engines-version` dependency.

`PRISMA_ENGINES_MIRROR` or `PRISMA_BINARIES_MIRROR` can override the default mirror. Local Rust build directories are not used by default. After changing the pinned engine commit, rebuild the CLI and Client generator and regenerate application clients so their engine version and copied binaries agree.

You should probably not use this package directly, but instead use one of these:

- [`prisma` CLI](https://www.npmjs.com/package/prisma)
- [`@prisma-kb/client`](https://www.npmjs.com/package/@prisma-kb/client)
