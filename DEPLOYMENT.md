# 自托管与中文数据集说明

本仓库是 GTNH Planner / Factory Flow（上游 jackwrichards/gtnh-factory-flow，v4.7.0）的自托管分支，
为 GTNH 2.9.2 中文客户端数据做二次开发。数据集**不进 git**（见下文「资源包」）。

## 本地改动（相对上游）

1. **中文搜索修复**：`src/lib/search/text-search.ts` 的 `splitSearchTokens` 原本用
   `/[^a-z0-9]+/i` 切词，中文物品名会被切成零个词、中文查询也搜不到任何东西。
   改为 Unicode 分词 `/[^\p{L}\p{N}]+/u`。仓库自带搜索测试全过，另测过中文精确/子串查询。
2. **Docker 部署**：根目录 `Dockerfile` + `docker-compose.yml`（见下）。
3. **数据集加工脚本**：`tools/local/`（见「数据集再生管线」）。

## 部署方式（生产）

- NAS（群晖）Docker 容器：镜像 `gtnh-planner:local`，容器名 `gtnh-planner`，
  端口 `3330:3000`，`restart: unless-stopped`。
- 数据集以 volume 挂载进容器 `/app/public/datasets`，更新数据只换文件并重启容器，不重打镜像。
- 访问走 Tailscale 直连 `http://nas:3330`（Cloudflare 公网入口已于 2026-12-03 拆除，太卡）。
  朋友访问由 Tailscale ACL 单独放行 `group:public → tag:nas:3330`。
- 本机（Deck）开发时：把资源包解压到 `public/datasets/`，`npm run dev` 或 `docker compose up` 均可。

## 资源包（不进 git）

- 内容：`datasets/gtnh/local-2.9.2/`（287,991 条配方、69,428 个资源、108,116 个图标）+
  `datasets/gtnh/datasets.manifest.json`，约 390 MB（tar 约 495 MB）。
- 存放：Deck `~/dev/gtnh-planner-data/gtnh-dataset-local-2.9.2.tar`；NAS 生产目录
  `/volume3/docker/gtnh-planner/datasets/`；原始加工母本在 KA-26
  `C:\Users\i\gtnh-factory-flow\public\datasets\`。
- `.gitignore` 已排除 `public/datasets/`。

## 数据集再生管线（tools/local/）

数据源：用 gtnh-calc-oracle mod 在**中文客户端**启动导出（JVM 参数
`-Dgtnh.oracle.autorun=true -Dgtnh.oracle.renderIcons=true`），得到 JSON（2.9.2 共 296,839 条）
与渲染图标目录。然后在 KA-26 上跑 `build-dataset3.ps1`，顺序：

1. 官方 `normalize-oracle-export`（必须带 `GTNH_RENDERED_ICON_DIR` 指向图标目录，
   否则不生成图标引用、finalize 还会把图标目录删掉）；
2. `reformat-strip.mjs`：流式转逐行格式，并**剥掉每条配方的 `runtimeCalculation` 块**
   （约 727 MB，网页端不消费；不剥的话后续脚本整文件 JSON.parse 会超字符串上限）；
3. 官方 prune-blank → finalize-icons → resource-index → recipe-index → fluid-alpha → gzip →
   rebuild-manifest。环境变量：`GTNH_DATASET_VERSION_ID=local-2.9.2`、
   `NODE_OPTIONS=--max-old-space-size=8192`。

已知坑：

- **finalize 图标改名漏改**：finalize 把图标从 `textures/rendered/` 改名搬到 `textures/icons/`，
  但漏改 `recipeMapIcons` / `machineHandlerIcons` 与配方内的 `iconPath`（本数据集共 26 万余处），
  表现为机器标签图标全空白。官方数据集因体积 >450 MB 跳过了 finalize 才没暴露此问题。
  修复：对成品目录跑 `fix-deep.cjs <数据集目录>`（按资源索引的 kind:id 映射改写，
  无对应图标的删除该字段走运行时回退）。`fix-map-icons.cjs` 是只修两个图标映射字段的轻量版。
- **NEI 版式背景图为 0**：oracle 导出未产出 nei-*.png，配方卡用应用的通用背景代替。
- 应用界面少量文字仍是英文（Power、Takes/Makes 等），属应用本身 i18n，与数据集无关。
