# 内置数据的 Docker 离线包

直接部署已发布镜像请使用根目录 [docker-compose.yml](../../docker-compose.yml)，
在线部署和国内 1ms 地址见 [部署说明](../../DEPLOYMENT.md#docker-镜像部署)。
[README](../../README.md#docker-部署推荐) 内含完整 Compose 及两段本机部署提示词，可直接复制使用；
[Docker Hub 描述](DOCKERHUB.md) 可粘贴到镜像仓库 Overview。

以下用于制作可下载、离线导入的完整发布包。根目录 Compose 与本目录生成的 `compose.yaml`
均使用镜像内数据，不添加数据挂载；需要源码构建及外置数据时使用
[docker-compose.source.yml](../../docker-compose.source.yml)。

先准备已完成标准化、索引、图标整理和 manifest 的 `gtnh/` 目录，然后运行：

```bash
node tools/docker/package-release.mjs \
  --dataset-root scratch/rebuilt-bilingual-verified/gtnh \
  --output scratch/releases/gtnh-planner \
  --image gtnh-planner:local-2.9.2
```

参数路径以当前目录为准。输出目录必须不存在，不能位于输入数据目录内。镜像必须使用显式本地标签。
需要 Node.js、可用的 Docker daemon 和支持命名构建上下文的 BuildKit；首次应用构建需要下载基础镜像和 npm 依赖，
应使用当前机器已配置的代理。没有推送、远程部署或 Docker 清理步骤。

脚本先筛选复制消费成品，再校验正文、分片、图标、manifest 路径与 checksum。
原始 oracle、凭据和日志不进入数据上下文。数据快照、Docker 构建缓存和输出镜像都会占用磁盘，
应为数据及镜像的多个副本预留空间；失败保留 staging，并报告其准确路径。

同时内置原版和 Modernity 时，给上述命令追加 `--texture-pack <图包目录>` 并传入一份主数据。
图包须与主数据的版本和校验值匹配。应用仍只读取一份配方、索引及分片，图包放在独立的
`texture-packs/` 目录供设置切换时读取。`release.json` 会记录图包版本、图片数和大小。
生成方式见[本地数据工具说明](../local/README.md#生成-modernity-增量图包)。

构建顺序是根目录 `Dockerfile` → `<指定镜像>-application`，再用 `Dockerfile.dataset` 加入校验后的成品。
两个镜像标签都保留在本地；只导出最终标签。发布目录包括：

- `image.tar.gz`：`docker save` 流式压缩的完整应用和数据镜像。
- `compose.yaml`、`deploy.sh`、`deploy.ps1`：离线加载与启动入口。
- `README.md`：接收者的中文操作说明。
- `release.json`：实际平台、镜像 ID、源码 revision、工作区是否有改动和数据来源。
- `image-reference.txt`：部署脚本用来核对实际导入的镜像 ID。

正式包应在目标代码提交后重新打包，确认 `sourceDirty` 为 `false`。
本机实际构建的平台写入 `release.json`；此脚本不执行交叉构建。
Windows 接收者使用 Docker 的 Linux 容器模式。普通单机功能不需要账号、社区或 live 后端。

如需单个下载文件，将发布目录打为普通 tar，避免再次压缩已压缩的镜像：

```bash
tar -cf scratch/releases/gtnh-planner-offline.tar -C scratch/releases gtnh-planner
```

接收者执行 `tar -xf gtnh-planner-offline.tar`，再按包内 README 一键启动。
部署到服务器仍须遵守目标主机的审批与备份约定；打包完成不表示服务器已更新。

验证脚本：

```bash
node --check tools/docker/package-release.mjs
sh -n tools/docker/deploy.sh
npx vitest run tools/docker/package-release.test.mjs
```

单元测试用小型双语数据和替代 Docker 调用验证边界，不构建真实镜像。
最终发布还需实际构建、`docker load`、Compose 就绪及浏览器搜索、刷新恢复验证。
