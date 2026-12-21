import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { computeHighsAssetVersion, exportR2Assets } from "./export-r2-assets.mjs";

const tempDirs = [];

function makeTempDir() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "gtnh-r2-export-"));
  tempDirs.push(dir);
  return dir;
}

function writeFile(root, rel, content) {
  const full = path.join(root, rel);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, content);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

it("导出的 HiGHS、音效包、public 媒体与 _next/static 符合白名单与哈希契约", async () => {
  const work = makeTempDir();
  const planner = path.join(work, "planner");
  const nextStatic = path.join(work, "next-static");
  const output = path.join(work, "out");

  // 复用真实的音效打包脚本，确保与运行时算法一致。
  mkdirSync(path.join(planner, "src/lib/sound"), { recursive: true });
  copyFileSync(
    path.join(process.cwd(), "src/lib/sound/pack-source.mjs"),
    path.join(planner, "src/lib/sound/pack-source.mjs"),
  );

  writeFile(planner, "node_modules/highs/build/highs.js", "var Module = {};");
  writeFile(planner, "node_modules/highs/build/highs.wasm", Buffer.from([0x00, 0x61, 0x73, 0x6d]));
  writeFile(planner, "public/sounds/ui/click1.ogg", Buffer.from("ogg-bytes-1"));
  writeFile(planner, "public/power-art/ebf.png", Buffer.from("png-ebf"));
  writeFile(planner, "public/announce/trailer.mp4", Buffer.from("mp4-bytes"));
  writeFile(planner, "public/announce/trailer.jpg", Buffer.from("jpg-bytes"));
  writeFile(planner, "public/nei/thaumcraft/aspects/ignis.png", Buffer.from("ignis"));
  writeFile(planner, "public/mode-art/build.webp", Buffer.from("webp"));
  // 以下文件必须被排除，不得进入导出清单。
  writeFile(planner, "public/datasets/gtnh/datasets.manifest.json", "{}");
  writeFile(planner, "public/highs.js", "stale");
  writeFile(planner, "public/power-art/notes.txt", "ignore");

  writeFile(nextStatic, "chunks/main.js", "console.log('ok');");
  writeFile(nextStatic, "media/font.ttf", Buffer.from("font-bytes"));
  writeFile(nextStatic, "chunks/main.js.map", "{}");

  const manifest = await exportR2Assets({
    outputDir: output,
    plannerRoot: planner,
    nextStaticDir: nextStatic,
  });

  const expectedHighs = computeHighsAssetVersion(path.join(planner, "node_modules/highs/build"));
  expect(manifest.highsVersion).toBe(expectedHighs.version);
  expect(manifest.includesNextStatic).toBe(true);

  const keys = manifest.files.map((f) => f.r2Key);
  expect(keys).toContain(`highs/assets/${expectedHighs.version}/highs.js`);
  expect(keys).toContain(`highs/assets/${expectedHighs.version}/highs.wasm`);
  expect(keys).toContain(`sounds/${manifest.soundPackVersion}/pack.json`);
  expect(keys).toContain("public/power-art/ebf.png");
  expect(keys).toContain("public/announce/trailer.mp4");
  expect(keys).toContain("public/announce/trailer.jpg");
  expect(keys).toContain("public/nei/thaumcraft/aspects/ignis.png");
  expect(keys).toContain("public/mode-art/build.webp");
  expect(keys).toContain("_next/static/chunks/main.js");
  expect(keys).toContain("_next/static/media/font.ttf");

  // 确认敏感/动态/sourcemap/原始 OGG 均未导出。
  expect(keys.some((k) => k.includes("datasets"))).toBe(false);
  expect(keys.some((k) => k.endsWith(".ogg"))).toBe(false);
  expect(keys.some((k) => k.endsWith(".map"))).toBe(false);
  expect(keys.some((k) => k.endsWith(".txt"))).toBe(false);

  const packEntry = manifest.files.find((f) => f.r2Key === `sounds/${manifest.soundPackVersion}/pack.json`);
  const packBytes = readFileSync(path.join(output, packEntry.relativePath));
  expect(createHash("md5").update(packBytes).digest("hex")).toBe(packEntry.md5);
  expect(JSON.parse(packBytes.toString("utf8")).sounds["ui.click:1"]).toBe(
    Buffer.from("ogg-bytes-1").toString("base64"),
  );

  // 拒绝覆盖已存在的输出目录，以及落在源码/资源目录或与 nextStaticDir 重叠的路径。
  await expect(
    exportR2Assets({ outputDir: output, plannerRoot: planner, nextStaticDir: nextStatic }),
  ).rejects.toThrow(/already exists/i);
  await expect(
    exportR2Assets({ outputDir: path.join(planner, "public", "out"), plannerRoot: planner }),
  ).rejects.toThrow(/must not reside inside public/i);
  await expect(
    exportR2Assets({ outputDir: path.join(nextStatic, "out"), plannerRoot: planner, nextStaticDir: nextStatic }),
  ).rejects.toThrow(/overlap nextStaticDir/i);
  const linkToPublic = path.join(work, "link-to-public");
  symlinkSync(path.join(planner, "public"), linkToPublic);
  await expect(
    exportR2Assets({ outputDir: path.join(linkToPublic, "out"), plannerRoot: planner }),
  ).rejects.toThrow(/must not reside inside public/i);
  expect(existsSync(path.join(output, "r2-assets-manifest.json"))).toBe(true);
});
