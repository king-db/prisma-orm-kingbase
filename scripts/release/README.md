# Prisma 5 Kingbase 发行包准备

版本使用 `5.22.0-kb.1`。共准备 5 个 npm 包：`prisma-kb`、`@prisma-kb/client`、`@prisma-kb/engines`、`@prisma-kb/engines-version`、`@prisma-kb/prisma-schema-wasm`。

`@prisma/debug`、`@prisma/fetch-engine` 和 `@prisma/get-platform` 复用官方 `5.22.0`。Prisma 5 的原生引擎架构不需要 V7 的 `adapter-kb` 和 Query Compiler 包。

## 准备 tar 包

在 V5 主仓库根目录执行：

```bash
python3 scripts/release/prepare-v5.py \
  --version 5.22.0-kb.1 \
  --output /tmp/prisma5-release-5.22.0-kb.1
```

前提是本机已安装源码构建依赖，配套引擎仓库已有 `target/prisma-schema-wasm` 构建产物。源码中的 KES 发行包及相关引用统一使用 `prisma-kb` / `@prisma-kb/*`。脚本将源码复制到独立目录构建，在发行目录设置版本和具体依赖版本；不提交 Git，不执行 npm 发布。

输出包括 `tarballs/`、发行用 `packages/`、构建日志 `logs/`、构建目录 `build-source/` 及带 SHA-256 的 `release.json`。输出目录必须为新目录。先前构建被中断时可加 `--resume`；确认构建已完成、仅需重新打包时使用 `--resume --skip-build`。

原始测试日志、coverage、node_modules 和本地构建引擎不进入 tar 包。发行包安装时，根据 `packages/engines-version/package.json` 中的提交编号从 KES 镜像下载引擎。

## 发布前验证

1. 引擎提交必须已经推送，自动发布流程成功。Linux 和 Windows 下载地址及校验和必须均可用，且与发行包固定的引擎提交一致。
2. 在新项目安装本次 tar 包，检查配套版本，无 `workspace:`、`file:`、`link:` 运行依赖。
3. 清除本地引擎路径覆盖，验证自动下载、两种 KES 模式的 `validate`、`generate`、结构同步和增删改查。用本地引擎完成的检查只能作为打包预检，不能代替远程引擎下载检查。
4. 确认 `5.22.0-kb.1` 尚未占用。发布使用 `legacy5` 标签，保留 V7 的 `latest`。

安装脚本会捕获部分下载错误，不能只凭 `npm install` 的退出码判定引擎可用；必须执行后续命令和数据库操作。

## 发布顺序

按顺序发布 `engines-version`、`engines`、`prisma-schema-wasm`、`client`、`prisma-kb`。每个 tar 包均使用：

```bash
npm publish <tar包完整路径> --access public --tag legacy5
```

发布不可覆盖同名同版本。不要运行上游的 `publish-all`，也不要使用默认 `latest` 标签发布 V5。

## 使用者安装

```bash
npm install -D prisma-kb@5.22.0-kb.1
npm install @prisma-kb/client@5.22.0-kb.1
```

模型中的生成器名称仍为 `prisma-client-js`，连接器为 `kingbase-mysql` 或 `kingbase-oracle`。生成与使用示例：

```bash
npx prisma-kb validate
npx prisma-kb generate
```

```js
const { PrismaClient } = require('@prisma-kb/client')
const prisma = new PrismaClient()
```

引擎包及引擎版本包由 CLI 依赖安装；模型校验 Wasm 已包含在 CLI 构建中，使用者无需手动安装 Wasm 包。V5 不需要安装 `@prisma-kb/adapter-kb`。
