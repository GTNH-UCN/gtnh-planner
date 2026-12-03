$ErrorActionPreference = 'Stop'
$env:NODE_OPTIONS = '--max-old-space-size=8192'
$env:GTNH_DATASET_VERSION_ID = 'local-2.9.2'
$env:GTNH_DATASET_VERSION_LABEL = '2.9.2'

$repo = "$env:USERPROFILE\gtnh-factory-flow"
$scripts = "$repo\tools\dataset-pipeline\scripts"
$work = "$env:USERPROFILE\gtnh-planner-build"
$mc = "D:\Game\PrismMinecraft\instances\GT New Horizon\.minecraft"
$oracle = "$mc\GTNH-Calc-Oracle\gtnh-oracle-20261203-105337627.json"
$outDir = "$repo\public\datasets\gtnh\local-2.9.2"
$recipes = "$outDir\recipes.json"
$stripped = "$work\recipes-stripped.json"
$env:GTNH_RENDERED_ICON_DIR = "$mc\GTNH-Calc-Oracle-Rendered-Icons"

function Step($name, $cmd) {
  Write-Host "=== STEP $name $(Get-Date -Format HH:mm:ss)"
  Invoke-Expression $cmd
  if ($LASTEXITCODE -ne 0) { throw "step $name failed with $LASTEXITCODE" }
}

Step 'normalize' "node `"$scripts\normalize-oracle-export.mjs`" `"$oracle`" `"$recipes`""
Step 'reformat' "node `"$work\reformat-strip.mjs`" `"$recipes`" `"$stripped`""
Step 'prune-blank' "node `"$scripts\prune-blank-rendered-icons.mjs`" `"$stripped`" `"$outDir\textures\rendered`""
Step 'finalize-icons' "node `"$scripts\finalize-rendered-icons.mjs`" `"$stripped`" `"$outDir`""
Step 'resource-index' "node `"$scripts\build-resource-index.mjs`" `"$stripped`""
Step 'recipe-index' "node `"$scripts\build-recipe-index.mjs`" `"$stripped`" `"$outDir`""
Step 'fluid-alpha' "node `"$scripts\normalize-fluid-icon-alpha.mjs`" `"$outDir`" --rename"
Step 'gzip' "node -e `"const fs=require('fs'),z=require('zlib');fs.createReadStream(process.argv[1]).pipe(z.createGzip({level:6})).pipe(fs.createWriteStream(process.argv[2]))`" `"$stripped`" `"$outDir\recipes.json.gz`""
Remove-Item -LiteralPath $recipes -Force
$env:GTNH_DATASETS_ROOT = "$repo\public\datasets\gtnh"
Step 'manifest' "node `"$scripts\rebuild-manifest.mjs`""
Write-Host "=== ALL DONE $(Get-Date -Format HH:mm:ss)"
Get-ChildItem -LiteralPath $outDir | Select-Object Name, Length
"rendered icons: " + (Get-ChildItem -LiteralPath "$outDir\textures\rendered" -File | Measure-Object).Count
