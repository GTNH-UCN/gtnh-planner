// Deep-fix stale /textures/rendered/ iconPaths across a built dataset dir.
// Resolves each stale path through the resource index (kind:id -> finalized
// textures/icons path); unresolvable paths are dropped so runtime fallback
// applies. Usage: node fix-deep.cjs <datasetVersionDir>
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const readline = require("readline");

const dir = process.argv[2];
let fixed = 0, dropped = 0;

function loadGzJson(file) {
  return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString("utf8"));
}
function saveGzJson(file, obj) {
  fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(obj), { level: 6 }));
}

const byKey = new Map();
{
  const ri = loadGzJson(path.join(dir, "resource-index.json.gz"));
  for (const r of ri.resources || []) {
    if (r.iconPath) byKey.set(`${r.kind}:${r.id}`, r.iconPath);
  }
}
console.log("byKey entries:", byKey.size);

function walk(node) {
  if (Array.isArray(node)) {
    for (const v of node) walk(v);
    return;
  }
  if (node && typeof node === "object") {
    const p = node.iconPath;
    if (typeof p === "string" && p.includes("/textures/rendered/")) {
      const hit = byKey.get(`${node.kind}:${node.id}`);
      if (hit) { node.iconPath = hit; fixed++; }
      else { delete node.iconPath; dropped++; }
    }
    for (const k of Object.keys(node)) walk(node[k]);
  }
}

async function fixBigFile(file) {
  const tmp = file + ".tmp";
  const input = fs.createReadStream(file).pipe(zlib.createGunzip()).setEncoding("utf8");
  const out = zlib.createGzip({ level: 6 });
  out.pipe(fs.createWriteStream(tmp));
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  let buf = null, bufComma = false;
  const flush = () => {
    if (buf === null) return;
    let obj;
    try { obj = JSON.parse(buf); } catch { out.write(buf + (bufComma ? "," : "") + "\n"); buf = null; return; }
    walk(obj);
    out.write(JSON.stringify(obj) + (bufComma ? "," : "") + "\n");
    buf = null;
  };
  for await (const line of rl) {
    if (buf === null && !line.includes("/textures/rendered/")) {
      out.write(line + "\n");
      continue;
    }
    const comma = /,\s*$/.test(line);
    const piece = comma ? line.replace(/,\s*$/, "") : line;
    buf = buf === null ? piece : buf + "\n" + piece;
    bufComma = comma;
    try { JSON.parse(buf); flush(); } catch { /* keep accumulating */ }
  }
  flush();
  await new Promise((res) => out.end(res));
  fs.renameSync(tmp, file);
  console.log("big file done:", path.basename(file), "fixed:", fixed, "dropped:", dropped);
}

(async () => {
  await fixBigFile(path.join(dir, "recipes.json.gz"));
  for (const name of ["recipe-index.json.gz", "recipe-lookup-index.json.gz", "resource-index.json.gz"]) {
    const f = path.join(dir, name);
    if (!fs.existsSync(f)) continue;
    const obj = loadGzJson(f);
    const before = fixed + dropped;
    walk(obj);
    saveGzJson(f, obj);
    console.log(name, "changes:", fixed + dropped - before);
  }
  const shardDir = path.join(dir, "recipes-shards");
  if (fs.existsSync(shardDir)) {
    let n = 0;
    for (const name of fs.readdirSync(shardDir)) {
      if (!name.endsWith(".gz")) continue;
      const f = path.join(shardDir, name);
      const obj = loadGzJson(f);
      walk(obj);
      saveGzJson(f, obj);
      n++;
    }
    console.log("shards processed:", n);
  }
  console.log("TOTAL fixed:", fixed, "dropped:", dropped);
})().catch((e) => { console.error(e); process.exit(1); });
