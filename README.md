# GTNH Planner / Factory Flow

GregTech: New Horizons 的生产链规划器。本仓库是
[jackwrichards/gtnh-factory-flow](https://github.com/jackwrichards/gtnh-factory-flow)
的自托管分支，提供简体中文界面、中英文及拼音搜索、Docker 配置和 GTNH 2.9.2 数据集重建工具。
[gtnhplanner.com](https://gtnhplanner.com) 是上游站点。

应用从真实游戏导出的数据中搜索配方，将机器、抽屉和连线组成生产链，计算产能、机器数、
功率和物料流。当前编辑器统一使用 plan 模式；旧 Build / Solve / Pool 计划在打开时转换，
相关代码保留用于兼容。设计保存在浏览器 IndexedDB，可导入导出和通过链接分享；
账号、社区和实时协作需要相应后端。

## 本地启动

已经取得内置数据的离线发布包时，解压后执行 `sh ./deploy.sh`；Windows 使用包内的
`deploy.ps1`。只需 Docker 与 Compose v2，默认端口 3330，无需 Node.js 或另下数据。
制作发布包、端口调整和升级说明见 [离线 Docker 包](tools/docker/README.md)。
源码开发仍按下列步骤运行。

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
- [协作规则](AGENTS.md)：修改模块前继续阅读对应区域的 `CLAUDE.md`。

技术栈为 Next.js App Router、React、TypeScript strict、Tailwind、React Flow、Zustand、
Zod 和 Vitest。`src/lib/solver/plan/` 是当前求解核心，`tools/dataset-pipeline/`
负责游戏导出与标准化，`tools/local/` 保存本分支的本机加工脚本。

## 许可与来源

代码使用 MIT 许可。生成的数据集及其配套图标不随 Git 分发；`public/nei/` 中包含应用自带的模组界面素材，
其权利归各自所有者。GTNH、Minecraft 及相关模组的许可仍以各自项目为准。本项目经由 jackwrichards 的版本继承自
[Samiracle64/gtnh-factory-flow](https://github.com/Samiracle64/gtnh-factory-flow)，
原作版权保留于 [LICENSE](LICENSE)。
