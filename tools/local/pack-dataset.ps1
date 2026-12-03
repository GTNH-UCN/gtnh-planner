$ErrorActionPreference = 'Stop'
$gtnh = "$env:USERPROFILE\gtnh-factory-flow\public\datasets\gtnh"
# spot-check Chinese names inside resource-index.json.gz
$node = @'
const fs=require("fs"),z=require("zlib");
const data=z.gunzipSync(fs.readFileSync(process.argv[2])).toString("utf8");
for (const term of ["不锈钢板","锻造锤","钢板"]) {
  const i=data.indexOf(term);
  console.log(term, i>=0 ? "FOUND @"+i : "MISSING");
}
const m=data.match(/"name":"不锈钢板"/);
console.log("exact name match:", !!m);
'@
Set-Content -LiteralPath "$env:USERPROFILE\spotcheck.mjs" -Value $node -Encoding UTF8
node "$env:USERPROFILE\spotcheck.mjs" "$gtnh\local-2.9.2\resource-index.json.gz"
"--- python check ---"
$py = Get-Command python -ErrorAction SilentlyContinue
if ($py) { "python: " + $py.Source } else { "python: NONE" }
"--- packing tar ---"
$tar = "$env:USERPROFILE\gtnh-dataset.tar"
if (Test-Path $tar) { Remove-Item $tar -Force }
tar -cf $tar -C "$env:USERPROFILE\gtnh-factory-flow\public\datasets" gtnh
Get-Item $tar | Select-Object Length
(Get-FileHash $tar -Algorithm SHA256).Hash
