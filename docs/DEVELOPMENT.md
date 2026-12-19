# 二次开发指南

本文面向本仓库的后续开发，按当前源码整理入口与边界。模块细则仍以根目录
[AGENTS.md](../AGENTS.md) 和各区域 `CLAUDE.md` 为准；功能验证记录见 [中文化与数据修复](localization-and-dataset.md)。

## 1. 先确定运行方式

推荐使用 Node.js 24，与 [CI](../.github/workflows/ci.yml) 保持一致。
[Dockerfile](../Dockerfile) 使用 Node.js 22；本次分别验证了 Node.js 24 的类型与单元测试，以及 Node.js 22 容器的生产构建和浏览器交互。
依赖和命令以 [package.json](../package.json)、`package-lock.json` 为准。

```bash
node --version
npm --version
npm ci
```

安装依赖前确认当前机器的代理配置。环境变量使用仓库根目录的 `.env.local`，
可参考 [环境变量模板](../.env.example)，不要复制生产凭据到开发环境。

### 配方数据源：二选一

**本地数据集**：将完整资源包放在 `public/datasets/` 下，确保没有额外套一层 `datasets`：

```text
public/datasets/gtnh/
  datasets.manifest.json
  local-2.9.2/
    recipes.json.gz
    resource-index.json.gz
    recipe-index.json.gz
    recipe-lookup-index.json.gz
    recipes-shards/
    textures/
```

实际文件和版本以 manifest 引用为准。数据不随 Git 克隆，已有中文资源包的位置见
[自托管说明](../DEPLOYMENT.md)。选择此方式时，不要同时设置 `GTNH_DATASET_BACKEND_URL`，
否则 Next.js 的代理会优先于本地数据路径。

**代理数据后端**：在 `.env.local` 写入：

```dotenv
GTNH_DATASET_BACKEND_URL=https://gtnhplanner.com
```

[next.config.ts](../next.config.ts) 会同时代理 `/api/datasets/**` 与 `/datasets/gtnh/**`。
这是上游数据源，不保证中文名称或与本地 `local-2.9.2` 一致。
单独设置 `NEXT_PUBLIC_GTNH_DATASET_MANIFEST_URL` 只改变浏览器清单地址，不会改变服务端查询文件的位置。
更改这些配置后应重启开发服务。

### 启动编辑器或本地全套服务

只开发画布、求解和本地设计：

```bash
npm run dev
```

需要测试本地注册、社区、账号同步或实时协作：

```bash
npm run dev:local
```

后者由 [tools/dev-local.mjs](../tools/dev-local.mjs) 管理三个进程：

| 服务 | 默认地址 | 本地持久化 |
| --- | --- | --- |
| Next.js | `http://localhost:3000` | 浏览器 IndexedDB 保存设计 |
| PGlite HTTP 服务 | `http://127.0.0.1:54329` | `scratch/local-db/pgdata` |
| live WebSocket 服务 | `ws://localhost:3001/live` | `scratch/local-db/live-journal` |

脚本自动注入本地数据库、会话签名和 live 配置，无需 Supabase 凭据；配方数据仍需另行准备。
可用 `PORT`、`LOCAL_DB_PORT`、`LIVE_PORT` 改端口。启动前检查端口占用，使用 Ctrl+C 关闭整组进程。
`scratch/local-db/` 包含本地账号和协作数据，不能把它当作可随意删除的缓存。

`predev`、`prebuild` 和 `dev:local` 会从已安装的 `highs` 依赖准备 WASM 文件，
无需手工生成或提交 `public/highs.js`、`public/highs.wasm`。
`next.config.ts` 从实际 HiGHS 文件和原始音效计算内容版本；不需要先生成额外源码文件。
浏览器的长期缓存和音效传输规则见 [缓存与音效](browser-cache-and-sounds.md)。
`LOCAL_DB=1` 仅用于开发，生产模式会拒绝启动。

### 首次启动的通过条件

1. 首页能打开；新浏览器会先显示 Welcome，需要创建或打开设计才能看到画布。
2. 版本选择可用，Network 中 manifest、catalog 和配方查询成功。
3. 使用中文数据集时能搜索“钢板”等实际资源，配方和图标正常显示。
4. 添加卡片后能看到求解结果；刷新后设计仍在，导入计划创建新设计。
5. 使用 `dev:local` 时，再验证本地账号及两浏览器会话之间的协作。

只看到页面不代表数据后端和求解 Worker 已正常工作。

## 2. 按需求定位模块

| 需求 | 主要入口 | 修改前阅读 |
| --- | --- | --- |
| 页面外壳、搜索面板、设置 | `src/app/page.tsx`、`src/components/FactoryPlannerApp.tsx`、`RecipeBrowser.tsx` | [UI 规则](../src/components/CLAUDE.md) |
| 卡片、抽屉、连线、布局 | `src/components/flow/FactoryFlow.tsx`、`flow/clean/`、`src/lib/board-arrange*.ts` | [画布规则](../src/components/flow/CLAUDE.md)、[clean UI 规则](../src/components/flow/clean/CLAUDE.md) |
| 工程编辑、撤销、选中状态 | `src/store/factory-store.ts` | [Store 规则](../src/store/CLAUDE.md) |
| 设计库、标签页、保存与导入 | `src/store/design-store.ts`、`src/lib/designs/`、`src/lib/import-export/` | [Store 规则](../src/store/CLAUDE.md) |
| 资源、计划字段、载入兼容 | `src/lib/model/types.ts`、`schemas.ts`、`project-normalize.ts` | [模型规则](../src/lib/model/CLAUDE.md) |
| 机器数、吞吐量、物料平衡 | `src/lib/solver/throughput.ts`、`src/lib/solver/plan/` | [求解规则](../src/lib/solver/CLAUDE.md) |
| 超频、并行、特殊机器 | `src/lib/solver/overclock.ts`、`src/lib/machines/` | [机器规则](../src/lib/machines/CLAUDE.md) |
| 发电配方与计算 | `src/lib/power/` | [发电规则](../src/lib/power/CLAUDE.md) |
| 中文搜索与匹配排序 | `src/lib/search/text-search.ts`、`text-index.ts`、`src/lib/server/dataset-query.ts` | [服务端规则](../src/lib/server/CLAUDE.md) |
| 配方 API、社区、云端计划 | `src/app/api/`、`src/lib/server/`、`supabase/` | [服务端规则](../src/lib/server/CLAUDE.md) |
| 实时协作与共享权限 | `src/store/live-session.ts`、`src/lib/live/`、`src/live/` | [live 规则](../src/live/CLAUDE.md)、[协议](live.md) |
| 游戏导出、配方索引与图标 | `tools/dataset-pipeline/`、`tools/local/` | [流水线规则](../tools/dataset-pipeline/CLAUDE.md)、[本分支加工记录](../DEPLOYMENT.md) |

搜索使用 Unicode 分词，支持实际中英文名称、别名、全拼、拼音首字母和有界错拼纠正。
界面文案由 `src/lib/i18n/` 管理，默认简体中文；资源名称使用数据集中的实际语言字段。
实际英文物品名由同实例英文导出补充，未匹配项保留主导出名称，矿辞拆词只用于搜索。

## 3. 三条需要理解的数据流

### 配方进入编辑器

`FactoryPlannerApp` 加载 manifest，再由 `src/lib/datasets/browser-loader.ts` 请求
catalog、资源搜索、配方搜索和完整配方。未配置代理时，API 通过
`src/lib/server/dataset-query.ts` 读取 `public/datasets/gtnh/` 中的索引和分片。
浏览器按需获取数据，不在启动时下载整包配方。

数据来自真实 GTNH 客户端的 oracle 导出，经流水线标准化后再供应用使用。
新增数据字段需检查导出、标准化、dataset 类型和 schema、服务端 catalog 的显式字段列表以及消费方，
不能只给 UI 类型加属性。配方 ID 跨导出可能变化，恢复旧计划时缺失的配方按内容匹配，不能仅按名字替换。

### 编辑到求解与绘制

`factory-store` 编辑工程 → `solveBooks` → `calculateThroughput` → `planSolve` →
`plan/adapter/` 构建 `SolveInput` → `solvePlan` → adapter 转回 `ThroughputResult` → 画布显示。

当前 plan 模式在浏览器支持 Worker 时通过 `src/store/solve-books.worker.ts` 求解，
由 HiGHS WASM 提供计算引擎；无 Worker 或引擎失败时存在回退路径。
不能把它概括为“只有大图才进 Worker”。连续编辑会合并排队请求，等待期间结果标为 `stale`，
过时计划的结果不能显示到当前设计。布线还有独立 Worker，排查时需区分求解延迟和布线延迟。

旧 Build / Solve / Pool 的实现和测试仍在，但正常载入经 `normalizeLoadedProjectWithNotice`
和 `openAsPlan` 统一转换。普通打开只转换内存，首次编辑才保存；不要在解析 JSON 时提前抹掉旧模式信息。

### 保存、分享与协作

本机设计主存储是 IndexedDB，`localStorage` 的旧 `project.v2` 仅用于一次性迁移。
`design-store` 管理设计和标签页，通过 `persistCanvas` 保存；多标签页用事务比较源版本，
有编辑的旧标签保存冲突副本，避免覆盖其他标签的新内容。

文件导入、粘贴、`#p=` 链接和社区复制统一经 `importProjectAsDesign` 创建新设计。
社区帖子是发布的副本，更新需要显式操作；账号库同步由 `src/lib/library/library-sync.ts` 管理。

live 是独立于 Next.js 的 Node WebSocket 服务。客户端开关 `NEXT_PUBLIC_LIVE_URL` 在构建时读取；
live 房间通过 journal 和数据库 lease 保证正文写入顺序，普通云端 PUT 不能争写。
协作撤销使用本人的逆操作，不能恢复整份历史工程覆盖别人编辑。协议细节见 [live.md](live.md)。

## 4. 修改时守住的边界

- 计划结构变化同时检查 TypeScript 类型、Zod schema、载入迁移、导入导出及持久化；
  跨游戏模组交换的字段还需核对两端，见 [跨仓库功能说明](cross-repo-features.md)。
- 配方在 UI 中只读；数据错误先查原始导出、标准化和 API，避免在组件中写配方特例。
- 显示单位、功率显示等视图设置只重绘数字，不应触发重新求解。
- 画布路由依赖工程坐标和已发布几何信息；避免每帧逐节点、逐边测量 DOM，hover 不重建整张图。
- 所有来路的计划打开为新设计；不新增用 `setProject` 覆盖当前设计的导入路径。
- 使用参数化的 `tools/local/build-dataset.mjs` 在全新输出目录重建；输入原始导出保持只读。
  构建失败保留 staging，验证通过才将 staging 改名为最终输出。不要直接覆盖线上挂载目录。
- 旧中文包曾剥离 `runtimeCalculation`，新管线完整保留。缺少已验证专属参数的机器显示警告，
  不能将跨配方图映射的模板当作已核实的机器数学。详见 [数据修复说明](localization-and-dataset.md)。

## 5. 验证与交付

代码改动的基础检查：

```bash
npm run typecheck
npm run test
npm run build
```

变更 live 服务时增加 `npm run build:live`。CI 还会执行 Chromium / Firefox 图标检查：

```bash
node node_modules/playwright-core/cli.js install --with-deps --only-shell chromium firefox
npm run test:icons:browsers
```

浏览器安装可能需要下载及系统依赖权限；检查脚本自启 Vite 服务，不依赖 Next.js 或配方数据。
详见 [浏览器检查说明](../tools/browser-tests/README.md)。`lint` 和 `format:check` 可辅助检查，
不要用全库 `npm run format` 顺带重写无关文件。

| 改动 | 需要覆盖的行为 |
| --- | --- |
| 搜索 | 中英文、ID、全拼、首字母、错拼、无结果与排序；见 `bilingual-search.test.ts` 和 `dataset-bilingual-query.test.ts` |
| 计划字段或存储 | 旧计划载入、导入导出、刷新恢复、多个标签页冲突；先查 `src/store/design-store.test.ts` |
| 求解或 adapter | 手算可核对的算例、失败状态、已有 golden/corpus 和 `plan/adapter/parity.test.ts` |
| UI、交互或布局 | 相关构建及真实应用中的无头 Playwright；单元测试不能代替布局和 hover 验证 |
| 画布性能 | 生产构建、预热后的同一计划、修改前后 profile；不要用开发服务器证明性能 |
| live | 断线、重连、权限变化、并发编辑及撤销；先查 `src/store/live-session.test.ts` 和 `src/live/` 测试 |
| 数据集 | manifest、索引、分片、图标引用与代表性计算；发布后需核对实际发布文件 |
| 静态缓存、音效 | 实际 worker 地址、内容更新失效、持久浏览器关闭重开后的缓存、Off 零请求、真实 Web Audio 播放 |
| 离线 Docker 包 | 白名单成品与 checksum、真实 build/save/load、独立端口 Compose 就绪、双语搜索和刷新恢复 |

常规 `npm run test` 包含 `src/**/*.test.ts(x)` 和 `tools/**/*.test.mjs`，排除 `*.local.test.*`。
本地探针用 `npx vitest run <file> --config vitest.local.config.ts` 显式运行。
探针、截图和日志放 `scratch/`，不写仓库根目录。纯文档修改核对差异、链接和命令即可。

本仓库使用 `main`，不新建工作分支。提交、推送、部署分别遵守当前会话授权；
实际远端先用 `git remote -v` 核实，不向 `upstream` 推送。
根目录 Compose 拉取内置数据的发布镜像；源码构建与外置数据使用
`docker compose -f docker-compose.source.yml up -d --build`。两者均只运行 Next.js，
不会自动启动 Supabase 或 live 服务；不要在同一端口同时启动。
上游部署文档中的 DigitalOcean、systemd、仓库外脚本不是本分支的部署入口，
本分支配置见 [DEPLOYMENT.md](../DEPLOYMENT.md)。

## 同域子路径部署

默认继续从站点根目录提供服务。若需要把原有规划器作为独立网站挂在
`/planner`，在构建时设置 `NEXT_PUBLIC_BASE_PATH=/planner`，并把
`NEXT_PUBLIC_SITE_URL` 设为外部访问的源（协议和主机，可含端口，不带子路径或末尾斜杠）。
Dockerfile 接受同名构建参数。Next.js 会在构建时固定路径，变更后需要重新构建。

```bash
NEXT_PUBLIC_BASE_PATH=/planner NEXT_PUBLIC_SITE_URL=http://127.0.0.1:18564 npm run build
NEXT_PUBLIC_BASE_PATH=/planner NEXT_PUBLIC_SITE_URL=http://127.0.0.1:18564 npm run start -- -H 127.0.0.1 -p 18564
```

网关将 `/planner` 与 `/planner/*` 原样转发给这个 Next.js 实例，保留前缀、查询参数和响应类型。
在浏览器打开 `/planner`，核对 `/planner/_next/`、`/planner/api/version`、
`/planner/datasets/gtnh/datasets.manifest.json` 与目录查询，确认无根路径请求。
资料与图纸内的图标路径保持原值。若自行设置 `NEXT_PUBLIC_GTNH_DATASET_MANIFEST_URL`，
使用完整目标网址或包含子路径的站内地址。可选独立 Live 服务仍需按其部署方式配置。
