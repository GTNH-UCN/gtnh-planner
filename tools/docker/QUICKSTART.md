# 离线运行 GTNH Planner

本包包含应用镜像和配方、索引、图标。目标机器需要已安装且正在运行的 Docker 与 Docker Compose v2，
不需要 Node.js、源码或另行下载数据。镜像系统和架构见 `release.json`，必须与目标机器匹配；Windows 使用 Linux 容器。

解压整个发布包后，在发布包目录执行一条命令：

```bash
sh ./deploy.sh
```

Windows PowerShell：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\deploy.ps1
```

脚本导入本地镜像并启动 Compose，不拉取远端镜像。默认访问 `http://localhost:3330`，
其他设备使用服务器 IP 的 3330 端口。首次启动会预热配方索引，脚本等待服务就绪，最多等待 10 分钟。
默认监听所有网络接口；仅本机使用时，将 `PLANNER_BIND_ADDRESS` 设为 `127.0.0.1`。
端口冲突时，可在 Bash 中使用 `PLANNER_PORT=3331 sh ./deploy.sh`；PowerShell 中先设置 `$env:PLANNER_PORT='3331'`。

设计保存在访问者浏览器对应站点的 IndexedDB，重要设计请导出备份。更换主机名、协议或端口后，
请在原地址导出设计，再到新地址导入。本包仅运行 Next.js；账号、社区及实时协作需要另行配置后端。
数据已经在镜像中，不能再挂载空目录到 `/app/public/datasets`，否则会遮住内置数据。

查看状态及日志：

```bash
docker compose -p gtnh-planner-bundled -f compose.yaml ps
docker compose -p gtnh-planner-bundled -f compose.yaml logs --tail 100
```

停止服务使用 `docker compose -p gtnh-planner-bundled -f compose.yaml stop`。
重复运行部署脚本会更新同一 Compose 项目；现有服务占用 3330 时先选择其他端口。
更换镜像前保留旧发布包与导出的设计；退回旧包时执行旧包脚本。旧代码不一定支持新格式的设计。
本脚本不会部署数据库、配置公网入口或备份服务器。服务器上的首次部署、升级和停止需先按管理约定审批。
