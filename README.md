![Prisma](https://i.imgur.com/h6UIYTu.png)

<div align="center">
  <h1>Prisma 5 KingbaseES</h1>
  <a href="https://www.npmjs.com/package/prisma-kb"><img src="https://img.shields.io/npm/v/prisma-kb/legacy5.svg?style=flat" /></a>
  <a href="./CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache%202-blue" /></a>
  <a href="https://pris.ly/discord"><img alt="Discord" src="https://img.shields.io/discord/937751382725886062?label=Discord"></a>
  <br />
  <br />
  <a href="#快速上手kes-mysql-兼容模式">快速上手</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://www.prisma.io/">Website</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://www.prisma.io/docs/">Docs</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://github.com/prisma/prisma-examples/">Examples</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://www.prisma.io/blog">Blog</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://pris.ly/discord">Discord</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://twitter.com/prisma">Twitter</a>
  <br />
  <hr />
</div>

## KingbaseES（KB）适配

本仓库基于 Prisma ORM 5.22.0，接入金仓 KingbaseES MySQL、Oracle 两种兼容模式。对外发布一个 `prisma-kb` 包，包含 CLI、Client 和引擎下载逻辑；下方保留的上游文档使用官方包名。

| 数据库模式      | Prisma provider   | 已验证环境      |
| --------------- | ----------------- | --------------- |
| MySQL 兼容模式  | `kingbase-mysql`  | R3 V009R003C018 |
| Oracle 兼容模式 | `kingbase-oracle` | R2 V009R002C016 |

V5 通过原生 Rust Query Engine 执行查询，默认加载 Node-API 查询引擎库；迁移和表结构反查使用原生 Schema Engine。连接 URL 写在 `schema.prisma` 的 datasource 中，生成器使用 `prisma-client-js`，应用通过 `new PrismaClient()` 连接，无需 V7 的 JavaScript 驱动适配器。

### 快速上手（KES MySQL 兼容模式）

准备好 Node.js、可访问的 KES 实例、一个空演示数据库及连接账号。发行包声明 Node.js 最低版本为 16.13；示例和源码维护建议使用 Node.js 20 或 22。

#### 1. 创建项目并安装依赖

```sh
mkdir hello-prisma5-kes
cd hello-prisma5-kes
npm init -y
npm install prisma-kb@legacy5
npm install --save-dev typescript tsx @types/node
```

本节适用于合包后的 V5 版本（从 `5.22.0-kb.10` 开始，需维护者先发布）。`legacy5` 为 V5 发行标签，`latest` 用于 V7；安装 V5 时须指定 `legacy5` 或具体 V5 版本。CLI 与 Client 均包含在同一个包中，安装和生成客户端需要访问 npm 及当前平台的引擎下载镜像。

#### 2. 初始化并配置连接

```sh
npx prisma-kb init --datasource-provider kingbase-mysql
```

`--datasource-provider` 本次适配新增 `kingbase-mysql`、`kingbase-oracle` 两个取值。初始化生成 `prisma/schema.prisma` 和 `.env`。编辑 `.env`：

```dotenv
DATABASE_URL="kingbase-mysql://USER:PASSWORD@HOST:PORT/kes_demo?schema=public"
```

将占位内容替换为实际账号、密码、地址、端口和数据库名。验证环境的 MySQL、Oracle 实例端口分别为 `54326`、`54327`；初始化给出的端口是示例值，需要按实际环境调整。账号、密码中的 `@`、`#`、`%` 等特殊字符需做 URL 编码，`.env` 不提交到 Git。

#### 3. 定义模型

将 `prisma/schema.prisma` 替换为以下内容：

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "kingbase-mysql"
  url      = env("DATABASE_URL")
}

model User {
  id    Int     @id @default(autoincrement())
  email String  @unique
  name  String?
  posts Post[]
}

model Post {
  id        Int     @id @default(autoincrement())
  title     String
  content   String? @db.Text
  published Boolean @default(false)
  author    User    @relation(fields: [authorId], references: [id])
  authorId  Int
}
```

#### 4. 迁移并生成客户端

```sh
npx prisma-kb migrate dev --name init
npx prisma-kb generate
```

`migrate dev` 用于开发环境，会创建迁移文件并使用影子库检查迁移。账号需有相应的建库、建表权限；没有建库权限时，可由管理员准备独立影子库，并在 datasource 中配置 `shadowDatabaseUrl = env("SHADOW_DATABASE_URL")`。

重新演示时应使用空数据库，或保留与数据库中 `_prisma_migrations` 一致的本地迁移文件。只删除业务表不会清除迁移历史。

#### 5. 新增并查询用户与文章

在项目根目录创建 `script.ts`：

```ts
import { PrismaClient } from 'prisma-kb'

const prisma = new PrismaClient()

async function main() {
  // 创建用户，同时创建一篇与该用户关联的文章。
  const user = await prisma.user.create({
    data: {
      name: 'Alice',
      email: 'alice@prisma.io',
      posts: {
        create: {
          title: 'Hello World',
          content: 'This is my first post!',
          published: true,
        },
      },
    },
    // 将关联文章一并返回，展示新增结果。
    include: { posts: true },
  })
  console.log('Created user:', user)

  // 查询用户及其关联文章。
  const users = await prisma.user.findMany({ include: { posts: true } })
  console.log('All users:', JSON.stringify(users, null, 2))
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
```

执行 `npx tsx script.ts`，终端会输出 `Created user` 和 `All users`，其中包含 Alice、文章标题及 `authorId`。示例邮箱有唯一约束，再次执行前需更换邮箱或清理本次演示数据。

### Oracle 兼容模式

建议使用独立项目和空演示数据库，执行：

```sh
npx prisma-kb init --datasource-provider kingbase-oracle
```

连接改为 `kingbase-oracle://USER:PASSWORD@HOST:PORT/kes_demo?schema=public`。模型 provider 改为 `kingbase-oracle`，并将 `content String? @db.Text` 改为 `content String?`；Oracle 模式不支持 `@db.Text`。其他迁移、生成及 Client 使用步骤相同。

Prisma Studio 和 KES JavaScript driver adapter 不属于本次 V5 原生引擎适配的验证范围。

### 源码构建

```sh
git clone --branch 5.22.0_kingbase https://github.com/king-db/prisma-orm-kingbase.git
cd prisma-orm-kingbase
pnpm install
pnpm build
```

源码使用 pnpm 8（`>=8.6.7 <9`），建议 Node.js 20 或 22。Schema Wasm 使用明确的 npm 构建依赖，不依赖维护者本机的引擎 `target` 目录。工作区中的 `0.0.0` 是开发版本，应用应安装正式发布的 V5 版本。

### KES 功能回归

完成源码安装和构建后，在根目录 `.db.env` 中填写专用测试连接。保留 `schema=PRISMA_DB_NAME`，测试框架会替换各组用例的 schema；测试账号需有创建和清理测试对象的权限。

```dotenv
TEST_FUNCTIONAL_KINGBASE_MYSQL_URI="kingbase-mysql://USER:PASSWORD@HOST:PORT/TEST_DATABASE?schema=PRISMA_DB_NAME"
TEST_FUNCTIONAL_KINGBASE_ORACLE_URI="kingbase-oracle://USER:PASSWORD@HOST:PORT/TEST_DATABASE?schema=PRISMA_DB_NAME"
```

在仓库根目录分别执行：

```sh
# KES MySQL 兼容模式
pnpm --filter @prisma-kb/client test:functional:code --provider kingbase-mysql

# KES Oracle 兼容模式
pnpm --filter @prisma-kb/client test:functional:code --provider kingbase-oracle
```

V5 用 `--provider` 选择原生引擎测试矩阵，没有 V7 的 `js_kb_mysql`、`js_kb_oracle` 参数。这些命令运行已接入对应 provider 的常规功能测试，不含 TypeScript 类型检查；独立的 `relationMode` 关联矩阵需另外执行。终端显示实际通过、失败和跳过数量。

### 打包和发布维护

本仓库只发布 `prisma-kb` 一个 npm 包。内部工作区保留开发和回归测试所需结构，打包时合入 Client、CLI、生成器、运行时及引擎下载模块，用户无需安装其他 `@prisma-kb/*` 包。

配套源码构建和引擎打包说明见 [V5 金仓引擎仓库](https://github.com/king-db/prisma-engines-kingbase/tree/5.22.0_kingbase)。更新顺序为：

1. 提交引擎源码，从该提交构建所需平台的 Schema Engine、Query Engine 和 Node-API 查询引擎库，上传引擎镜像并验证下载与校验文件。
2. 若 Schema Wasm 有变化，在引擎仓库发布新的 5.x `@prisma-kb/engine-bundle`（`legacy5` 标签），更新本仓库 `scripts/kb/release-config.json` 的 `engineBundleVersion`。发布构建会独立安装该版本，作为 CLI 模型校验和生成使用的 Wasm；无变化时可复用已发布版本。
3. 更新 `packages/engines-version/package.json` 中的 `prisma.enginesVersion`，与已上传原生引擎的提交保持一致，再构建和回归验证框架。
4. 提交待发布源码，设置未发布过的 V5 发行版本，执行统一发布命令：

   ```sh
   RELEASE_VERSION=5.22.0-kb.10 CUSTOM_DIST_TAG=legacy5 pnpm run publish-all
   ```

命令先按 lockfile 安装依赖，再构建、打包，在隔离项目安装并检查 CLI、默认及自定义客户端生成、CJS/ESM 与 TypedSQL 导入、TypeScript 及安装后自动生成，全部通过后发布同一个压缩包。发布需要 npm 发布权限，以及对应原生引擎镜像的下载访问权限。

需要单独执行某个步骤时：

```sh
RELEASE_VERSION=5.22.0-kb.10 pnpm run pack:kb
RELEASE_VERSION=5.22.0-kb.10 pnpm run test:kb-package
RELEASE_VERSION=5.22.0-kb.10 CUSTOM_DIST_TAG=legacy5 pnpm run publish-all-dryrun
```

产物为 `dist/prisma-kb-<版本>.tgz`。发布前按本次修改运行相关实库回归；隔离安装校验不替代数据库功能测试。开发联调可设置 `PRISMA_KB_ENGINE_BUNDLE` 指向已解压的本地引擎 npm 包目录；正式发布要求引擎包内的 Wasm 为 release 构建。工作区的 `0.0.0` 不作为发行版本，统一发布命令也不会上传原生引擎。

---

## 上游 Prisma 参考文档

下方保留上游介绍和示例，其中使用官方包名和命令。KES 项目请按上方流程操作。

<details>
<summary>展开原版 Prisma 文档</summary>

## What is Prisma?

Prisma ORM is a **next-generation ORM** that consists of these tools:

- [**Prisma Client**](https://www.prisma.io/docs/concepts/components/prisma-client): Auto-generated and type-safe query builder for Node.js & TypeScript
- [**Prisma Migrate**](https://www.prisma.io/docs/concepts/components/prisma-migrate): Declarative data modeling & migration system
- [**Prisma Studio**](https://github.com/prisma/studio): GUI to view and edit data in your database

Prisma Client can be used in _any_ Node.js or TypeScript backend application (including serverless applications and microservices). This can be a [REST API](https://www.prisma.io/docs/concepts/overview/prisma-in-your-stack/rest), a [GraphQL API](https://www.prisma.io/docs/concepts/overview/prisma-in-your-stack/graphql), a gRPC API, or anything else that needs a database.

If you need a database to use with Prisma ORM, check out [Prisma Postgres](https://www.prisma.io/docs/getting-started/quickstart-prismaPostgres?utm_source=github&utm_medium=org-readme).

**Prisma ORM can further be extended with these Prisma products:**

- [Prisma Accelerate](https://prisma.io/docs/data-platform/accelerate?utm_source=github&utm_medium=prisma-readme): Global database cache with scalable connection pooling
- [Prisma Pulse](https://www.prisma.io/docs/data-platform/pulse?utm_source=github&utm_medium=prisma-readme): Real-time database events with type-safe subscriptions
- [Prisma Optimize](https://www.prisma.io/docs/optimize?utm_source=github&utm_medium=prisma-readme): AI-powered query optimization and performance insights
- [Prisma Studio](https://www.prisma.io/docs/orm/tools/prisma-studio?utm_source=github&utm_medium=org-readme): A visual editor for the data in your database

## Getting started

### Quickstart (5min)

The fastest way to get started with Prisma is by following the quickstart guides. You can choose either of two databases:

- [Prisma Postgres](https://www.prisma.io/docs/getting-started/quickstart-prismaPostgres)
- [SQLite](https://www.prisma.io/docs/getting-started/quickstart-sqlite)

### Bring your own database

If you already have your own database, you can follows these guides:

- [Add Prisma to an existing project](https://www.prisma.io/docs/getting-started/setup-prisma/add-to-existing-project/relational-databases-typescript-postgresql)
- [Set up a new project with Prisma from scratch](https://www.prisma.io/docs/getting-started/setup-prisma/start-from-scratch/relational-databases-typescript-postgresql)

## How Prisma ORM works

This section provides a high-level overview of how Prisma ORM works and its most important technical components. For a more thorough introduction, visit the [Prisma documentation](https://www.prisma.io/docs/).

### The Prisma schema

Every project that uses a tool from the Prisma toolkit starts with a [Prisma schema file](https://www.prisma.io/docs/concepts/components/prisma-schema). The Prisma schema allows developers to define their _application models_ in an intuitive data modeling language. It also contains the connection to a database and defines a _generator_:

```prisma
// Data source
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// Generator
generator client {
  provider = "prisma-client-js"
}

// Data model
model Post {
  id        Int     @id @default(autoincrement())
  title     String
  content   String?
  published Boolean @default(false)
  author    User?   @relation(fields:  [authorId], references: [id])
  authorId  Int?
}

model User {
  id    Int     @id @default(autoincrement())
  email String  @unique
  name  String?
  posts Post[]
}
```

In this schema, you configure three things:

- **Data source**: Specifies your database connection (via an environment variable)
- **Generator**: Indicates that you want to generate Prisma Client
- **Data model**: Defines your application models

---

### The Prisma data model

On this page, the focus is on the data model. You can learn more about [Data sources](https://www.prisma.io/docs/reference/tools-and-interfaces/prisma-schema/data-sources) and [Generators](https://www.prisma.io/docs/reference/tools-and-interfaces/prisma-schema/generators) on the respective docs pages.

#### Functions of Prisma models

The data model is a collection of [models](https://www.prisma.io/docs/concepts/components/prisma-schema/data-model#defining-models). A model has two major functions:

- Represent a table in the underlying database
- Provide the foundation for the queries in the Prisma Client API

#### Getting a data model

There are two major workflows for "getting" a data model into your Prisma schema:

- Generate the data model from [introspecting](https://www.prisma.io/docs/concepts/components/introspection) a database
- Manually writing the data model and mapping it to the database with [Prisma Migrate](https://www.prisma.io/docs/concepts/components/prisma-migrate)

Once the data model is defined, you can [generate Prisma Client](https://www.prisma.io/docs/concepts/components/prisma-client/generating-prisma-client) which will expose CRUD and more queries for the defined models. If you're using TypeScript, you'll get full type-safety for all queries (even when only retrieving the subsets of a model's fields).

---

### Accessing your database with Prisma Client

#### Generating Prisma Client

The first step when using Prisma Client is installing its npm package:

```
npm install @prisma/client
```

Note that the installation of this package invokes the `prisma generate` command which reads your Prisma schema and _generates_ the Prisma Client code. The code will be located in `node_modules/.prisma/client`, which is exported by `node_modules/@prisma/client/index.d.ts`.

After you change your data model, you'll need to manually re-generate Prisma Client to ensure the code inside `node_modules/.prisma/client` gets updated:

```
npx prisma generate
```

Refer to the documentation for more information about ["generating the Prisma client"](https://www.prisma.io/docs/concepts/components/prisma-client/generating-prisma-client).

#### Using Prisma Client to send queries to your database

Once the Prisma Client is generated, you can import it in your code and send queries to your database. This is what the setup code looks like.

##### Import and instantiate Prisma Client

You can import and instantiate Prisma Client as follows:

```ts
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
```

or

```js
const { PrismaClient } = require('@prisma/client')

const prisma = new PrismaClient()
```

Now you can start sending queries via the generated Prisma Client API, here are a few sample queries. Note that all Prisma Client queries return _plain old JavaScript objects_.

Learn more about the available operations in the [Prisma Client docs](https://www.prisma.io/docs/concepts/components/prisma-client) or watch this [demo video](https://www.youtube.com/watch?v=LggrE5kJ75I&list=PLn2e1F9Rfr6k9PnR_figWOcSHgc_erDr5&index=4) (2 min).

##### Retrieve all `User` records from the database

```ts
// Run inside `async` function
const allUsers = await prisma.user.findMany()
```

##### Include the `posts` relation on each returned `User` object

```ts
// Run inside `async` function
const allUsers = await prisma.user.findMany({
  include: { posts: true },
})
```

##### Filter all `Post` records that contain `"prisma"`

```ts
// Run inside `async` function
const filteredPosts = await prisma.post.findMany({
  where: {
    OR: [{ title: { contains: 'prisma' } }, { content: { contains: 'prisma' } }],
  },
})
```

##### Create a new `User` and a new `Post` record in the same query

```ts
// Run inside `async` function
const user = await prisma.user.create({
  data: {
    name: 'Alice',
    email: 'alice@prisma.io',
    posts: {
      create: { title: 'Join us for Prisma Day 2021' },
    },
  },
})
```

##### Update an existing `Post` record

```ts
// Run inside `async` function
const post = await prisma.post.update({
  where: { id: 42 },
  data: { published: true },
})
```

#### Usage with TypeScript

Note that when using TypeScript, the result of this query will be _statically typed_ so that you can't accidentally access a property that doesn't exist (and any typos are caught at compile-time). Learn more about leveraging Prisma Client's generated types on the [Advanced usage of generated types](https://www.prisma.io/docs/concepts/components/prisma-client/advanced-usage-of-generated-types) page in the docs.

## Community

Prisma has a large and supportive [community](https://www.prisma.io/community) of enthusiastic application developers. You can join us on [Discord](https://pris.ly/discord) and here on [GitHub](https://github.com/prisma/prisma/discussions).

## Security

If you have a security issue to report, please contact us at [security@prisma.io](mailto:security@prisma.io?subject=[GitHub]%20Prisma%202%20Security%20Report%20).

## Support

### Ask a question about Prisma

You can ask questions and initiate [discussions](https://github.com/prisma/prisma/discussions/) about Prisma-related topics in the `prisma` repository on GitHub.

👉 [**Ask a question**](https://github.com/prisma/prisma/discussions/new)

### Create a bug report for Prisma

If you see an error message or run into an issue, please make sure to create a bug report! You can find [best practices for creating bug reports](https://www.prisma.io/docs/guides/other/troubleshooting-orm/creating-bug-reports) (like including additional debugging output) in the docs.

👉 [**Create bug report**](https://pris.ly/prisma-prisma-bug-report)

### Submit a feature request

If Prisma currently doesn't have a certain feature, be sure to check out the [roadmap](https://www.prisma.io/docs/more/roadmap) to see if this is already planned for the future.

If the feature on the roadmap is linked to a GitHub issue, please make sure to leave a 👍 reaction on the issue and ideally a comment with your thoughts about the feature!

👉 [**Submit feature request**](https://github.com/prisma/prisma/issues/new?assignees=&labels=&template=feature_request.md&title=)

## Contributing

Refer to our [contribution guidelines](https://github.com/prisma/prisma/blob/main/CONTRIBUTING.md) and [Code of Conduct for contributors](https://github.com/prisma/prisma/blob/main/CODE_OF_CONDUCT.md).

## Tests Status

- Prisma Tests Status:  
  [![Prisma Tests Status](https://github.com/prisma/prisma/workflows/CI/badge.svg)](https://github.com/prisma/prisma/actions/workflows/test.yml?query=branch%3Amain)
- Ecosystem Tests Status:  
  [![Ecosystem Tests Status](https://github.com/prisma/ecosystem-tests/workflows/test/badge.svg)](https://github.com/prisma/ecosystem-tests/actions/workflows/test.yaml?query=branch%3Adev)

</details>
