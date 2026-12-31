# 自托管与中文数据集说明

本仓库是 GTNH Planner / Factory Flow（上游 jackwrichards/gtnh-factory-flow，v4.7.0）的自托管分支，
为 GTNH 2.9.2 中文客户端数据做二次开发。数据集**不进 git**（见下文「资源包」）。

开发环境、模块入口和验证方式见 [二次开发指南](docs/DEVELOPMENT.md)。本文的主机、路径、
资源数量与访问方式为已有环境记录，本次文档整理未远程核验生产状态；操作前需在目标机器确认。
仓库中的 Compose 仅启动 Next.js，不包含数据库或 live 服务。根目录 Compose 默认拉取内置数据的发布镜像；
源码构建与外置数据使用 `docker-compose.source.yml`。

## 本地改动（相对上游）

- 默认简体中文界面，可在设置中切换英文；名称来自真实导出，不推断缺失的英文翻译。
- 中英文、别名、全拼、首字母及错拼检索，候选与评分共用同一索引。
- 机器家族按注册身份和导出来源匹配，恢复中文数据中丢失的机器与等级，并保留旧标识兼容。
- 无损、参数化的数据重建和校验工具；保留计算字段，修复 UTF-8 与深层图标引用问题。
- Docker 自托管配置。实现边界和英文数据补充方式见 [中文化与数据修复](docs/localization-and-dataset.md)。
- 求解器资源和音效包按内容版本长期缓存；音效不再请求独立 OGG，见 [缓存与音效](docs/browser-cache-and-sounds.md)。

## 可选的门户内部社区

只有身处受保护内网、且所有入口都经过同一受信网关的站点才能使用门户模式。普通独立部署保持默认构建。不要把门户版容器直接发布到宿主端口。

- 构建时设置 `NEXT_PUBLIC_PLANNER_PORTAL=1`，并按站点设置 `NEXT_PUBLIC_BASE_PATH` 和 `NEXT_PUBLIC_SITE_URL`。仅修改已构建镜像的环境变量无法开启此模式。
- 网关逐请求确认门户成员已启用，覆盖浏览器传入的身份和材质头，转交账号 UUID `X-Planner-Account-Id` 及可选游戏昵称 `X-Planner-Player-Name`。没有昵称时显示稳定的成员代号。网关限制写请求来源，不透传门户 Cookie、Access 断言和邮箱，不缓存成员内容。
- 仅动态分享卡片 `/planner/api/community/plans/{planId}/card` 额外接收查看者的 `X-Planner-Texture-Pack`（`vanilla` 或 `modernity`）。未设置偏好时网关明确传 `vanilla`。已鉴权但未收到该头时，卡片提示同步失败并临时使用原版。作者上传的截图保持原样。
- 门户模式下浏览器从站点根路径 `/api/v1/me/appearance` 读取账号材质，依赖响应头 `X-Portal-Identity`，与社区是否启用无关。同源标签通过 `gtnh-platform-session` 收到变更通知后重新读取。独立部署使用原版，不请求门户接口。
- 运行时提供稳定且独立的 `COMMUNITY_HASH_SALT`、内网 PostgREST 根地址 `SUPABASE_URL` 和只读文件路径 `SUPABASE_SERVICE_ROLE_KEY_FILE`。服务端复用原版社区表和迁移，凭据仅授权社区、评论、投票、蓝图和限流所需的表与列。自动截图随帖子保存在 `thumbnail_data_url`，详情按可见性读取。无需公共对象存储。

登录后普通设计继续保存在当前浏览器。门户模式不启用独立注册、账号云同步、实时协作、自定义画布图片上传和附带图纸的反馈入口。

1. 用“分享 → 发布副本到社区”提交整张图纸。后续编辑仍留在本地，选择“更新社区副本”才替换帖子。其他成员可从“计划库 → 社区”预览、投票、评论或打开自己的副本。
2. “我的帖子”可管理本账号的帖子，包括设为私有的图纸。设为私有会阻止其他成员再次获取，已复制到对方浏览器的设计会保留。桌面“我的计划”和标签页删除的是本地设计。窄屏“我的设计”确认删除时也会尝试下架关联帖子。要确保撤回，请直接在社区检查帖子状态。
3. 先选中卡片或分组，在“分享 → 蓝图库”保存局部蓝图。蓝图保存在服务器，默认仅自己可见，主动发布后其他成员可以搜索并添加到当前画布。

## Docker 镜像部署

发布仓库：[ruikoto/gtnh-planner](https://hub.docker.com/r/ruikoto/gtnh-planner)。
默认使用 `latest` 标签，平台 `linux/amd64`，内置 GTNH 2.9.2 双语配方、
索引及图标。目标机器只需 Docker 与支持 `up --wait` 的 Docker Compose v2，无需 Node.js 或另备数据。
Windows Docker Desktop 需使用 Linux 容器；ARM 设备需另行构建并验证对应平台。

### 首次启动

在新建的部署目录中保存根目录 [docker-compose.yml](docker-compose.yml)，检查 3330 端口未被占用后执行：

```bash
docker compose config --quiet
docker compose pull
docker compose up -d --wait --wait-timeout 600
docker compose ps
```

访问 [http://localhost:3330](http://localhost:3330)；远程访问使用部署主机 IP 的 3330 端口。
默认监听所有接口，首次启动会预热配方索引。此配置不自动安装 Docker、改防火墙或配置公网入口。
服务器、NAS 上的部署和容器重建仍须遵守目标机器的维护审批约定。

### 国内镜像加速

直接将 Compose 中的 `image` 行替换为：

```yaml
image: docker.1ms.run/ruikoto/gtnh-planner:latest
```

也可保留原 Compose，在同目录 `.env` 中设置：

```dotenv
PLANNER_IMAGE=docker.1ms.run/ruikoto/gtnh-planner:latest
```

保存后执行相同的 `docker compose pull` 和启动命令。无需修改 Docker daemon 的镜像源配置。
若拉取失败，检查当前代理、加速站和标签可用性；不要擅自替换成其他版本。

### 端口、数据与验收

原 Compose 支持通过部署目录 `.env` 配置以下变量；与现有配置合并，不要覆盖整个已有 `.env`：

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `PLANNER_IMAGE` | `ruikoto/gtnh-planner:latest` | 发布镜像或 1ms 地址；直接写死 `image` 后该变量不再生效 |
| `PLANNER_PORT` | `3330` | 主机端口，容器内始终为 `3000` |
| `PLANNER_BIND_ADDRESS` | `0.0.0.0` | 所有接口；仅本机使用可改为 `127.0.0.1` |

Compose 为 Node.js 设置 2048 MiB 堆上限，并开启启动预热；堆上限不是容器总内存上限。
不要挂载空目录到 `/app/public/datasets` 或 `/app/public/datasets/gtnh`，这会遮住镜像里的数据。
普通规划功能不需要额外持久卷，设计保存在各访问者浏览器对应站点的 IndexedDB。
重要设计先导出；改变域名、协议、端口会形成不同站点，需要在原地址导出后导入新地址。
账号、社区、云同步及实时协作需要另外配置后端。

```bash
docker compose logs --tail 100 planner
curl --fail http://localhost:3330/api/version
curl --fail http://localhost:3330/datasets/gtnh/datasets.manifest.json
```

改变端口后同步修改上面 URL。容器健康检查只验证 `/api/version`，还应在浏览器确认数据集可选、
中英文搜索和图标正常，添加配方能得到求解结果，刷新后设计仍在。

### 升级和回退

升级前导出重要设计，保存当前 Compose、`.env`（如有），并记录当前容器使用的镜像 ID：

```bash
docker inspect --format '{{.Image}}' "$(docker compose ps -q planner)"
```

保留这个旧镜像，不执行镜像清理。`latest` 会随发布更新，记录字符串 `latest` 不足以用于回退。
保持当前镜像地址不变，执行以下命令拉取并启动最新版本：

```bash
docker compose config --quiet
docker compose pull
docker compose up -d --wait --wait-timeout 600
```

重建期间会短暂中断服务。按上述步骤验收；失败时先查看日志，不自动清理镜像或数据。
回退时恢复原 Compose 和原 `.env`（如有），确认本机旧镜像存在，将 `image` 临时改为此前记录的完整镜像 ID，
再执行 `docker compose up -d --pull never --wait --wait-timeout 600`，重新验证。
旧版本不保证能读取新版本写入的设计；镜像回退不会回退浏览器数据，因此需要升级前导出文件。
停止服务可用 `docker compose stop`。这些维护操作在服务器上仍需按具体范围审批。

完整 Compose 文本及可直接复制给 agent 的两段本机部署提示词见 [README](README.md#docker-部署推荐)，
Docker Hub Overview 原文见 [DOCKERHUB.md](tools/docker/DOCKERHUB.md)。

## 内置数据的离线镜像

面向直接使用者的发布包包含镜像、双语配方、索引、图标和 Bash / PowerShell 启动脚本，解压后执行
`sh ./deploy.sh` 或包内 PowerShell 脚本。目标只需 Docker 和 Compose v2；运行不拉取远端镜像。
默认端口 3330，`PLANNER_PORT`、`PLANNER_BIND_ADDRESS` 可调整；具体步骤见
[包内使用说明](tools/docker/QUICKSTART.md)。

维护者使用 [打包工具](tools/docker/README.md)，将已校验成品通过命名构建上下文加入
`Dockerfile.dataset`。正式包应从干净的已提交源码构建，实际 revision、平台、镜像 ID 和数据 checksum
记录在 `release.json`。数据在镜像内，不能用空数据卷覆盖它。外置数据挂载方式保留在 `docker-compose.source.yml`。

本轮本机验收成品位于 `scratch/rebuilt-bilingual-verified/gtnh/`：290,564 条配方、69,496 个资源、
108,566 张图标，60,879 个资源有精确英文名称字段。其余多数原名已是英文，12 条含中文的资源因歧义
或无精确匹配保留原名。完整配方对上一版验收数据的 ID 和非展示内容差异均为 0。
这份数据与下面记录的 NAS 旧包不同；本机打包、提交或推送均不代表 NAS 已升级。

## 既有 NAS 部署记录（升级前核实）

以下为旧的外置数据部署记录，不能据此推断当前容器状态。在线发布镜像部署按上文执行；
从旧配置迁移前保留原 Compose、镜像及挂载目录，确认新配置不再挂载外置数据，迁移不删除旧数据。

- NAS（群晖）Docker 容器：镜像 `gtnh-planner:local`，容器名 `gtnh-planner`，
  端口 `3330:3000`，`restart: unless-stopped`。
- 数据集以 volume 挂载进容器 `/app/public/datasets`，更新数据只换文件并重启容器，不重打镜像。
- 访问走 Tailscale 直连 `http://nas:3330`（Cloudflare 公网入口已于 2026-12-03 拆除，太卡）。
  朋友访问由 Tailscale ACL 单独放行 `group:public → tag:nas:3330`。
- 本机（Deck）源码开发时：把资源包解压到 `public/datasets/`，运行 `npm run dev`；
  源码容器使用 `docker compose -f docker-compose.source.yml up -d --build`。

## 历史资源包（不进 git）

- 内容：`datasets/gtnh/local-2.9.2/`（287,991 条配方、69,428 个资源、108,116 个图标）+
  `datasets/gtnh/datasets.manifest.json`，约 390 MB（tar 约 495 MB）。
- 存放：Deck `~/dev/gtnh-platform/gtnh-planner-data/gtnh-dataset-local-2.9.2.tar`；NAS 生产目录
  `/volume3/docker/gtnh-planner/datasets/`；原始加工母本在 KA-26
  `C:\Users\i\gtnh-factory-flow\public\datasets\`。
- `.gitignore` 已排除 `public/datasets/`。

## 数据集再生管线（tools/local/）

数据源为真实 GTNH 中文客户端的 oracle 导出 JSON 与渲染图标目录。
JVM 参数为 `-Dgtnh.oracle.autorun=true -Dgtnh.oracle.renderIcons=true`。
原始导出保持只读，输出必须是一个尚不存在的新目录。
以下示例路径是使用者需要准备的输入、输出，不代表 NAS 上已存在：

```bash
node tools/local/build-dataset.mjs \
  --oracle /data/original/oracle.json \
  --rendered-icons /data/original/rendered-icons \
  --output-root /data/rebuilt/gtnh \
  --version local-2.9.2 --label 2.9.2
```

Windows PowerShell 可使用同等参数包装：

```powershell
./tools/local/build-dataset3.ps1 `
  -OraclePath C:\data\original\oracle.json `
  -RenderedIconsPath C:\data\original\rendered-icons `
  -OutputRoot C:\data\rebuilt\gtnh
```

流程为标准化 → 清理空白图标 → 建临时索引 → 修正流体 alpha → 统一图标命名 →
重建最终索引和分片 → gzip → 完整校验 → manifest → staging 改名。
`runtimeCalculation` 与未知字段均保留。默认子进程 Node 堆上限 8 GiB，需留足物理内存和磁盘空间；
保留完整计算数据后，正文体积显著大于旧资源包。

支持从已标准化正文重建：将 `--oracle` 换为 `--dataset`，正文的版本标识必须与参数一致。
已有 `GTNH_ENGLISH_METADATA_PATH` 会传给标准化步骤，也可使用 `--english-metadata` 显式指定。
英文补充必须来自同实例、同游戏及模组集合，只补名称。导出工具差异须核实后用
`--english-allowed-mod-differences` 逐项声明；本轮唯一例外为 `RecEx`，不能将此参数当作通用绕过。
失败保留 staging 并报告路径；未通过验证不会生成最终输出，既有数据集不会被覆盖。

单独验证和打包：

```bash
node tools/local/validate-dataset.mjs /data/rebuilt/gtnh/local-2.9.2
node tools/local/pack-dataset.mjs /data/rebuilt/gtnh /data/rebuilt/gtnh-dataset.tar
```

归档根目录为 `gtnh/`；解压时放在 `public/datasets/` 下即可。
打包前会验证每个版本及 manifest checksum，完成后原子替换目标归档。
`reformat-strip.mjs` 保留旧命令入口，但现在是无损转写，不再剥离计算字段。
`fix-deep.cjs` 与 `fix-map-icons.cjs` 用于已有成品修图并同步 manifest；
已有成品缺少的计算字段、乱码和机器身份仍需从原始导出重建，不能靠修图恢复。

旧资源包的 287,991 条配方、69,428 个资源与 108,116 个图标是历史统计，
不能用于判断新导出的完整性。旧包有 16 条配方和 2 个资源出现加工后的替换字符；
原始导出无此问题。实际重建结果以校验报告为准。

oracle 没有导出的 NEI 背景使用通用背景；未解析的素材提示使用运行时回退图标。
部署新代码不会自动替换 NAS 的数据挂载。NAS 数据替换、容器重建及上线属于独立维护步骤，
应先核实准确路径、备份与回滚，再按用户批准的命令执行。
