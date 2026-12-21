#!/usr/bin/env node
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const IMMUTABLE_CACHE = "private, max-age=31536000, immutable";
const MEDIA_CACHE = "private, max-age=86400";

const NEXT_STATIC_CONTENT_TYPES = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
};

const PUBLIC_MEDIA_RULES = [
  {
    subdir: "power-art",
    recursive: false,
    contentTypeFor: (rel) => (rel.endsWith(".png") ? "image/png" : null),
  },
  {
    subdir: "announce",
    recursive: false,
    contentTypeFor: (rel) => {
      if (rel.endsWith(".mp4")) return "video/mp4";
      if (rel.endsWith(".jpg")) return "image/jpeg";
      return null;
    },
  },
  {
    subdir: "nei",
    recursive: true,
    contentTypeFor: (rel) => (rel.endsWith(".png") ? "image/png" : null),
  },
  {
    subdir: "mode-art",
    recursive: false,
    contentTypeFor: (rel) => (rel.endsWith(".webp") ? "image/webp" : null),
  },
];

function digestBytes(bytes) {
  return {
    md5: createHash("md5").update(bytes).digest("hex"),
    sha256: createHash("sha256").update(bytes).digest("hex"),
    size: bytes.length,
  };
}

function isSafeRelative(rel) {
  if (!rel || rel.includes("\\") || rel.includes("\0")) return false;
  return rel.split("/").every((seg) => seg.length > 0 && seg !== "." && seg !== "..");
}

function walkRegularFiles(dir, recursive) {
  const results = [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (recursive) {
        for (const child of walkRegularFiles(full, true)) {
          results.push(path.join(entry.name, child));
        }
      }
      continue;
    }
    if (entry.isFile()) {
      results.push(entry.name);
    }
  }
  return results;
}

/**
 * 与 next.config.ts 及 src/lib/server/highs-assets.ts 保持完全一致的双文件哈希规则。
 */
export function computeHighsAssetVersion(highsBuildDir) {
  const hash = createHash("sha256");
  const bodies = {};
  for (const file of ["highs.js", "highs.wasm"]) {
    const full = path.join(highsBuildDir, file);
    if (!existsSync(full) || lstatSync(full).isSymbolicLink()) {
      throw new Error(`Missing or unsafe HiGHS asset: ${full}`);
    }
    const bytes = readFileSync(full);
    hash.update(createHash("sha256").update(bytes).digest());
    bodies[file] = bytes;
  }
  return { version: hash.digest("hex"), bodies };
}

function isSameOrInside(candidate, baseDir) {
  const rel = path.relative(baseDir, candidate);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function assertOutputPath(outputDir, plannerRoot, nextStaticDir) {
  const resolvedOut = path.resolve(outputDir);
  const resolvedRoot = realpathSync(path.resolve(plannerRoot));
  if (existsSync(resolvedOut)) {
    throw new Error(`Output directory already exists: ${resolvedOut}`);
  }
  const parent = path.dirname(resolvedOut);
  if (!existsSync(parent) || !statSync(parent).isDirectory()) {
    throw new Error(`Output parent directory does not exist: ${parent}`);
  }
  const realOut = path.join(realpathSync(parent), path.basename(resolvedOut));
  if (isSameOrInside(resolvedRoot, realOut)) {
    throw new Error(`Output directory must not equal or contain planner root: ${resolvedOut}`);
  }
  for (const guarded of ["src", "public", "tools", "node_modules"]) {
    const guardedPath = path.join(resolvedRoot, guarded);
    const realGuarded = existsSync(guardedPath) ? realpathSync(guardedPath) : guardedPath;
    if (isSameOrInside(realOut, realGuarded)) {
      throw new Error(`Output directory must not reside inside ${guarded}/: ${resolvedOut}`);
    }
  }
  if (nextStaticDir) {
    const rawNext = path.resolve(nextStaticDir);
    const realNext = existsSync(rawNext) ? realpathSync(rawNext) : rawNext;
    if (isSameOrInside(realOut, realNext) || isSameOrInside(realNext, realOut)) {
      throw new Error(`Output directory must not overlap nextStaticDir: ${resolvedOut}`);
    }
  }
}

function addFileRecord(records, stagingDir, relativePath, r2Key, contentType, cacheControl, bytes) {
  if (!isSafeRelative(relativePath) || !isSafeRelative(r2Key)) {
    throw new Error(`Unsafe asset path: ${relativePath} -> ${r2Key}`);
  }
  const dest = path.join(stagingDir, ...relativePath.split("/"));
  mkdirSync(path.dirname(dest), { recursive: true });
  writeFileSync(dest, bytes);
  const meta = digestBytes(bytes);
  records.push({
    relativePath,
    r2Key,
    contentType,
    cacheControl,
    size: meta.size,
    md5: meta.md5,
    sha256: meta.sha256,
  });
}

function copyFileRecord(records, stagingDir, srcFile, relativePath, r2Key, contentType, cacheControl) {
  if (lstatSync(srcFile).isSymbolicLink()) {
    throw new Error(`Refusing to export symlink: ${srcFile}`);
  }
  const bytes = readFileSync(srcFile);
  if (!isSafeRelative(relativePath) || !isSafeRelative(r2Key)) {
    throw new Error(`Unsafe asset path: ${relativePath} -> ${r2Key}`);
  }
  const dest = path.join(stagingDir, ...relativePath.split("/"));
  mkdirSync(path.dirname(dest), { recursive: true });
  copyFileSync(srcFile, dest);
  const meta = digestBytes(bytes);
  records.push({
    relativePath,
    r2Key,
    contentType,
    cacheControl,
    size: meta.size,
    md5: meta.md5,
    sha256: meta.sha256,
  });
}

export async function exportR2Assets({
  outputDir,
  plannerRoot = process.cwd(),
  nextStaticDir,
}) {
  const resolvedRoot = path.resolve(plannerRoot);
  const resolvedOut = path.resolve(outputDir);
  assertOutputPath(resolvedOut, resolvedRoot, nextStaticDir);

  const stagingDir = path.join(
    path.dirname(resolvedOut),
    `.${path.basename(resolvedOut)}.staging-${process.pid}-${Date.now()}`,
  );
  mkdirSync(stagingDir, { recursive: true });

  try {
    const files = [];

    // 1. HiGHS 内容版本化求解器资源
    const highsBuildDir = path.join(resolvedRoot, "node_modules", "highs", "build");
    const highs = computeHighsAssetVersion(highsBuildDir);
    for (const [file, contentType] of [
      ["highs.js", "text/javascript; charset=utf-8"],
      ["highs.wasm", "application/wasm"],
    ]) {
      const rel = `highs/assets/${highs.version}/${file}`;
      addFileRecord(files, stagingDir, rel, rel, contentType, IMMUTABLE_CACHE, highs.bodies[file]);
    }

    // 2. 音效整合包 JSON（与运行时 /api/sounds/<version>/pack.json 逐字节一致）
    const packSourcePath = path.join(resolvedRoot, "src", "lib", "sound", "pack-source.mjs");
    const { readSoundPack } = await import(pathToFileURL(packSourcePath).href);
    const soundPack = readSoundPack(path.join(resolvedRoot, "public", "sounds"));
    const soundJsonBytes = Buffer.from(JSON.stringify(soundPack), "utf8");
    const soundRel = `sounds/${soundPack.version}/pack.json`;
    addFileRecord(
      files,
      stagingDir,
      soundRel,
      soundRel,
      "application/json; charset=utf-8",
      IMMUTABLE_CACHE,
      soundJsonBytes,
    );

    // 3. public 白名单静态媒体（明确跳过 public/datasets、原始 OGG、highs.*）
    for (const rule of PUBLIC_MEDIA_RULES) {
      const dir = path.join(resolvedRoot, "public", rule.subdir);
      if (!existsSync(dir)) continue;
      for (const relName of walkRegularFiles(dir, rule.recursive)) {
        const posixRel = relName.split(path.sep).join("/");
        const contentType = rule.contentTypeFor(posixRel);
        if (!contentType) continue;
        const src = path.join(dir, relName);
        const rel = `public/${rule.subdir}/${posixRel}`;
        copyFileRecord(files, stagingDir, src, rel, rel, contentType, MEDIA_CACHE);
      }
    }

    // 4. 可选 Next.js 构建静态产物（排除 .map 与符号链接）
    let includesNextStatic = false;
    if (nextStaticDir) {
      const resolvedNextStatic = path.resolve(nextStaticDir);
      if (!existsSync(resolvedNextStatic) || !statSync(resolvedNextStatic).isDirectory()) {
        throw new Error(`Next static directory not found: ${resolvedNextStatic}`);
      }
      includesNextStatic = true;
      for (const relName of walkRegularFiles(resolvedNextStatic, true)) {
        const posixRel = relName.split(path.sep).join("/");
        const dot = posixRel.lastIndexOf(".");
        const ext = dot >= 0 ? posixRel.slice(dot).toLowerCase() : "";
        if (!Object.hasOwn(NEXT_STATIC_CONTENT_TYPES, ext)) continue;
        const src = path.join(resolvedNextStatic, relName);
        const rel = `_next/static/${posixRel}`;
        copyFileRecord(
          files,
          stagingDir,
          src,
          rel,
          rel,
          NEXT_STATIC_CONTENT_TYPES[ext],
          IMMUTABLE_CACHE,
        );
      }
    }

    files.sort((a, b) => a.r2Key.localeCompare(b.r2Key));
    const totalBytes = files.reduce((sum, item) => sum + item.size, 0);
    const manifest = {
      schemaVersion: 1,
      highsVersion: highs.version,
      soundPackVersion: soundPack.version,
      includesNextStatic,
      summary: {
        fileCount: files.length,
        totalBytes,
      },
      files,
    };

    writeFileSync(
      path.join(stagingDir, "r2-assets-manifest.json"),
      JSON.stringify(manifest, null, 2) + "\n",
      "utf8",
    );

    renameSync(stagingDir, resolvedOut);
    return manifest;
  } catch (error) {
    rmSync(stagingDir, { recursive: true, force: true });
    throw error;
  }
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--output" && argv[i + 1]) {
      args.outputDir = argv[++i];
    } else if (arg === "--planner-root" && argv[i + 1]) {
      args.plannerRoot = argv[++i];
    } else if (arg === "--next-static-dir" && argv[i + 1]) {
      args.nextStaticDir = argv[++i];
    } else {
      throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
  }
  if (!args.outputDir) {
    throw new Error(
      "Usage: node tools/local/export-r2-assets.mjs --output <new-dir> [--planner-root <dir>] [--next-static-dir <dir>]",
    );
  }
  return args;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const args = parseArgs(process.argv.slice(2));
  const manifest = await exportR2Assets(args);
  console.log(
    JSON.stringify({
      ok: true,
      output: path.resolve(args.outputDir),
      highsVersion: manifest.highsVersion,
      soundPackVersion: manifest.soundPackVersion,
      includesNextStatic: manifest.includesNextStatic,
      fileCount: manifest.summary.fileCount,
      totalBytes: manifest.summary.totalBytes,
    }),
  );
}
