// Rewrite stale /textures/rendered/ icon paths in recipeMapIcons and
// machineHandlerIcons to the finalized textures/icons path of the same
// resource (looked up in the resources array). Unresolvable paths are
// dropped so the app falls back to the indexed resource at runtime.
const fs = require("fs"), z = require("zlib"), path = require("path");
const base = process.argv[2];
const file = path.join(base, "resource-index.json.gz");
const d = JSON.parse(z.gunzipSync(fs.readFileSync(file)).toString("utf8"));
const byKey = new Map();
for (const r of d.resources || []) if (r.iconPath) byKey.set(`${r.kind}:${r.id}`, r.iconPath);
let fixed = 0, dropped = 0;
function fixTarget(t) {
  if (!t || typeof t !== "object") return;
  const p = t.iconPath;
  if (typeof p === "string" && p.includes("/textures/rendered/")) {
    const hit = byKey.get(`${t.kind}:${t.id}`);
    if (hit) { t.iconPath = hit; fixed++; }
    else { delete t.iconPath; dropped++; }
  }
}
for (const e of d.recipeMapIcons || []) fixTarget(e && e.resource);
for (const e of d.machineHandlerIcons || []) { fixTarget(e); fixTarget(e && e.resource); }
let remaining = 0;
for (const e of [...(d.recipeMapIcons || []), ...(d.machineHandlerIcons || [])]) {
  const s = JSON.stringify(e);
  if (s.includes("/textures/rendered/")) remaining++;
}
fs.writeFileSync(file, z.gzipSync(JSON.stringify(d), { level: 6 }));
console.log("fixed:", fixed, "dropped:", dropped, "entries still referencing rendered:", remaining);
