[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$DatasetRoot,
  [Parameter(Mandatory = $true)][string]$ArchivePath
)
$ErrorActionPreference = 'Stop'
# 先验证正文、分片、图标与 manifest，成功打包后才替换目标归档。
& node (Join-Path $PSScriptRoot 'pack-dataset.mjs') $DatasetRoot $ArchivePath
if ($LASTEXITCODE -ne 0) { throw "Dataset packaging failed with exit code $LASTEXITCODE" }
