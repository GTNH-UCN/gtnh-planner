import { createHash } from "node:crypto";
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PNG } from "pngjs";
import {
  datasetEntries,
  rewriteDatasetJson,
} from "../dataset-pipeline/scripts/dataset-json-stream.mjs";
import { getDominantOpaqueColor } from "../dataset-pipeline/scripts/icon-utils.mjs";
import { regularPath, walkObjects } from "./dataset-artifacts.mjs";
import { computeDatasetChecksum } from "../dataset-pipeline/scripts/dataset-checksum.mjs";
import { validateDatasetVersion } from "./validate-dataset.mjs";

const artifacts = [
  "recipes.json.gz",
  "resource-index.json.gz",
  "recipe-index.json.gz",
  "recipe-lookup-index.json.gz",
];
const validVersion = (value) =>
  typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/u.test(value);

function within(root, target) {
  const relative = path.relative(root, target);
  return (
    relative === "" ||
    (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`))
  );
}

async function resolvedOutput(target) {
  try {
    return await realpath(target);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return path.join(await resolvedOutput(path.dirname(target)), path.basename(target));
  }
}

async function absent(target) {
  try {
    await lstat(target);
    throw new Error(`Output must not exist: ${target}`);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

async function localFile(root, relative) {
  const file = path.resolve(root, relative);
  if (!within(root, file)) throw new Error(`File escapes source: ${relative}`);
  await regularPath(file);
  if (!within(root, await realpath(file)))
    throw new Error(`File symlink escapes source: ${relative}`);
  return file;
}

async function iconMap(root) {
  const value = JSON.parse(await readFile(await localFile(root, "icon-map.json"), "utf8"));
  if (!value || Array.isArray(value) || typeof value !== "object")
    throw new Error("Invalid icon map.");
  for (const filename of Object.values(value)) {
    if (
      typeof filename !== "string" ||
      (filename && (!/^[^/\\]+\.png$/u.test(filename) || filename === ".."))
    )
      throw new Error(`Invalid icon map filename: ${filename}`);
  }
  return value;
}

// 只忽略物品的外观字段；名称、NBT、未知字段和流体颜色也必须逐项相等。
function withoutItemArt(value) {
  if (Array.isArray(value)) return value.map(withoutItemArt);
  if (!value || typeof value !== "object") return value;
  const item = value.kind === "item" && typeof value.id === "string";
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !item || !["iconPath", "dominantColor"].includes(key))
      .map(([key, child]) => [key, withoutItemArt(child)]),
  );
}

/** 配方和索引沿用基准，只替换完整 stack key 匹配的物品图片；失败保留 staging。 */
export async function createIconVariant({
  baselineDir,
  baselineIcons,
  renderedIcons,
  outputRoot,
  version,
}) {
  if (
    ![baselineDir, baselineIcons, renderedIcons, outputRoot].every(
      (value) => typeof value === "string" && value,
    ) ||
    !validVersion(version)
  )
    throw new Error(
      "Provide baselineDir, baselineIcons, renderedIcons, outputRoot and a valid version.",
    );
  const inputs = await Promise.all(
    [baselineDir, baselineIcons, renderedIcons].map(async (input) => {
      await regularPath(path.resolve(input), true);
      return realpath(input);
    }),
  );
  const [baseline, originalIcons, personalIcons] = inputs;
  const output = await resolvedOutput(path.resolve(outputRoot));
  await absent(path.resolve(outputRoot));
  if (inputs.some((input) => within(input, output)))
    throw new Error("Output must be outside input directories.");
  const oldVersion = path.basename(baseline);
  if (!validVersion(oldVersion) || version === oldVersion)
    throw new Error(
      "Baseline directory must match its dataset id; variant needs a different version.",
    );
  const oldPrefix = `/datasets/gtnh/${oldVersion}/`;
  const newPrefix = `/datasets/gtnh/${version}/`;
  const baselineManifest = JSON.parse(
    await readFile(await localFile(path.dirname(baseline), "datasets.manifest.json"), "utf8"),
  );
  const originalEntry = baselineManifest.versions?.find((item) => item.id === oldVersion);
  if (!originalEntry || originalEntry.checksumSha256 !== (await computeDatasetChecksum(baseline)))
    throw new Error("Baseline manifest is missing or its checksum differs.");
  const oldMap = await iconMap(originalIcons);
  const newMap = await iconMap(personalIcons);
  const candidates = new Map();
  for (const [key, filename] of Object.entries(oldMap)) {
    if (!filename) continue;
    // finalize-rendered-icons 的 URL 散列保留完整 stack/NBT 对应关系，不能按显示名或裸 ID 猜图。
    const originalUrl = `${oldPrefix}textures/rendered/${filename}`;
    const finalized = `textures/icons/icon-${createHash("sha1").update(originalUrl).digest("hex").slice(0, 16)}.png`;
    const group = candidates.get(finalized) ?? { original: filename, keys: [], files: new Set() };
    group.keys.push(key);
    if (Object.hasOwn(newMap, key) && newMap[key]) group.files.add(newMap[key]);
    candidates.set(finalized, group);
  }
  const files = [...artifacts];
  for (const entry of await readdir(path.join(baseline, "recipes-shards"), {
    withFileTypes: true,
  })) {
    if (!entry.isFile() || !/^shard-\d+\.json\.gz$/u.test(entry.name))
      throw new Error(`Unexpected shard: ${entry.name}`);
    files.push(`recipes-shards/${entry.name}`);
  }
  files.sort();
  for (const name of files) await localFile(baseline, name);
  await mkdir(path.dirname(output), { recursive: true });
  const staging = await mkdtemp(
    path.join(path.dirname(output), `.${path.basename(output)}.staging-`),
  );
  const target = path.join(staging, version);
  await mkdir(path.join(target, "textures/icons"), { recursive: true });
  const report = {
    baselineVersion: oldVersion,
    version,
    baselineDirectory: baseline,
    personalIcons,
    changedItemImages: 0,
    unchangedItemImages: 0,
    itemReferences: 0,
    changedItemReferences: 0,
    fallbackImages: [],
    preservedImages: 0,
    artifacts: 0,
    recipesCompared: 0,
    nonImageDifferences: 0,
  };
  const replacements = new Map();
  const pendingCopies = new Set();
  const artByContent = new Map();
  async function replacement(relative) {
    if (replacements.has(relative)) return replacements.get(relative);
    const group = candidates.get(relative);
    if (!group) throw new Error(`Item icon has no original stack mapping: ${relative}`);
    const original = await readFile(await localFile(originalIcons, group.original));
    const accepted = await readFile(await localFile(baseline, relative));
    if (!original.equals(accepted))
      throw new Error(`Baseline art differs from original export: ${relative}`);
    let bytes;
    let filename;
    for (const candidate of group.files) {
      let data;
      try {
        data = await readFile(await localFile(personalIcons, candidate));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        continue;
      }
      if (bytes && !bytes.equals(data)) throw new Error(`Ambiguous personal icons for ${relative}`);
      bytes = data;
      filename = candidate;
    }
    let art = null;
    let reason;
    if (!bytes) reason = "missing-personal-icon";
    else if (bytes.equals(accepted)) report.unchangedItemImages++;
    else {
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (artByContent.has(digest)) art = artByContent.get(digest);
      else {
        if (
          bytes.length < 33 ||
          !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
          bytes.readUInt32BE(16) > 4096 ||
          bytes.readUInt32BE(20) > 4096
        )
          throw new Error(`Invalid or oversized personal PNG: ${filename}`);
        const png = PNG.sync.read(bytes);
        let visible = 0;
        let colored = 0;
        let missingTexture = 0;
        for (let i = 0; i < png.data.length; i += 4) {
          if (png.data[i + 3] === 0) continue;
          visible++;
          if (png.data[i] || png.data[i + 1] || png.data[i + 2]) colored++;
          if (png.data[i] >= 220 && png.data[i + 1] <= 40 && png.data[i + 2] >= 220)
            missingTexture++;
        }
        // 紫黑棋盘的黑格不稀释占位紫色；纯黑且不透明的合法物品仍保留。
        if (!visible || missingTexture / colored > 0.5) reason = "blank-or-missing-texture";
        else {
          const newFile = `textures/icons/item-${digest}.png`;
          await writeFile(path.join(target, newFile), bytes);
          art = { iconPath: newPrefix + newFile, dominantColor: getDominantOpaqueColor(png) };
        }
        artByContent.set(digest, art);
      }
      if (art) report.changedItemImages++;
      else reason = "blank-or-missing-texture";
    }
    if (reason) report.fallbackImages.push({ icon: relative, stackKeys: group.keys, reason });
    replacements.set(relative, art);
    if (replacements.size % 2000 === 0)
      console.log(
        `Icon variant: ${replacements.size} item images checked, ${report.changedItemImages} changed.`,
      );
    return art;
  }

  function namespace(value) {
    if (typeof value === "string")
      return value.startsWith(oldPrefix) ? newPrefix + value.slice(oldPrefix.length) : value;
    if (Array.isArray(value)) return value.map(namespace);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, namespace(child)]));
  }

  async function transform(value, entry) {
    if (entry.kind === "scalar" && entry.key === "datasetVersionId") {
      if (value !== oldVersion) throw new Error("Artifact version differs from baseline.");
      return version;
    }
    const objects = [];
    walkObjects(value, (node) => objects.push(node));
    for (const node of objects) {
      if (typeof node.iconPath === "string" && node.iconPath.startsWith(oldPrefix)) {
        const relative = node.iconPath.slice(oldPrefix.length);
        let art;
        if (node.kind === "item" && typeof node.id === "string") {
          report.itemReferences++;
          art = await replacement(relative);
        }
        if (art) {
          node.iconPath = art.iconPath;
          node.dominantColor = art.dominantColor;
          report.changedItemReferences++;
        } else {
          pendingCopies.add(relative);
          node.iconPath = newPrefix + relative;
        }
      }
      if (
        typeof node.iconAtlas?.imagePath === "string" &&
        node.iconAtlas.imagePath.startsWith(oldPrefix)
      ) {
        const relative = node.iconAtlas.imagePath.slice(oldPrefix.length);
        pendingCopies.add(relative);
        node.iconAtlas.imagePath = newPrefix + relative;
      }
    }
    if (
      entry.key === "shards" &&
      typeof value?.path === "string" &&
      value.path.startsWith(oldPrefix)
    )
      value.path = newPrefix + value.path.slice(oldPrefix.length);
    return value;
  }

  try {
    for (const [index, name] of files.entries()) {
      await mkdir(path.dirname(path.join(target, name)), { recursive: true });
      await rewriteDatasetJson(path.join(baseline, name), path.join(target, name), transform);
      report.artifacts++;
      if (index % 50 === 0)
        console.log(
          `Icon variant: ${index + 1}/${files.length} artifacts, ${replacements.size} item images checked.`,
        );
    }
    if (!report.changedItemImages) throw new Error("No changed item images matched the baseline.");
    for (const relative of pendingCopies) {
      if (!relative.startsWith("textures/"))
        throw new Error(`Unsupported dataset image: ${relative}`);
      const file = await localFile(baseline, relative);
      await mkdir(path.dirname(path.join(target, relative)), { recursive: true });
      await copyFile(file, path.join(target, relative));
    }
    report.preservedImages = pendingCopies.size;
    console.log("Icon variant: artwork written; comparing all non-image data with baseline.");
    // 全部正文、目录、查找索引和分片逐项比较；除物品外观和版本命名空间外，任何差异均中止交付。
    for (const [index, name] of files.entries()) {
      const original = datasetEntries(path.join(baseline, name))[Symbol.asyncIterator]();
      try {
        for await (const actual of datasetEntries(path.join(target, name))) {
          const expected = await original.next();
          if (expected.done) throw new Error(`Extra JSON entry: ${name}`);
          const left = expected.value;
          if (
            left.type !== actual.type ||
            left.key !== actual.key ||
            left.kind !== actual.kind ||
            left.entryKey !== actual.entryKey
          )
            throw new Error(`JSON structure changed: ${name}`);
          if (actual.type !== "value") continue;
          let value = left.value;
          if (left.kind === "scalar" && left.key === "datasetVersionId") value = version;
          else if (left.key === "shards") value = namespace(value);
          else {
            // 只归一化真实图片路径，普通文案即使包含类似 URL 也不能变化。
            walkObjects(value, (node) => {
              if (typeof node.iconPath === "string" && node.iconPath.startsWith(oldPrefix))
                node.iconPath = namespace(node.iconPath);
              if (typeof node.iconAtlas?.imagePath === "string")
                node.iconAtlas.imagePath = namespace(node.iconAtlas.imagePath);
            });
          }
          if (
            JSON.stringify(withoutItemArt(value)) !== JSON.stringify(withoutItemArt(actual.value))
          )
            throw new Error(
              `Non-image data changed: ${name}, ${actual.key}, ${value?.id ?? actual.entryKey ?? ""}`,
            );
          if (name === "recipes.json.gz" && actual.key === "recipes") report.recipesCompared++;
        }
        if (!(await original.next()).done) throw new Error(`Missing JSON entry: ${name}`);
      } finally {
        await original.return?.();
      }
      if (index % 100 === 0)
        console.log(`Icon variant: ${index + 1}/${files.length} artifacts compared.`);
    }
    console.log("Icon variant: non-image comparison passed; validating shards and image files.");
    const validation = await validateDatasetVersion(target);
    // 基准的发布渠道和来源元数据保留；只有版本、资源路径和校验值采用新产物。
    const manifestFile = path.join(staging, "datasets.manifest.json");
    const variantEntry = {
      ...originalEntry,
      id: version,
      checksumSha256: await computeDatasetChecksum(target),
    };
    for (const key of [
      "recipeDatasetPath",
      "resourceIndexPath",
      "recipeIndexPath",
      "recipeLookupIndexPath",
    ])
      variantEntry[key] = namespace(originalEntry[key]);
    const manifest = { ...baselineManifest, versions: [variantEntry] };
    for (const key of ["latestStableVersion", "latestDailyVersion"])
      if (Object.hasOwn(manifest, key)) manifest[key] = version;
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n", "utf8");
    await writeFile(
      path.join(staging, "icon-variant-report.json"),
      JSON.stringify({ ...report, ...validation }, null, 2) + "\n",
      "utf8",
    );
    await absent(output);
    await rename(staging, output);
    return { directory: output, ...report, ...validation };
  } catch (error) {
    throw new Error(`Icon variant failed; staging retained at ${staging}: ${error.message}`, {
      cause: error,
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const names = {
    "baseline-dir": "baselineDir",
    "baseline-icons": "baselineIcons",
    "rendered-icons": "renderedIcons",
    "output-root": "outputRoot",
    version: "version",
  };
  const options = {};
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 2) {
    const key = names[args[i]?.slice(2)];
    if (!args[i]?.startsWith("--") || !key || !args[i + 1] || Object.hasOwn(options, key))
      throw new Error("Expected unique --option value pairs.");
    options[key] = args[i + 1];
  }
  console.log(JSON.stringify(await createIconVariant(options)));
}
