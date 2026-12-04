$ErrorActionPreference = 'Stop'
& docker compose version
if ($LASTEXITCODE -ne 0) { throw '需要 Docker Compose v2。' }
& docker load --input (Join-Path $PSScriptRoot 'image.tar.gz')
if ($LASTEXITCODE -ne 0) { throw '导入 Docker 镜像失败。' }
$imageReference = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'image-reference.txt') -Encoding UTF8 -Raw).Trim().Split(' ')
$actualImageId = & docker image inspect --format '{{.Id}}' $imageReference[0]
if ($LASTEXITCODE -ne 0 -or $actualImageId -ne $imageReference[1]) { throw '镜像身份不符，停止启动。' }
& docker compose --project-name gtnh-planner-bundled --file (Join-Path $PSScriptRoot 'compose.yaml') up -d --pull never --wait --wait-timeout 600
if ($LASTEXITCODE -ne 0) { throw '启动失败，请检查端口占用和容器日志。' }
Write-Host '已启动。默认地址：http://localhost:3330'
