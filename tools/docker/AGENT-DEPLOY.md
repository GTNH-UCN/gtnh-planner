请在【目标主机】的【部署目录绝对路径】部署 GTNH Planner，默认端口 3330。先阅读项目 [README](https://github.com/GTNH-UCN/gtnh-planner)、[部署说明](https://github.com/GTNH-UCN/gtnh-planner/blob/main/DEPLOYMENT.md) 和 [Compose 配置](https://github.com/GTNH-UCN/gtnh-planner/blob/main/docker-compose.yml)，再检查目标机器的 Docker、Compose、CPU 架构、目录和端口。使用文档中的已发布镜像，国内下载直接将镜像地址替换成 `docker.1ms.run/ruikoto/gtnh-planner:2.9.2-bilingual-9dce6298`，不另挂数据目录。

按照目标机器的 AGENTS.md 和维护审批约定完成部署，不覆盖已有配置或影响其他服务；遇到冲突先说明。启动后检查容器健康、版本接口和数据清单，并验证页面搜索、图标、求解及刷新保存；无法完成的验收如实报告。最后给出访问地址、实际部署路径、镜像版本和常用维护命令。
