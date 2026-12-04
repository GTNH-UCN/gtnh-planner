# GTNH Planner / Factory Flow

GregTech: New Horizons 的生产链规划器。本仓库是
[jackwrichards/gtnh-factory-flow](https://github.com/jackwrichards/gtnh-factory-flow)
的自托管分支，提供简体中文界面、中英文及拼音搜索、Docker 配置和 GTNH 2.9.2 数据集重建工具。
[gtnhplanner.com](https://gtnhplanner.com) 是上游站点。

应用从真实游戏导出的数据中搜索配方，将机器、抽屉和连线组成生产链，计算产能、机器数、
功率和物料流。当前编辑器统一使用 plan 模式；旧 Build / Solve / Pool 计划在打开时转换，
相关代码保留用于兼容。设计保存在浏览器 IndexedDB，可导入导出和通过链接分享；
账号、社区和实时协作需要相应后端。

## Docker 部署（推荐）

已发布镜像 [ruikoto/gtnh-planner](https://hub.docker.com/r/ruikoto/gtnh-planner)，
内置 GTNH 2.9.2 双语配方、索引和图标，无需 Node.js、源码构建或另下数据。
默认使用 `latest`，支持 `linux/amd64`；Windows 使用 Docker Desktop 的 Linux 容器模式。
目标机器须安装并启动 Docker 与 Docker Compose v2（支持 `up --wait`）。

### Compose 配置

在本机新建 `gtnh-planner` 目录，将以下内容保存为 `docker-compose.yml`
（与仓库中的 [Compose 文件](docker-compose.yml) 一致）：

```yaml
services:
  planner:
    # 已内置 GTNH 2.9.2 双语数据，无需构建或挂载数据目录。
    # 国内可将镜像改为 docker.1ms.run/ruikoto/gtnh-planner:latest。
    image: ${PLANNER_IMAGE:-ruikoto/gtnh-planner:latest}
    restart: unless-stopped
    ports:
      - "${PLANNER_BIND_ADDRESS:-0.0.0.0}:${PLANNER_PORT:-3330}:3000"
    environment:
      NODE_ENV: production
      NODE_OPTIONS: --max-old-space-size=2048
      GTNH_PREWARM_ON_STARTUP: "1"
    healthcheck:
      test:
        [
          "CMD",
          "node",
          "-e",
          "fetch('http://127.0.0.1:3000/api/version').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))",
        ]
      interval: 15s
      timeout: 10s
      start_period: 120s
      retries: 20
```

在该目录执行：

```bash
docker compose pull
docker compose up -d --wait --wait-timeout 600
```

访问 [http://localhost:3330](http://localhost:3330)，其他设备使用部署主机的 IP 和 3330 端口。
首次启动会预热数据，请等待就绪。仅本机访问时，可在同目录 `.env` 设置
`PLANNER_BIND_ADDRESS=127.0.0.1`；端口冲突时设置 `PLANNER_PORT=3331`。

**国内拉取**：直接把 Compose 的 `image` 改为以下地址，其他配置不变；也可在同目录
`.env` 写入 `PLANNER_IMAGE=docker.1ms.run/ruikoto/gtnh-planner:latest`。

```yaml
image: docker.1ms.run/ruikoto/gtnh-planner:latest
```

镜像已包含数据，**不要挂载空目录到 `/app/public/datasets` 或其 `gtnh` 子目录**。
设计保存在浏览器 IndexedDB，重要设计请导出备份；改变访问域名、协议或端口后需在新地址导入。
此 Compose 仅运行规划器，账号、社区与实时协作需要另行配置后端。

- [完整部署、升级与回退说明](DEPLOYMENT.md#docker-镜像部署)。
- [Docker Hub 说明文档](tools/docker/DOCKERHUB.md)：可直接粘贴到仓库 Overview。

### 复制给 agent 的本机部署提示词

将下面两段纯文本复制给 agent 即可：

```text
请在我的本机部署 GTNH Planner。先阅读 https://github.com/GTNH-UCN/gtnh-planner 的 README、仓库中的 docker-compose.yml 和 DEPLOYMENT.md，自行检查本机系统、CPU 架构、Docker 和 Compose，选择合适的本机部署目录，默认使用 3330 端口。镜像使用 ruikoto/gtnh-planner:latest，国内下载直接改为 docker.1ms.run/ruikoto/gtnh-planner:latest，无需另下或挂载配方数据。

按照本机的操作约定完成部署，保留已有配置和其他服务；发现目录或端口冲突时先说明。启动后检查容器健康、版本接口和数据清单，并验证页面搜索、图标、求解和刷新保存，无法完成的验收如实报告。最后提供本机访问地址、实际部署目录和常用维护命令。
```

## 离线部署

已经取得内置数据的离线发布包时，解压后执行 `sh ./deploy.sh`；Windows 使用包内的
`deploy.ps1`。只需 Docker 与 Compose v2，默认端口 3330，无需 Node.js 或另下数据。
制作发布包、端口调整和升级说明见 [离线 Docker 包](tools/docker/README.md)。

## 源码开发

推荐 Node.js 24（与 CI 一致），使用仓库锁文件安装依赖：

```bash
npm ci
npm run dev        # http://localhost:3000
```

启动前需要选择配方数据源。使用本地中文资源包时，目录应为：

```text
public/datasets/gtnh/datasets.manifest.json
public/datasets/gtnh/local-2.9.2/
```

资源包不进 Git，位置和加工记录见 [DEPLOYMENT.md](DEPLOYMENT.md)。也可以在 `.env.local`
中设置以下内容，代理上游的配方 API 和数据文件（内容取决于上游，并非本地中文数据集）：

```dotenv
GTNH_DATASET_BACKEND_URL=https://gtnhplanner.com
```

需要本地账号、社区和实时协作时，改用 `npm run dev:local`，无需 Supabase 凭据，
但仍需上述配方数据源。完整步骤、端口和验证方法见 [二次开发指南](docs/DEVELOPMENT.md)。

## 开发入口

- [二次开发指南](docs/DEVELOPMENT.md)：运行环境、模块入口、数据流和验证清单。
- [文档索引](docs/README.md)：功能规则、求解数学和上游历史资料的导航。
- [自托管与中文数据集](DEPLOYMENT.md)：本分支部署配置和数据集重建命令。
- [中文化与数据修复](docs/localization-and-dataset.md)：语言字段、机器身份、迁移限制及验证记录。
- [浏览器资源缓存与音效](docs/browser-cache-and-sounds.md)：缓存更新、OGG 下载弹窗处理和验证方法。
- [离线 Docker 包](tools/docker/README.md)：内置双语数据的打包及一键启动。
- [Agent 部署提示词](#复制给-agent-的本机部署提示词)：两段纯文本，交给 agent 在本机部署。
- [Docker Hub 描述](tools/docker/DOCKERHUB.md)：镜像使用说明原文。
- [协作规则](AGENTS.md)：修改模块前继续阅读对应区域的 `CLAUDE.md`。

技术栈为 Next.js App Router、React、TypeScript strict、Tailwind、React Flow、Zustand、
Zod 和 Vitest。`src/lib/solver/plan/` 是当前求解核心，`tools/dataset-pipeline/`
负责游戏导出与标准化，`tools/local/` 保存本分支的本机加工脚本。

## 许可与来源

代码使用 MIT 许可。生成的数据集及其配套图标不随 Git 分发；`public/nei/` 中包含应用自带的模组界面素材，
其权利归各自所有者。GTNH、Minecraft 及相关模组的许可仍以各自项目为准。本项目经由 jackwrichards 的版本继承自
[Samiracle64/gtnh-factory-flow](https://github.com/Samiracle64/gtnh-factory-flow)，
原作版权保留于 [LICENSE](LICENSE)。
