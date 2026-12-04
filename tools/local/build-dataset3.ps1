[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$OraclePath,
  [Parameter(Mandatory = $true)][string]$RenderedIconsPath,
  [Parameter(Mandatory = $true)][string]$OutputRoot,
  [string]$DatasetVersionId = 'local-2.9.2',
  [string]$DatasetVersionLabel = '2.9.2',
  [string]$EnglishMetadataPath,
  [string]$EnglishAllowedModDifferences
)
$ErrorActionPreference = 'Stop'
# 输出必须是不存在的新目录，实际构建在旁边的 staging 中完成。
$arguments = @(
  (Join-Path $PSScriptRoot 'build-dataset.mjs'),
  '--oracle', $OraclePath,
  '--rendered-icons', $RenderedIconsPath,
  '--output-root', $OutputRoot,
  '--version', $DatasetVersionId,
  '--label', $DatasetVersionLabel
)
if ($EnglishMetadataPath) { $arguments += @('--english-metadata', $EnglishMetadataPath) }
if ($EnglishAllowedModDifferences) { $arguments += @('--english-allowed-mod-differences', $EnglishAllowedModDifferences) }
& node @arguments
if ($LASTEXITCODE -ne 0) { throw "Dataset build failed with exit code $LASTEXITCODE" }
