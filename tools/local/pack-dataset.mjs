import { lstat, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { computeDatasetChecksum } from "../dataset-pipeline/scripts/dataset-checksum.mjs";
import { regularPath } from "./dataset-artifacts.mjs";
import { validateDatasetVersion } from "./validate-dataset.mjs";

function runTar(args) {
  return new Promise((resolve, reject) => {
    // 清单只检查退出状态，不缓存数十万行文件名；错误上下文限制为 64 KiB。
    const child = spawn("tar", args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = Buffer.alloc(0);
    child.stderr.on("data", (chunk) => {
      const remaining = 64 * 1024 - stderr.length;
      if (remaining > 0) stderr = Buffer.concat([stderr, chunk.subarray(0, remaining)]);
    });
    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`tar failed (${signal ?? code}): ${stderr.toString("utf8")}`));
    });
  });
}

export async function packDataset(datasetRoot, archivePath) {
  const root = path.resolve(datasetRoot);
  const archive = path.resolve(archivePath);
  await regularPath(root, true);
  if (archive === root || archive.startsWith(`${root}${path.sep}`))
    throw new Error("Archive must be outside the dataset root.");
  try {
    if ((await lstat(archive)).isSymbolicLink())
      throw new Error("Archive must not be a symbolic link.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const manifest = JSON.parse(
    await readFile(await regularPath(path.join(root, "datasets.manifest.json")), "utf8"),
  );
  if (!Array.isArray(manifest.versions) || !manifest.versions.length)
    throw new Error("Manifest has no dataset versions.");
  const entries = [`${path.basename(root)}/datasets.manifest.json`];
  const ids = new Set();
  for (const version of manifest.versions) {
    if (
      typeof version.id !== "string" ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/u.test(version.id) ||
      ids.has(version.id)
    )
      throw new Error("Invalid or duplicate dataset id.");
    ids.add(version.id);
    const directory = path.join(root, version.id);
    await validateDatasetVersion(directory);
    if ((await computeDatasetChecksum(directory)) !== version.checksumSha256)
      throw new Error(`Stale manifest checksum: ${version.id}`);
    entries.push(`${path.basename(root)}/${version.id}`);
  }
  const temporary = path.join(
    path.dirname(archive),
    `.${path.basename(archive)}.${randomUUID()}.tmp`,
  );
  try {
    // 无 shell 插值；检查及 tar 失败时都不会替换已有归档。
    await runTar(["-cf", temporary, "-C", path.dirname(root), "--", ...entries]);
    await runTar(["-tf", temporary]);
    await rename(temporary, archive);
  } finally {
    await rm(temporary, { force: true });
  }
  return { archive, versions: ids.size };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [datasetRoot, archive] = process.argv.slice(2);
  if (!datasetRoot || !archive)
    throw new Error("Usage: pack-dataset.mjs <dataset-root> <archive.tar>");
  console.log(JSON.stringify(await packDataset(datasetRoot, archive)));
}
