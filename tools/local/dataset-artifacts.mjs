import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  datasetEntries,
  readDatasetJson,
  rewriteDatasetJson,
  writeAtomic,
} from "../dataset-pipeline/scripts/dataset-json-stream.mjs";
import { computeDatasetChecksum } from "../dataset-pipeline/scripts/dataset-checksum.mjs";

const publicDirectory = fileURLToPath(new URL("../../public/", import.meta.url));

/** 只接受仓库随应用发布的 /nei/ 文件，并阻止路径或符号链接逃逸。 */
export async function validateStaticIconPath(icon) {
  if (!icon.startsWith("/nei/")) throw new Error(`Unsupported static icon: ${icon}`);
  const root = path.join(publicDirectory, "nei");
  const file = path.resolve(publicDirectory, icon.slice(1));
  if (!file.startsWith(`${root}${path.sep}`)) throw new Error(`Static icon escapes /nei/: ${icon}`);
  await regularPath(file);
  const realRoot = path.join(await realpath(publicDirectory), "nei");
  if (!(await realpath(file)).startsWith(`${realRoot}${path.sep}`))
    throw new Error(`Static icon symlink escapes /nei/: ${icon}`);
}

export async function regularPath(filePath, directory = false) {
  const stat = await lstat(filePath);
  if (stat.isSymbolicLink() || (directory ? !stat.isDirectory() : !stat.isFile())) {
    throw new Error(`Expected a regular ${directory ? "directory" : "file"}: ${filePath}`);
  }
  return filePath;
}

export async function metadata(filePath) {
  const result = {};
  const wanted = new Set(["datasetVersionId", "gtnhVersion", "generatedAt", "sourceInfo"]);
  for await (const entry of datasetEntries(filePath)) {
    if (!wanted.has(entry.key)) continue;
    if (entry.type === "start" && entry.kind !== "scalar")
      result[entry.key] = entry.kind === "object" ? {} : [];
    if (entry.type === "value") {
      if (entry.kind === "scalar") result[entry.key] = entry.value;
      else if (entry.kind === "array") result[entry.key].push(entry.value);
      else
        Object.defineProperty(result[entry.key], entry.entryKey, {
          value: entry.value,
          enumerable: true,
          configurable: true,
        });
    }
    if (entry.type === "end" && [...wanted].every((key) => result[key] !== undefined)) break;
  }
  for (const key of wanted)
    if (result[key] === undefined) throw new Error(`Missing ${key}: ${filePath}`);
  return result;
}

// 只刷新指定版本，不运行上游 manifest 命令的旧 daily 清理。
export async function refreshManifest(versionDir) {
  const root = path.dirname(versionDir);
  const info = await metadata(path.join(versionDir, "recipes.json.gz"));
  if (info.datasetVersionId !== path.basename(versionDir))
    throw new Error("Dataset id must match its directory name.");
  const manifestPath = path.join(root, "datasets.manifest.json");
  let manifest;
  try {
    await regularPath(manifestPath);
    manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    if (!Array.isArray(manifest.versions)) throw new Error("Invalid dataset manifest.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    manifest = { schemaVersion: 1, versions: [] };
  }
  const existing = manifest.versions.find((entry) => entry.id === info.datasetVersionId);
  const prefix = `/datasets/gtnh/${info.datasetVersionId}`;
  const entry = {
    ...existing,
    id: info.datasetVersionId,
    gtnhVersion: info.gtnhVersion,
    channel: existing?.channel ?? "experimental",
    publishedAt: info.generatedAt,
    manifestPath: "/datasets/gtnh/datasets.manifest.json",
    recipeDatasetPath: `${prefix}/recipes.json.gz`,
    resourceIndexPath: `${prefix}/resource-index.json.gz`,
    recipeIndexPath: `${prefix}/recipe-index.json.gz`,
    recipeLookupIndexPath: `${prefix}/recipe-lookup-index.json.gz`,
    sourceInfo: info.sourceInfo,
    checksumSha256: await computeDatasetChecksum(versionDir),
  };
  manifest.versions = [...manifest.versions.filter((item) => item.id !== entry.id), entry];
  await writeAtomic(manifestPath, [`${JSON.stringify(manifest, null, 2)}\n`]);
  return entry;
}

export function walkObjects(value, visit) {
  if (!value || typeof value !== "object") return;
  if (!Array.isArray(value)) visit(value);
  for (const child of Object.values(value)) walkObjects(child, visit);
}

export async function repairDatasetIcons(directory) {
  await regularPath(path.resolve(directory), true);
  const dir = await realpath(directory);
  const catalogPath = await regularPath(path.join(dir, "resource-index.json.gz"));
  const catalog = await readDatasetJson(catalogPath);
  const prefix = `/datasets/gtnh/${path.basename(dir)}/`;
  const byKey = new Map();
  for (const resource of catalog.resources ?? []) {
    if (!resource.iconPath || resource.iconPath.includes("/textures/rendered/")) continue;
    if (resource.iconPath.startsWith("/nei/")) {
      await validateStaticIconPath(resource.iconPath);
      byKey.set(`${resource.kind}:${resource.id}`, resource.iconPath);
      continue;
    }
    if (!resource.iconPath.startsWith(prefix))
      throw new Error(`Icon outside dataset: ${resource.iconPath}`);
    const iconFile = path.resolve(dir, resource.iconPath.slice(prefix.length));
    if (!iconFile.startsWith(`${dir}${path.sep}`))
      throw new Error(`Icon escapes dataset: ${resource.iconPath}`);
    await regularPath(iconFile);
    if (!(await realpath(iconFile)).startsWith(`${dir}${path.sep}`))
      throw new Error(`Icon symlink escapes dataset: ${iconFile}`);
    byKey.set(`${resource.kind}:${resource.id}`, resource.iconPath);
  }
  const names = [
    "recipes.json.gz",
    "resource-index.json.gz",
    "recipe-index.json.gz",
    "recipe-lookup-index.json.gz",
  ];
  try {
    await regularPath(path.join(dir, "recipes.json"));
    names.push("recipes.json");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const shards = await regularPath(path.join(dir, "recipes-shards"), true);
  for (const entry of await readdir(shards, { withFileTypes: true })) {
    if (!/\.json(?:\.gz)?$/u.test(entry.name)) continue;
    names.push(path.join("recipes-shards", entry.name));
  }
  // 写入前核实全部目标，避免处理到一半才发现缺文件或符号链接。
  for (const name of names) {
    await regularPath(path.join(dir, name));
    for await (const entry of datasetEntries(path.join(dir, name))) {
      /* 写入前完整验证 JSON。 */
    }
  }
  let fixed = 0;
  let dropped = 0;
  for (const name of names) {
    const filePath = path.join(dir, name);
    await rewriteDatasetJson(filePath, filePath, (value) => {
      walkObjects(value, (node) => {
        if (typeof node.iconPath !== "string" || !node.iconPath.includes("/textures/rendered/"))
          return;
        const replacement = byKey.get(`${node.kind}:${node.id}`);
        if (replacement) {
          node.iconPath = replacement;
          fixed++;
        } else {
          delete node.iconPath;
          dropped++;
        }
      });
      return value;
    });
  }
  const { validateDatasetVersion } = await import("./validate-dataset.mjs");
  await validateDatasetVersion(dir);
  const manifest = await refreshManifest(dir);
  return { fixed, dropped, checksumSha256: manifest.checksumSha256 };
}
