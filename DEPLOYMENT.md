# 自托管与中文数据集说明

本仓库是 GTNH Planner / Factory Flow（上游 jackwrichards/gtnh-factory-flow，v4.7.0）的自托管分支，
为 GTNH 2.9.2 中文客户端数据做二次开发。数据集**不进 git**（见下文「资源包」）。

开发环境、模块入口和验证方式见 [二次开发指南](docs/DEVELOPMENT.md)。本文的主机、路径、
资源数量与访问方式为已有环境记录，本次文档整理未远程核验生产状态；操作前需在目标机器确认。
仓库中的 Compose 仅启动 Next.js，不包含数据库或 live 服务。

## 本地改动（相对上游）

- 默认简体中文界面，可在设置中切换英文；名称来自真实导出，不推断缺失的英文翻译。
- 中英文、别名、全拼、首字母及错拼检索，候选与评分共用同一索引。
- 机器家族按注册身份和导出来源匹配，恢复中文数据中丢失的机器与等级，并保留旧标识兼容。
- 无损、参数化的数据重建和校验工具；保留计算字段，修复 UTF-8 与深层图标引用问题。
- Docker 自托管配置。实现边界和英文数据补充方式见 [中文化与数据修复](docs/localization-and-dataset.md)。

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
