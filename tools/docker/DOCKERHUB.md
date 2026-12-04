# GTNH Planner / Factory Flow

GregTech: New Horizons 生产链规划器，自托管分支由 [GTNH-UCN/gtnh-planner](https://github.com/GTNH-UCN/gtnh-planner) 维护。
通过真实游戏导出的配方规划生产链，计算产能、机器数量、功率和物料流。

- 默认简体中文界面，可切换英文，支持中英文、拼音及首字母搜索。
- 内置 GTNH 2.9.2 双语配方、索引和图标，无需另行下载数据。
- 在浏览器内编辑生产链、保存设计、导入和导出计划。
- 普通单机使用无需 Node.js、源码、数据库或账号。

## 镜像与运行要求

| 项目         | 内容                                                                       |
| ------------ | -------------------------------------------------------------------------- |
| 镜像         | `ruikoto/gtnh-planner:latest`                                              |
| 平台         | `linux/amd64`，适用于 x86-64 主机；Windows 使用 Linux 容器模式             |
| 内置数据     | GTNH 2.9.2，290,564 条配方、108,566 张图标                                 |
| 容器端口     | `3000`                                                                     |
| 默认访问端口 | `3330`                                                                     |
| 运行依赖     | Docker Engine 或 Docker Desktop，以及支持 `up --wait` 的 Docker Compose v2 |

默认使用 `latest` 标签。当前发布平台为 `linux/amd64`，ARM 主机需要另行构建并验证对应架构镜像。

## Docker Compose 部署

在独立目录中保存以下内容为 `compose.yaml`：

```yaml
services:
  planner:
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

启动后访问 [http://localhost:3330](http://localhost:3330)。其他设备使用部署主机的 IP 和 `3330` 端口。
首次启动会预热配方索引；命令最多等待 10 分钟。健康检查验证 HTTP 服务，
使用前还应打开页面、选择数据版本，搜索“钢板”和 `steel`，确认配方和图标正常，
添加配方能得到求解结果，刷新后设计仍在。

## 国内镜像加速

国内下载可直接将 Compose 的镜像地址替换为 1ms 地址：

```yaml
image: docker.1ms.run/ruikoto/gtnh-planner:latest
```

然后执行相同的 `docker compose pull` 和 `docker compose up` 命令。只需替换镜像地址，其他配置保持不变。
也可以保留原 Compose，在同目录 `.env` 中设置：

```dotenv
PLANNER_IMAGE=docker.1ms.run/ruikoto/gtnh-planner:latest
```

如果已把 `image` 写成固定地址，`PLANNER_IMAGE` 不再生效；切换镜像源时直接修改该行。

## 端口与运行参数

下列变量放在 Compose 同目录的 `.env` 中；已有文件请只增改对应项。它们由上面的 Compose 配置读取。

| 变量                   | 默认值                        | 用途                                           |
| ---------------------- | ----------------------------- | ---------------------------------------------- |
| `PLANNER_IMAGE`        | `ruikoto/gtnh-planner:latest` | 选择镜像源                                     |
| `PLANNER_PORT`         | `3330`                        | 修改主机访问端口，如 `3331`                    |
| `PLANNER_BIND_ADDRESS` | `0.0.0.0`                     | 默认监听所有接口；仅本机访问时设为 `127.0.0.1` |

Compose 为容器设置 `NODE_ENV=production`、`GTNH_PREWARM_ON_STARTUP=1`，
并通过 `NODE_OPTIONS=--max-old-space-size=2048` 设置 Node.js 堆上限为 2048 MiB；
此值不是容器总内存上限，主机还需为运行时及系统留出内存。

## 数据与设计保存

配方数据已内置镜像，无需挂载数据目录。不要把空目录挂载到 `/app/public/datasets`
或 `/app/public/datasets/gtnh`，否则会遮住内置数据，导致配方和图标无法加载。

设计保存在访问者浏览器的 IndexedDB，而非容器目录。重要设计请在应用中导出备份。
浏览器按协议、主机名和端口区分站点；更改访问地址前，在原地址导出设计，再到新地址导入。
清除浏览器站点数据也会影响本地设计。

此 Compose 只运行 Next.js 应用。账号、社区和实时协作需要另行配置相应后端，
详见 [开发与后端说明](https://github.com/GTNH-UCN/gtnh-planner/blob/main/docs/DEVELOPMENT.md)。

## 状态、升级与回退

```bash
docker compose ps
docker compose logs --tail 100 planner
```

升级前导出重要设计，保留原 Compose、`.env` 和旧镜像，并记录当前容器实际使用的镜像 ID：

```bash
docker inspect --format '{{.Image}}' "$(docker compose ps -q planner)"
```

`latest` 会随发布更新，回退需保留实际旧镜像 ID。保持镜像地址不变，执行：

```bash
docker compose pull
docker compose up -d --wait --wait-timeout 600
```

回退时恢复原配置，将 `image` 临时改为此前记录的完整镜像 ID，确认旧镜像仍在本机，再执行
`docker compose up -d --pull never --wait --wait-timeout 600`。升级和回退会重建应用容器，期间服务短暂中断；
旧版本未必能读取新版本保存的设计，请保留升级前导出的文件。
服务器上的操作还需遵守目标主机的维护和审批约定。

## 文档与来源

- [项目源码与 README](https://github.com/GTNH-UCN/gtnh-planner)
- [部署与数据集说明](https://github.com/GTNH-UCN/gtnh-planner/blob/main/DEPLOYMENT.md)
- [本机部署提示词与 Compose](https://github.com/GTNH-UCN/gtnh-planner#docker-部署推荐)
- [离线发布包工具](https://github.com/GTNH-UCN/gtnh-planner/blob/main/tools/docker/README.md)

本分支基于 [jackwrichards/gtnh-factory-flow](https://github.com/jackwrichards/gtnh-factory-flow)，
继承自 [Samiracle64/gtnh-factory-flow](https://github.com/Samiracle64/gtnh-factory-flow)。
代码使用 [MIT 许可](https://github.com/GTNH-UCN/gtnh-planner/blob/main/LICENSE)。
GTNH、Minecraft、模组数据、图标及其他素材的权利和许可归各自项目及权利人所有。
