# 文档索引

准备二次开发时，先读 [开发指南](DEVELOPMENT.md)，再按涉及的模块阅读
[AGENTS.md](../AGENTS.md) 指向的区域 `CLAUDE.md`。本索引用于导航，不替代源码和测试。

## 入门与运行

| 文档 | 用途与适用范围 |
| --- | --- |
| [项目首页](../README.md) | 本分支定位与最短启动路径 |
| [二次开发指南](DEVELOPMENT.md) | 环境、模块入口、数据流、兼容约束和验证方式 |
| [自托管与中文数据集](../DEPLOYMENT.md) | 本分支 Docker 配置、资源包位置、中文数据加工记录 |
| [中文化与数据修复](localization-and-dataset.md) | 语言字段、机器身份、旧加工缺陷与英文导出补充 |
| [浏览器缓存与音效](browser-cache-and-sounds.md) | 内容版本缓存、更新边界、OGG 下载弹窗及浏览器验收 |
| [内置数据的离线 Docker 包](../tools/docker/README.md) | 成品校验、镜像制作与离线一键启动 |
| [本机 Docker 部署](../README.md#docker-部署推荐) | 完整 Compose 文本及两段可复制给 agent 的纯文本部署提示词 |
| [Docker Hub 描述](../tools/docker/DOCKERHUB.md) | 可直接粘贴到镜像仓库 Overview 的使用说明 |
| [浏览器图标检查](../tools/browser-tests/README.md) | Chromium / Firefox 图标布局验证 |

## 功能和计算规则

| 文档 | 内容 |
| --- | --- |
| [求解方程](solver-equations.md) | 物料守恒与旧 Build / Solve / Pool 数学背景；当前模式入口见开发指南 |
| [Up to](up-to.md) | 机器数量约束及读数语义 |
| [Buffer drawers](buffer-drawers.md) | 中间缓冲抽屉的求解与表现规则 |
| [Hatch supply](hatch-supply.md) | 能源仓供电规则 |
| [Groups](groups.md) | 分组设计说明 |
| [Power planner math](power-planner-math.md) | 发电计算工作簿的解读 |
| [Annotations](annotations.md)、[使用说明](annotations-howto.md) | 画布标注设计与使用 |
| [跨仓库功能](cross-repo-features.md)、[Up to 移植](up-to-mod-port.md) | 网站与 Java 模组的模型、求解及交换格式对应关系 |

功能设计文档含历史方案或原环境操作记录。确认当前行为时，同时核对相关区域规则、实际调用路径和测试，
不要仅根据旧模式代码仍存在就认定该模式仍向用户开放。

## 后端与上游历史资料

| 文档 | 使用注意 |
| --- | --- |
| [实时协作协议](live.md) | live 服务与客户端协议；实现入口为 `src/live/`、`src/lib/live/` 和 `src/store/live-session.ts` |
| [live rollout](live-rollout.md) | 上游部署流程记录，主机和仓库外命令不能直接套用于本分支 |
| [Community](COMMUNITY.md) | 社区架构与 Supabase 配置背景；匿名投票及限流描述已过时，当前规则见 [服务端说明](../src/lib/server/CLAUDE.md) 和 API 源码 |
| [数据集流水线说明](../tools/dataset-pipeline/CLAUDE.md) | 导出、标准化、索引和素材规则；其中 WSL、DigitalOcean 及仓库外脚本属于上游环境 |
| [历史发布记录](releases/3.1.4.md) | 特定版本记录，不代表当前版本功能全集 |

上游站点是 [gtnhplanner.com](https://gtnhplanner.com)。本仓库自托管服务的地址和状态
不能由上游记录推断；运行状态需在具体主机上单独验证。
