import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

// The solve worker's public/ fallback needs highs.js and highs.wasm next to
// each other; this puts both where Next serves them. Runs as predev and
// prebuild so neither a dev checkout nor a deploy clone can forget it, and
// the file itself stays out of git.
mkdirSync("public", { recursive: true });
for (const file of ["highs.wasm", "highs.js"]) {
  const source = path.join("node_modules", "highs", "build", file);
  const target = path.join("public", file);
  if (!existsSync(source)) {
    console.error(`${source} not found; run npm install first.`);
    process.exit(1);
  }
  // 升级后的文件可能大小相同，备用副本必须与当前包的内容一致。
  if (!existsSync(target) || !readFileSync(target).equals(readFileSync(source))) {
    copyFileSync(source, target);
    console.log(`copied ${source} -> ${target}`);
  }
}
