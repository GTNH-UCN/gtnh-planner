import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { PNG } from "pngjs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { computeDatasetChecksum } from "../dataset-pipeline/scripts/dataset-checksum.mjs";
import { buildTexturePack, validateTexturePack } from "./build-texture-pack.mjs";

const icon = (number) => `icon-${String(number).padStart(16, "0")}.png`;
const art = (red, alpha = 255) =>
  PNG.sync.write({
    width: 1,
    height: 1,
    data: Buffer.from([red, 40, 50, alpha]),
  });
const variantName = (bytes) => `item-${createHash("sha256").update(bytes).digest("hex")}.png`;
let root;
beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "texture-pack-"));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

async function dataset(folder, id, images, refs, amount = 2) {
  const dir = path.join(folder, id);
  const imagesDir = path.join(dir, "textures", "icons");
  await mkdir(imagesDir, { recursive: true });
  for (const [name, bytes] of images) await writeFile(path.join(imagesDir, name), bytes);
  const iconPath = (name) => `/datasets/gtnh/${id}/textures/icons/${name}`;
  const slots = refs.map(([name, nbt]) => ({
    kind: "item",
    id: "fixture:material",
    amount,
    iconPath: iconPath(name),
    dominantColor: "#801000",
    ...(nbt ? { tooltip: [nbt] } : {}),
  }));
  const recipe = {
    id: "fixture",
    inputs: slots,
    outputs: [],
    nei: { iconPath: iconPath(icon(5)) },
  };
  const recipePath = `/datasets/gtnh/${id}/recipes-shards/0000.json.gz`;
  const data = {
    "recipes.json.gz": { datasetVersionId: id, recipes: [recipe] },
    "recipe-index.json.gz": { datasetVersionId: id, shards: [{ path: recipePath }] },
    "resource-index.json.gz": { datasetVersionId: id, resources: slots },
    "recipe-lookup-index.json.gz": { datasetVersionId: id, recipeIds: ["fixture"] },
  };
  for (const [file, value] of Object.entries(data))
    await writeFile(path.join(dir, file), gzipSync(JSON.stringify(value)));
  const checksum = await computeDatasetChecksum(dir);
  await writeFile(
    path.join(folder, "datasets.manifest.json"),
    JSON.stringify({ schemaVersion: 1, versions: [{ id, checksumSha256: checksum }] }),
    "utf8",
  );
  return { dir, checksum };
}

async function fixture(name, { amount, equivalent = false } = {}) {
  const folder = path.join(root, name);
  const replacement = art(180);
  const transparent = art(155, 0);
  const changed = variantName(replacement);
  const blank = variantName(transparent);
  const retained = art(90);
  const nbt = ["NBT: {Material:1}", "NBT: {Material:2}"];
  const baseline = await dataset(
    path.join(folder, "original"),
    "local-fixture",
    [
      [icon(1), art(equivalent ? 60 : 50)],
      [icon(2), art(60)],
      [icon(3), art(60)],
      [icon(4), art(80)],
      [icon(5), retained],
    ],
    [[icon(1), nbt[0]], [icon(2), nbt[1]], [icon(3), nbt[1]], [icon(4)]],
  );
  const variant = await dataset(
    path.join(folder, "personal"),
    "fixture-personal-v1",
    [
      [changed, replacement],
      [blank, transparent],
      [icon(5), retained],
    ],
    [[changed, nbt[0]], [changed, nbt[1]], [changed, nbt[1]], [blank]],
    amount,
  );
  const outputRoot = path.join(folder, "pack");
  return { baseline, variant, outputRoot, changed, nbt };
}

it("preserves precise NBT, collapses equal original bytes and falls back for a blank PNG", async () => {
  const { baseline, variant, outputRoot, changed, nbt } = await fixture("match");
  const result = await buildTexturePack({
    baselineDir: baseline.dir,
    variantDir: variant.dir,
    outputRoot,
  });
  expect(result).toMatchObject({
    baselineChecksum: baseline.checksum,
    recipes: 1,
    images: 1,
    replacements: 3,
    ambiguous: 0,
    equivalentIdentityGroups: 0,
    fallback: [icon(4)],
  });
  const dir = path.join(outputRoot, result.revision);
  const json = async (file) => JSON.parse(await readFile(path.join(dir, file), "utf8"));
  expect(await json("forward.json")).toEqual({
    [icon(1)]: changed,
    [icon(2)]: changed,
    [icon(3)]: changed,
  });
  expect((await json("legacy.json")).filter(([name]) => name === changed)).toEqual([
    [changed, "item", "fixture:material", JSON.stringify([nbt[0]]), icon(1), "#801000"],
    [changed, "item", "fixture:material", JSON.stringify([nbt[1]]), icon(2), "#801000"],
  ]);
  expect(await json("legacy.json")).toContainEqual([icon(5), "", "", "", icon(5), null]);
  expect(await readdir(path.join(dir, "images"))).toEqual([changed]);

  // 发布只复制经过验证的图片，不会夹带同目录的其他内容。
  await writeFile(path.join(dir, "images", "unreferenced.png"), art(33));
  const copyTo = path.join(path.dirname(outputRoot), "copy");
  await validateTexturePack(outputRoot, baseline.dir, baseline.checksum, { copyTo });
  expect(await readdir(path.join(copyTo, result.revision, "images"))).toEqual([changed]);
  await writeFile(path.join(dir, "images", changed), art(33));
  await expect(validateTexturePack(outputRoot, baseline.dir, baseline.checksum)).rejects.toThrow(
    "image does not match its filename",
  );
});

it("allows a no-NBT lookup when distinct NBT rows point to equivalent original artwork", async () => {
  const { baseline, variant, outputRoot, changed, nbt } = await fixture("equivalent-nbt", {
    equivalent: true,
  });
  const result = await buildTexturePack({
    baselineDir: baseline.dir,
    variantDir: variant.dir,
    outputRoot,
  });
  const legacy = JSON.parse(
    await readFile(path.join(outputRoot, result.revision, "legacy.json"), "utf8"),
  );
  expect(legacy.filter(([name]) => name === changed)).toEqual(
    nbt.map((line) => [
      changed,
      "item",
      "fixture:material",
      JSON.stringify([line]),
      icon(1),
      "#801000",
    ]),
  );
  expect(result.equivalentIdentityGroups).toBe(1);
});

it("rejects variants that modified non-image data", async () => {
  const { baseline, variant, outputRoot } = await fixture("changed-recipe", { amount: 3 });
  await expect(
    buildTexturePack({ baselineDir: baseline.dir, variantDir: variant.dir, outputRoot }),
  ).rejects.toThrow("Non-image data differs at amount");
  await expect(readdir(outputRoot)).rejects.toMatchObject({ code: "ENOENT" });
});
