import path from "node:path";
import { realpath } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import {
  datasetEntries,
  readDatasetJson,
} from "../dataset-pipeline/scripts/dataset-json-stream.mjs";
import { regularPath, validateStaticIconPath, walkObjects } from "./dataset-artifacts.mjs";

async function* recipes(filePath, expectedVersion) {
  let version;
  for await (const entry of datasetEntries(filePath)) {
    if (entry.type === "value" && entry.key === "datasetVersionId") version = entry.value;
    if (entry.type === "value" && entry.key === "recipes") yield entry.value;
  }
  if (version !== expectedVersion) throw new Error(`Wrong canonical dataset version: ${version}`);
}

// 逐个比较正文和分片；图标仅允许当前版本或仓库内随应用发布的 /nei/ 资源。
export async function validateDatasetVersion(directory) {
  await regularPath(path.resolve(directory), true);
  const dir = await realpath(directory);
  const version = path.basename(dir);
  const indexes = {};
  for (const name of ["resource-index", "recipe-index", "recipe-lookup-index"]) {
    indexes[name] = await readDatasetJson(await regularPath(path.join(dir, `${name}.json.gz`)));
    if (indexes[name].datasetVersionId !== version) throw new Error(`Wrong version in ${name}.`);
  }
  const index = indexes["recipe-index"];
  const lookup = indexes["recipe-lookup-index"];
  if (
    !Array.isArray(index.shards) ||
    !Array.isArray(index.recipes) ||
    !Array.isArray(lookup.recipeIds)
  )
    throw new Error("Invalid recipe indexes.");
  const iconPaths = new Set();
  const collectIcons = (value) =>
    walkObjects(value, (node) => {
      if (typeof node.iconPath === "string") iconPaths.add(node.iconPath);
      if (typeof node.iconAtlas?.imagePath === "string") iconPaths.add(node.iconAtlas.imagePath);
    });
  collectIcons(indexes["resource-index"]);
  collectIcons(index);
  if (JSON.stringify(index.shards) !== JSON.stringify(lookup.shards))
    throw new Error("Lookup shards differ from recipe index.");
  const canonical = recipes(await regularPath(path.join(dir, "recipes.json.gz")), version)[
    Symbol.asyncIterator
  ]();
  let count = 0;
  const ids = new Set();
  try {
    for (const [shardIndex, shard] of index.shards.entries()) {
      if (
        !Number.isInteger(shard.start) ||
        !Number.isInteger(shard.end) ||
        shard.start !== count ||
        shard.end <= shard.start
      )
        throw new Error("Shard ranges must be contiguous and nonempty.");
      const prefix = `/datasets/gtnh/${version}/recipes-shards/`;
      if (typeof shard.path !== "string" || !shard.path.startsWith(prefix))
        throw new Error("Invalid shard path.");
      const basename = shard.path.slice(prefix.length);
      if (path.basename(basename) !== basename) throw new Error("Shard escapes dataset.");
      const file = await regularPath(path.join(dir, "recipes-shards", basename));
      if (!(await realpath(file)).startsWith(`${dir}${path.sep}`))
        throw new Error("Shard symlink escapes dataset.");
      const data = await readDatasetJson(file);
      if (
        data.datasetVersionId !== version ||
        data.shardIndex !== shardIndex ||
        data.start !== shard.start ||
        data.end !== shard.end ||
        !Array.isArray(data.recipes) ||
        data.recipes.length !== shard.end - shard.start
      )
        throw new Error("Shard metadata differs from index.");
      for (const recipe of data.recipes) {
        const expected = await canonical.next();
        if (expected.done || JSON.stringify(expected.value) !== JSON.stringify(recipe))
          throw new Error(`Recipe body differs from shard at ${count}.`);
        if (typeof recipe.id !== "string" || ids.has(recipe.id))
          throw new Error(`Missing or duplicate recipe id at ${count}.`);
        if (index.recipes[count]?.id !== recipe.id || lookup.recipeIds[count] !== recipe.id)
          throw new Error(`Index id differs at ${count}.`);
        ids.add(recipe.id);
        collectIcons(recipe);
        count++;
      }
    }
    if (!(await canonical.next()).done) throw new Error("Canonical recipes missing from shards.");
  } finally {
    await canonical.return?.();
  }
  if (
    !count ||
    count !== index.recipeCount ||
    count !== lookup.recipeCount ||
    count !== indexes["resource-index"].recipeCount ||
    count !== index.recipes.length ||
    count !== lookup.recipeIds.length
  )
    throw new Error("Recipe count differs between artifacts.");
  for (const icon of iconPaths) {
    if (icon.startsWith("/nei/")) {
      await validateStaticIconPath(icon);
      continue;
    }
    const prefix = `/datasets/gtnh/${version}/`;
    if (!icon.startsWith(prefix)) throw new Error(`Icon outside dataset: ${icon}`);
    const file = path.resolve(dir, icon.slice(prefix.length));
    if (!file.startsWith(`${dir}${path.sep}`)) throw new Error(`Icon escapes dataset: ${icon}`);
    await regularPath(file);
    if (!(await realpath(file)).startsWith(`${dir}${path.sep}`))
      throw new Error(`Icon symlink escapes dataset: ${icon}`);
  }
  return { recipes: count, icons: iconPaths.size };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error("Usage: validate-dataset.mjs <dataset-version-directory>");
  console.log(JSON.stringify(await validateDatasetVersion(process.argv[2])));
}
