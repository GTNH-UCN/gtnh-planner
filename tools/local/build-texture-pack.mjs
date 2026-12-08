import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { computeDatasetChecksum } from "../dataset-pipeline/scripts/dataset-checksum.mjs";
import { datasetEntries } from "../dataset-pipeline/scripts/dataset-json-stream.mjs";
import { regularPath } from "./dataset-artifacts.mjs";
import { readTextureArt } from "./texture-pack-art.mjs";

const sourcePng = /^icon-[a-f0-9]{16}\.png$/u;
const replacementPng = /^item-([a-f0-9]{64})\.png$/u;
const checksum = /^[a-f0-9]{64}$/u;
const versionId = /^[A-Za-z0-9][A-Za-z0-9._-]*$/u;
const color = /^#[a-f0-9]{6}$/iu;
const kinds = new Set(["item", "fluid", "aspect"]);
const artifacts = [
  "recipes.json.gz",
  "resource-index.json.gz",
  "recipe-index.json.gz",
  "recipe-lookup-index.json.gz",
];
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const iconDir = (directory) => path.join(directory, "textures", "icons");

function within(root, output) {
  const relative = path.relative(root, output);
  return !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`);
}

async function requireNewOutput(output) {
  try {
    await lstat(output);
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  throw new Error(`Texture pack output already exists: ${output}`);
}

async function readRegular(file, encoding) {
  return readFile(await regularPath(file), encoding);
}

async function inspectDataset(directory) {
  const root = await realpath(await regularPath(path.resolve(directory), true));
  const id = path.basename(root);
  if (!versionId.test(id)) throw new Error(`Invalid dataset version: ${id}`);
  await regularPath(path.join(root, "textures"), true);
  await regularPath(iconDir(root), true);
  for (const file of artifacts) await regularPath(path.join(root, file));
  const manifest = JSON.parse(
    await readRegular(path.join(path.dirname(root), "datasets.manifest.json"), "utf8"),
  );
  const declared = manifest.versions?.find((entry) => entry.id === id)?.checksumSha256;
  if (!declared || declared !== (await computeDatasetChecksum(root)))
    throw new Error(`Missing or stale dataset checksum: ${root}`);
  return { root, id, checksum: declared, prefix: `/datasets/gtnh/${id}/` };
}

function nbtKey(tooltip) {
  const lines = tooltip?.filter((line) => /^\s*NBT:/iu.test(line)) ?? [];
  return lines.length > 0 ? JSON.stringify(lines) : "";
}

function orderedRows(groups) {
  return [...groups.keys()]
    .sort()
    .flatMap((key) =>
      [...groups.get(key)]
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([basename, tint]) => [...JSON.parse(key), basename, tint]),
    );
}

function revisionFor({ baselineId, baselineChecksum, legacyId }, forwardBytes, legacyBytes) {
  // PNG 文件名已含内容散列。索引版本还绑定原版及旧个人版的命名空间。
  return sha256(
    JSON.stringify([
      baselineId,
      baselineChecksum,
      legacyId,
      sha256(forwardBytes),
      sha256(legacyBytes),
    ]),
  );
}

/** 从两个已验证的同源快照生成增量图包。修改配方或原版数据时须先重新生成并核对个人版。 */
export async function buildTexturePack({ baselineDir, variantDir, outputRoot }) {
  if (![baselineDir, variantDir, outputRoot].every((value) => typeof value === "string" && value))
    throw new Error("Provide baselineDir, variantDir and outputRoot.");
  const [baseline, variant] = await Promise.all([
    inspectDataset(baselineDir),
    inspectDataset(variantDir),
  ]);
  if (baseline.id === variant.id) throw new Error("Baseline and variant must have distinct ids.");
  const outputPath = path.resolve(outputRoot);
  await requireNewOutput(outputPath);
  const parent = await realpath(path.dirname(outputPath));
  const output = path.join(parent, path.basename(outputPath));
  if ([baseline, variant].some(({ root }) => within(path.dirname(root), output)))
    throw new Error("Texture pack output must be outside the input dataset directories.");

  const sourceToVariant = new Map();
  const legacyGroups = new Map();
  let recipes = 0;
  let references = 0;

  function recordArt(original, personal, item) {
    const before = original.iconPath;
    const after = personal.iconPath;
    if (before === after) return;
    if (original.kind === "power")
      throw new Error("Power glyphs cannot be part of a texture pack.");
    const beforePrefix = baseline.prefix + "textures/icons/";
    const afterPrefix = variant.prefix + "textures/icons/";
    const basename =
      typeof before === "string" &&
      before.startsWith(beforePrefix) &&
      before.slice(beforePrefix.length);
    const legacy =
      typeof after === "string" && after.startsWith(afterPrefix) && after.slice(afterPrefix.length);
    if (
      !basename ||
      !sourcePng.test(basename) ||
      !legacy ||
      (legacy !== basename && !(item && replacementPng.test(legacy)))
    ) {
      throw new Error(`Unsupported icon substitution: ${before} -> ${after}`);
    }
    const existing = sourceToVariant.get(basename);
    if (existing && existing !== legacy) throw new Error(`Conflicting variant art: ${basename}`);
    sourceToVariant.set(basename, legacy);
    const typed = typeof original.id === "string" && kinds.has(original.kind);
    const lookup = JSON.stringify([
      legacy,
      typed ? original.kind : "",
      typed ? original.id : "",
      typed ? nbtKey(original.tooltip) : "",
    ]);
    const candidates = legacyGroups.get(lookup) ?? new Map();
    const tint = typed && color.test(original.dominantColor ?? "") ? original.dominantColor : null;
    if (candidates.has(basename) && candidates.get(basename) !== tint)
      throw new Error(`Conflicting canonical icon color: ${lookup}`);
    candidates.set(basename, tint);
    legacyGroups.set(lookup, candidates);
    references++;
  }

  const sameNamespace = (before, after) =>
    before === after ||
    (typeof before === "string" &&
      before.startsWith(baseline.prefix) &&
      after === variant.prefix + before.slice(baseline.prefix.length));

  function compareValue(left, right, key, item = false, shard = false) {
    if (key === "iconPath" || (key === "dominantColor" && item)) return;
    if (left === right) return;
    if ((key === "imagePath" || (key === "path" && shard)) && sameNamespace(left, right)) return;
    if (
      typeof left !== "object" ||
      !left ||
      typeof right !== "object" ||
      !right ||
      Array.isArray(left) !== Array.isArray(right)
    )
      throw new Error(`Non-image data differs at ${key}.`);
    const isItem = left.kind === "item" && typeof left.id === "string";
    if (left.iconPath !== right.iconPath) recordArt(left, right, isItem);
    const keys = Object.keys(left).filter((name) => !(isItem && name === "dominantColor"));
    const counterpart = Object.keys(right).filter((name) => !(isItem && name === "dominantColor"));
    if (
      keys.length !== counterpart.length ||
      keys.some((name, index) => counterpart[index] !== name)
    )
      throw new Error(`Non-image structure differs at ${key}.`);
    for (const name of keys) compareValue(left[name], right[name], name, isItem, shard);
  }

  const staging = await mkdtemp(path.join(parent, `.${path.basename(output)}.staging-`));
  try {
    for (const file of artifacts) {
      const personal = datasetEntries(path.join(variant.root, file))[Symbol.asyncIterator]();
      try {
        for await (const entry of datasetEntries(path.join(baseline.root, file))) {
          const next = await personal.next();
          const peer = next.value;
          if (
            next.done ||
            entry.type !== peer.type ||
            entry.key !== peer.key ||
            entry.kind !== peer.kind ||
            entry.entryKey !== peer.entryKey
          )
            throw new Error(`Dataset structures differ in ${file}.`);
          if (entry.type !== "value") continue;
          if (entry.key === "datasetVersionId" && entry.kind === "scalar") {
            if (entry.value !== baseline.id || peer.value !== variant.id)
              throw new Error(`Dataset version differs in ${file}.`);
          } else {
            compareValue(entry.value, peer.value, entry.key, false, entry.key === "shards");
          }
          if (file === "recipes.json.gz" && entry.key === "recipes") recipes++;
        }
        if (!(await personal.next()).done) throw new Error(`Variant has extra data in ${file}.`);
      } finally {
        await personal.return?.();
      }
    }
    if (!recipes) throw new Error("No recipes found in baseline dataset.");

    const objects = path.join(staging, "images");
    await mkdir(objects);
    const accepted = new Map();
    const fallback = [];
    const forward = {};
    for (const [basename, legacy] of [...sourceToVariant].sort()) {
      await regularPath(path.join(iconDir(baseline.root), basename));
      if (basename === legacy) {
        const [before, after] = await Promise.all([
          readRegular(path.join(iconDir(baseline.root), basename)),
          readRegular(path.join(iconDir(variant.root), legacy)),
        ]);
        if (!before.equals(after)) throw new Error(`Retained icon bytes differ: ${basename}`);
        continue;
      }
      if (!accepted.has(legacy)) {
        const bytes = await readRegular(path.join(iconDir(variant.root), legacy));
        if (sha256(bytes) !== replacementPng.exec(legacy)[1])
          throw new Error(`Variant icon checksum differs: ${legacy}`);
        const usable = Boolean(readTextureArt(bytes, legacy));
        accepted.set(legacy, usable);
        if (usable) await writeFile(path.join(objects, legacy), bytes);
      }
      if (accepted.get(legacy)) forward[basename] = legacy;
      else fallback.push(basename);
    }
    if (!Object.keys(forward).length) throw new Error("No usable replacement icons found.");

    const iconDigests = new Map();
    async function artKey(basename, tint) {
      if (!iconDigests.has(basename)) {
        const bytes = await readRegular(path.join(iconDir(baseline.root), basename));
        iconDigests.set(basename, sha256(bytes));
      }
      return JSON.stringify([iconDigests.get(basename), tint]);
    }

    let ambiguous = 0;
    for (const candidates of legacyGroups.values()) {
      if (candidates.size < 2) continue;
      const equivalent = new Map();
      for (const [basename, tint] of candidates) {
        const key = await artKey(basename, tint);
        const previous = equivalent.get(key);
        if (!previous || basename < previous) equivalent.set(key, basename);
      }
      const unique = new Set(equivalent.values());
      for (const basename of candidates.keys())
        if (!unique.has(basename)) candidates.delete(basename);
      if (candidates.size > 1) ambiguous++;
    }

    // 抽屉与图纸封面不保存 NBT。只有同一旧图和物品身份的所有原图都等价时，
    // 才把各个 NBT 的记录归到同一个文件名，让无 NBT 的查询也能确定原图。
    const groupsByIdentity = new Map();
    for (const [key, candidates] of legacyGroups) {
      const [legacy, kind, id] = JSON.parse(key);
      const identity = JSON.stringify([legacy, kind, id]);
      const groups = groupsByIdentity.get(identity);
      if (groups) groups.push(candidates);
      else groupsByIdentity.set(identity, [candidates]);
    }
    let equivalentIdentityGroups = 0;
    for (const groups of groupsByIdentity.values()) {
      if (groups.length < 2) continue;
      const originals = new Map(groups.flatMap((candidates) => [...candidates]));
      if (originals.size < 2) continue;
      let sharedArt;
      let representative;
      let sharedTint;
      for (const candidates of groups) {
        for (const [basename, tint] of candidates) {
          const key = await artKey(basename, tint);
          if (sharedArt && key !== sharedArt) {
            representative = undefined;
            break;
          }
          sharedArt = key;
          sharedTint = tint;
          if (!representative || basename < representative) representative = basename;
        }
        if (!representative) break;
      }
      if (!representative) continue;
      for (const candidates of groups) {
        candidates.clear();
        candidates.set(representative, sharedTint);
      }
      equivalentIdentityGroups++;
    }

    const legacy = orderedRows(legacyGroups);
    const forwardBytes = Buffer.from(`${JSON.stringify(forward)}\n`, "utf8");
    // 数组记录各占一行，保持可直接读取的紧凑 JSON。
    const legacyBytes = Buffer.from(
      `[\n${legacy.map((row) => JSON.stringify(row)).join(",\n")}\n]\n`,
      "utf8",
    );
    const manifest = {
      schemaVersion: 1,
      baselineId: baseline.id,
      baselineChecksum: baseline.checksum,
      legacyId: variant.id,
    };
    manifest.revision = revisionFor(manifest, forwardBytes, legacyBytes);
    const revisionRoot = path.join(staging, manifest.revision);
    await mkdir(revisionRoot);
    await rename(objects, path.join(revisionRoot, "images"));
    await writeFile(path.join(revisionRoot, "forward.json"), forwardBytes);
    await writeFile(path.join(revisionRoot, "legacy.json"), legacyBytes);
    await writeFile(path.join(staging, "manifest.json"), `${JSON.stringify(manifest)}\n`, "utf8");
    const stats = await validateTexturePack(staging, baseline.root, baseline.checksum);
    await requireNewOutput(output);
    await rename(staging, output);
    return {
      directory: output,
      ...stats,
      recipes,
      references,
      ambiguous,
      equivalentIdentityGroups,
      fallback,
    };
  } catch (error) {
    throw new Error(`Texture pack failed; staging retained at ${staging}: ${error.message}`, {
      cause: error,
    });
  }
}

/** 验证图包与指定主数据匹配，统计允许进入发布镜像的文件及大小。 */
export async function validateTexturePack(root, baselineDir, baselineChecksum, { copyTo } = {}) {
  await regularPath(root, true);
  const {
    schemaVersion,
    baselineId,
    baselineChecksum: declared,
    legacyId,
    revision,
  } = JSON.parse(await readRegular(path.join(root, "manifest.json"), "utf8"));
  const manifest = { schemaVersion, baselineId, baselineChecksum: declared, legacyId, revision };
  if (
    manifest.schemaVersion !== 1 ||
    manifest.baselineId !== path.basename(baselineDir) ||
    manifest.baselineChecksum !== baselineChecksum ||
    !checksum.test(baselineChecksum) ||
    !versionId.test(manifest.legacyId ?? "") ||
    manifest.legacyId === manifest.baselineId ||
    !checksum.test(manifest.revision ?? "")
  )
    throw new Error("Texture pack does not match the baseline dataset or manifest schema.");
  const revisionRoot = await regularPath(path.join(root, manifest.revision), true);
  const images = await regularPath(path.join(revisionRoot, "images"), true);
  const readIndex = async (file, maxBytes) => {
    const name = path.join(revisionRoot, file);
    const stats = await lstat(await regularPath(name));
    if (stats.size > maxBytes) throw new Error(`Oversized texture pack index: ${file}`);
    return readFile(name);
  };
  const [forwardBytes, legacyBytes] = await Promise.all([
    readIndex("forward.json", 20 * 1024 * 1024),
    readIndex("legacy.json", 80 * 1024 * 1024),
  ]);
  if (revisionFor(manifest, forwardBytes, legacyBytes) !== manifest.revision)
    throw new Error("Texture pack indexes do not match the revision.");
  const forward = JSON.parse(forwardBytes.toString("utf8"));
  const legacy = JSON.parse(legacyBytes.toString("utf8"));
  if (
    !forward ||
    typeof forward !== "object" ||
    Array.isArray(forward) ||
    !Array.isArray(legacy) ||
    !legacy.length ||
    legacy.length > 400_000
  )
    throw new Error("Invalid texture pack index.");
  // 发布包与浏览器使用同一条目上限，避免通过打包却无法加载。
  const forwardEntries = Object.entries(forward);
  if (forwardEntries.length === 0 || forwardEntries.length > 200_000)
    throw new Error("Invalid texture pack index.");
  const filenames = new Set();
  const canonical = new Set();
  for (const [name, replacement] of forwardEntries) {
    if (
      !sourcePng.test(name) ||
      typeof replacement !== "string" ||
      !replacementPng.test(replacement)
    )
      throw new Error(`Invalid texture pack mapping: ${name}`);
    canonical.add(name);
    filenames.add(replacement);
  }
  for (const row of legacy) {
    if (!Array.isArray(row) || row.length !== 6) throw new Error("Invalid legacy texture row.");
    const [name, kind, id, nbt, original, tint] = row;
    if (
      [name, kind, id, nbt, original].some((value) => typeof value !== "string") ||
      !(sourcePng.test(name) || replacementPng.test(name)) ||
      !sourcePng.test(original) ||
      !(kind === ""
        ? id === "" && nbt === "" && tint === null && name === original
        : kinds.has(kind) && id !== "") ||
      !(tint === null || (typeof tint === "string" && color.test(tint))) ||
      (sourcePng.test(name) && name !== original)
    )
      throw new Error(`Invalid legacy texture row: ${name}`);
    canonical.add(original);
  }
  await regularPath(path.join(baselineDir, "textures"), true);
  await regularPath(iconDir(baselineDir), true);
  for (const basename of canonical) await regularPath(path.join(iconDir(baselineDir), basename));
  const destination = copyTo && path.join(copyTo, manifest.revision);
  if (destination) {
    await mkdir(copyTo);
    await mkdir(destination);
    await mkdir(path.join(destination, "images"));
  }
  let imageBytes = 0;
  for (const filename of filenames) {
    const bytes = await readRegular(path.join(images, filename));
    if (sha256(bytes) !== replacementPng.exec(filename)[1])
      throw new Error(`Texture pack image does not match its filename: ${filename}`);
    imageBytes += bytes.length;
    if (destination) await writeFile(path.join(destination, "images", filename), bytes);
  }
  if (destination) {
    await writeFile(path.join(destination, "forward.json"), forwardBytes);
    await writeFile(path.join(destination, "legacy.json"), legacyBytes);
    await writeFile(path.join(copyTo, "manifest.json"), `${JSON.stringify(manifest)}\n`, "utf8");
  }
  return {
    ...manifest,
    images: filenames.size,
    replacements: forwardEntries.length,
    legacyRows: legacy.length,
    imageBytes,
    indexBytes: forwardBytes.length + legacyBytes.length,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: {
      "baseline-dir": { type: "string" },
      "variant-dir": { type: "string" },
      "output-root": { type: "string" },
    },
  });
  const result = await buildTexturePack({
    baselineDir: values["baseline-dir"],
    variantDir: values["variant-dir"],
    outputRoot: values["output-root"],
  });
  console.log(JSON.stringify(result));
}
