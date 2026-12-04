import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("public 备用文件与包内容一致，同大小更新也复制", () => {
  const root = mkdtempSync(path.join(tmpdir(), "gtnh-highs-copy-"));
  try {
    const source = path.join(root, "node_modules", "highs", "build");
    mkdirSync(source, { recursive: true });
    for (const file of ["highs.js", "highs.wasm"]) writeFileSync(path.join(source, file), "version1", "utf8");
    const run = () => execFileSync(process.execPath, [path.resolve("tools/copy-highs-wasm.mjs")], { cwd: root });
    run();
    for (const file of ["highs.js", "highs.wasm"]) {
      expect(readFileSync(path.join(root, "public", file), "utf8")).toBe("version1");
      writeFileSync(path.join(source, file), "version2", "utf8");
    }
    run();
    for (const file of ["highs.js", "highs.wasm"]) expect(readFileSync(path.join(root, "public", file), "utf8")).toBe("version2");
  } finally {
    rmSync(root, { recursive: true });
  }
});
