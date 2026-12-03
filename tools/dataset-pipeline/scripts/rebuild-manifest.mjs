import fs from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { computeDatasetChecksum } from "./dataset-checksum.mjs";
import { datasetEntries, writeAtomic } from "./dataset-json-stream.mjs";

const rootDir = process.env.GTNH_DATASETS_ROOT ?? path.join("public", "datasets", "gtnh");
const entries = existsSync(rootDir) ? await fs.readdir(rootDir, { withFileTypes: true }) : [];
const discoveredVersions = [];

for (const entry of entries) {
  if (!entry.isDirectory()) {
    continue;
  }

  await removeIfExists(path.join(rootDir, entry.name, ".pipeline-status.json"));

  const datasetFiles = getCompleteDatasetFiles(entry.name);
  if (!datasetFiles) {
    console.warn(
      `Skipping incomplete dataset ${entry.name}; required compressed dataset indexes are missing.`,
    );
    continue;
  }

  const { recipeIndexPath, recipeLookupIndexPath, recipesPath, resourceIndexPath } = datasetFiles;
  const dataset = await readRecipeDatasetMetadata(recipesPath);
  const checksumSha256 = await computeDatasetChecksum(path.dirname(recipesPath));

  discoveredVersions.push({
    id: dataset.datasetVersionId,
    gtnhVersion: dataset.gtnhVersion,
    channel: inferChannel(dataset.datasetVersionId),
    publishedAt: dataset.generatedAt,
    manifestPath: "/datasets/gtnh/datasets.manifest.json",
    recipeDatasetPath: `/datasets/gtnh/${dataset.datasetVersionId}/${path.basename(recipesPath)}`,
    resourceIndexPath: `/datasets/gtnh/${dataset.datasetVersionId}/${path.basename(resourceIndexPath)}`,
    recipeIndexPath: `/datasets/gtnh/${dataset.datasetVersionId}/${path.basename(recipeIndexPath)}`,
    recipeLookupIndexPath: `/datasets/gtnh/${dataset.datasetVersionId}/${path.basename(recipeLookupIndexPath)}`,
    checksumSha256,
    sourceInfo: dataset.sourceInfo,
  });
}

const latestDailyVersion = newestVersion(discoveredVersions, "daily")?.id;

for (const version of discoveredVersions) {
  if (version.channel === "daily" && version.id !== latestDailyVersion) {
    await fs.rm(path.join(rootDir, version.id), { recursive: true, force: true });
  }
}

const versions = discoveredVersions.filter(
  (version) => version.channel !== "daily" || version.id === latestDailyVersion,
);

// Newest PACK first, not newest publish: the app defaults to versions[0], and
// sorting by publishedAt once handed everyone 2.8.4 because it happened to be
// re-normalized a few minutes after 2.9.
versions.sort(
  (a, b) =>
    b.gtnhVersion.localeCompare(a.gtnhVersion, undefined, { numeric: true }) ||
    b.publishedAt.localeCompare(a.publishedAt),
);

const latestStableVersion = versions.find((version) => version.channel === "stable")?.id;
const manifest = {
  schemaVersion: 1,
  ...(latestStableVersion ? { latestStableVersion } : {}),
  ...(latestDailyVersion ? { latestDailyVersion } : {}),
  versions,
};

await fs.mkdir(rootDir, { recursive: true });
await writeAtomic(path.join(rootDir, "datasets.manifest.json"), [
  `${JSON.stringify(manifest, null, 2)}\n`,
]);

function inferChannel(versionId) {
  if (versionId.startsWith("daily-")) {
    return "daily";
  }
  if (versionId.startsWith("stable-")) {
    return "stable";
  }
  return "experimental";
}

async function removeIfExists(filePath) {
  if (existsSync(filePath)) {
    await fs.rm(filePath, { force: true });
  }
}

function getCompleteDatasetFiles(versionId) {
  const datasetDir = path.join(rootDir, versionId);
  const files = {
    recipesPath: path.join(datasetDir, "recipes.json.gz"),
    resourceIndexPath: path.join(datasetDir, "resource-index.json.gz"),
    recipeIndexPath: path.join(datasetDir, "recipe-index.json.gz"),
    recipeLookupIndexPath: path.join(datasetDir, "recipe-lookup-index.json.gz"),
  };

  if (
    !Object.values(files).every((filePath) => existsSync(filePath) && statSync(filePath).size > 0)
  ) {
    return undefined;
  }

  return files;
}

async function readRecipeDatasetMetadata(filePath) {
  const dataset = {};
  const wantedKeys = new Set(["datasetVersionId", "gtnhVersion", "generatedAt", "sourceInfo"]);
  for await (const entry of datasetEntries(filePath)) {
    if (!wantedKeys.has(entry.key)) continue;
    if (entry.type === "start" && entry.kind !== "scalar")
      dataset[entry.key] = entry.kind === "array" ? [] : {};
    if (entry.type === "value") {
      if (entry.kind === "scalar") dataset[entry.key] = entry.value;
      else if (entry.kind === "array") dataset[entry.key].push(entry.value);
      else
        Object.defineProperty(dataset[entry.key], entry.entryKey, {
          value: entry.value,
          enumerable: true,
          configurable: true,
          writable: true,
        });
    }
    if (entry.type === "end" && [...wantedKeys].every((key) => dataset[key] !== undefined)) break;
  }
  for (const key of wantedKeys) {
    if (dataset[key] === undefined) throw new Error(`Missing ${key} in ${filePath}.`);
  }
  return dataset;
}

function newestVersion(versions, channel) {
  return versions
    .filter((version) => version.channel === channel)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0];
}
