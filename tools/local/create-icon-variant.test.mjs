import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildDataset } from "./build-dataset.mjs";
import { createIconVariant } from "./create-icon-variant.mjs";
import { readDatasetJson } from "../dataset-pipeline/scripts/dataset-json-stream.mjs";
import { validateDatasetVersion } from "./validate-dataset.mjs";

const version = "local-icon-fixture";
const personalVersion = "local-icon-fixture-personal";
const filenames = {
  plate: "plate-111111111111.png",
  motor: "motor-222222222222.png",
  fallback: "fallback-333333333333.png",
  water: "water-444444444444.png",
};
const keys = {
  plate: "test:plate@0#",
  motor: "test:motor@0#",
  fallback: "test:fallback@0#",
};
let folder;
let baselineDir;
let baselineIcons;
let renderedIcons;
let baseline;
let ordinal = 0;

function png(red, green, blue, alpha = 255) {
  const result = new PNG({ width: 4, height: 4 });
  for (let index = 0; index < 16; index++) result.data.set([red, green, blue, alpha], index * 4);
  return PNG.sync.write(result);
}

beforeAll(async () => {
  folder = await fs.mkdtemp(path.join(os.tmpdir(), "icon-variant-"));
  baselineIcons = path.join(folder, "original-icons");
  renderedIcons = path.join(folder, "personal-icons");
  await fs.mkdir(baselineIcons);
  await fs.mkdir(renderedIcons);
  const map = Object.fromEntries(Object.entries(keys).map(([name, key]) => [key, filenames[name]]));
  for (const [index, name] of Object.keys(filenames).entries()) {
    await fs.writeFile(path.join(baselineIcons, filenames[name]), png(180, 30 + index, 50));
    await fs.writeFile(path.join(renderedIcons, filenames[name]), png(10, 130 + index, 220));
  }
  for (const directory of [baselineIcons, renderedIcons]) {
    await fs.writeFile(path.join(directory, "icon-map.json"), JSON.stringify(map), "utf8");
    await fs.writeFile(
      path.join(directory, "fluid-icon-map.json"),
      JSON.stringify({ "water#": filenames.water }),
      "utf8",
    );
  }
  const item = (name) => ({
    kind: "item",
    id: `test:${name}`,
    displayName: `${name} 中文`,
    localizedNames: { "zh-CN": `${name} 中文`, "en-US": `${name} English` },
    iconPath: `/datasets/gtnh/${version}/textures/rendered/${filenames[name]}`,
  });
  const plate = item("plate");
  const motor = item("motor");
  const fallback = item("fallback");
  const water = {
    kind: "fluid",
    id: "water",
    displayName: "水",
    iconPath: `/datasets/gtnh/${version}/textures/rendered/${filenames.water}`,
  };
  const fixture = {
    schemaVersion: 1,
    datasetVersionId: version,
    gtnhVersion: "2.9.2",
    generatedAt: "2026-12-04T00:00:00.000Z",
    sourceInfo: { sourceId: "gtnh-oracle", notes: "基准来源保留" },
    resources: [plate, motor, fallback, water],
    recipes: [
      {
        id: "original-recipe-id",
        kind: "machine",
        machineType: "Bending Machine",
        minimumTier: "LV",
        durationTicks: 20,
        eut: 30,
        inputs: [{ ...plate, amount: 2, alternatives: [motor] }],
        outputs: [
          { ...water, amount: 1000 },
          { ...fallback, amount: 1 },
        ],
        runtimeCalculation: {
          status: "computed",
          oracleEligible: true,
          variants: [{ durationTicks: 5, eut: 120, outputs: [{ ...plate, amount: 2 }] }],
        },
      },
    ],
    recipeMaps: ["Bending Machine"],
    recipeMapIcons: [{ recipeMap: "Bending Machine", resource: motor }],
    machineHandlerIcons: [
      { familyId: "single:test", resource: motor, tiers: [{ tier: "LV", resource: plate }] },
    ],
    unknownFutureField: {
      names: ["保持😀", "original-recipe-id", `/datasets/gtnh/${version}/this-is-player-text`],
      dominantColor: "#123456",
    },
  };
  const source = path.join(folder, "source.json");
  await fs.writeFile(source, JSON.stringify(fixture), "utf8");
  const root = path.join(folder, "baseline");
  await buildDataset({
    dataset: source,
    "rendered-icons": baselineIcons,
    "output-root": root,
    version,
    label: "2.9.2",
  });
  baselineDir = path.join(root, version);
  baseline = await readDatasetJson(path.join(baselineDir, "recipes.json.gz"));
}, 30_000);

afterAll(async () => {
  if (folder) await fs.rm(folder, { recursive: true, force: true });
});

function options(overrides = {}) {
  return {
    baselineDir,
    baselineIcons,
    renderedIcons,
    outputRoot: path.join(folder, `variant-${ordinal++}`),
    version: personalVersion,
    ...overrides,
  };
}

async function personalCopy() {
  const directory = path.join(folder, `icons-${ordinal++}`);
  await fs.cp(renderedIcons, directory, { recursive: true });
  return directory;
}

function normalized(value) {
  if (Array.isArray(value)) return value.map(normalized);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(
        ([key]) =>
          !(value.kind === "item" && ["iconPath", "dominantColor", "iconAtlas"].includes(key)),
      )
      .map(([key, child]) => [
        key,
        key === "datasetVersionId"
          ? "<dataset>"
          : ["iconPath", "path"].includes(key) && typeof child === "string"
            ? child.replace(`/datasets/gtnh/${personalVersion}/`, `/datasets/gtnh/${version}/`)
            : normalized(child),
      ]),
  );
}

async function iconBytes(root, publicPath, id) {
  return fs.readFile(path.join(root, publicPath.slice(`/datasets/gtnh/${id}/`.length)));
}

describe("item icon dataset variants", () => {
  it("preserves recipe IDs, calculations, names and unknown fields while replacing nested item and machine art", async () => {
    const config = options();
    const sourceBefore = await fs.readFile(path.join(baselineDir, "recipes.json.gz"));
    const report = await createIconVariant(config);
    const dir = path.join(config.outputRoot, personalVersion);
    const output = await readDatasetJson(path.join(dir, "recipes.json.gz"));
    expect(normalized(output)).toEqual(normalized(baseline));
    expect(output.datasetVersionId).toBe(personalVersion);
    expect(output.recipes[0].id).toBe("original-recipe-id");
    expect(output.unknownFutureField).toEqual(baseline.unknownFutureField);
    expect(report).toMatchObject({ recipesCompared: 1, nonImageDifferences: 0 });
    for (const entry of [
      output.resources[0],
      output.recipes[0].inputs[0],
      output.recipes[0].inputs[0].alternatives[0],
      output.recipes[0].runtimeCalculation.variants[0].outputs[0],
      output.recipeMapIcons[0].resource,
      output.machineHandlerIcons[0].tiers[0].resource,
    ]) {
      expect(entry.iconPath).toContain(`/datasets/gtnh/${personalVersion}/textures/`);
      expect(entry.dominantColor).not.toBe(baseline.resources[0].dominantColor);
    }
    expect(await iconBytes(dir, output.resources[0].iconPath, personalVersion)).toEqual(
      await fs.readFile(path.join(renderedIcons, filenames.plate)),
    );
    const originalWater = baseline.resources.find((entry) => entry.kind === "fluid");
    const water = output.resources.find((entry) => entry.kind === "fluid");
    expect(water.dominantColor).toBe(originalWater.dominantColor);
    expect(await iconBytes(dir, water.iconPath, personalVersion)).toEqual(
      await iconBytes(baselineDir, originalWater.iconPath, version),
    );
    expect(await fs.readFile(path.join(baselineDir, "recipes.json.gz"))).toEqual(sourceBefore);
    for (const name of ["resource-index", "recipe-index", "recipe-lookup-index"]) {
      const original = await readDatasetJson(path.join(baselineDir, `${name}.json.gz`));
      const changed = await readDatasetJson(path.join(dir, `${name}.json.gz`));
      expect(normalized(changed)).toEqual(normalized(original));
    }
    expect(await validateDatasetVersion(dir)).toMatchObject({ recipes: 1 });
  }, 30_000);

  it("preserves baseline art when personal images are absent or fully transparent", async () => {
    const icons = await personalCopy();
    await fs.rm(path.join(icons, filenames.plate));
    await fs.writeFile(path.join(icons, filenames.motor), png(0, 0, 0, 0));
    const config = options({ renderedIcons: icons });
    const report = await createIconVariant(config);
    expect(report.fallbackImages).toHaveLength(2);
    expect(new Set(report.fallbackImages.map((entry) => entry.reason))).toEqual(
      new Set(["missing-personal-icon", "blank-or-missing-texture"]),
    );
    const dir = path.join(config.outputRoot, personalVersion);
    const output = await readDatasetJson(path.join(dir, "recipes.json.gz"));
    for (const id of ["test:plate", "test:motor"]) {
      const original = baseline.resources.find((entry) => entry.id === id);
      const resource = output.resources.find((entry) => entry.id === id);
      expect(resource.dominantColor).toBe(original.dominantColor);
      expect(await iconBytes(dir, resource.iconPath, personalVersion)).toEqual(
        await iconBytes(baselineDir, original.iconPath, version),
      );
    }
    expect(normalized(output)).toEqual(normalized(baseline));
  }, 30_000);

  it("preserves an identical item's color and rejects opaque purple-black checker replacements", async () => {
    const icons = await personalCopy();
    await fs.copyFile(path.join(baselineIcons, filenames.plate), path.join(icons, filenames.plate));
    const checker = new PNG({ width: 4, height: 4 });
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const color = (x + y) % 2 === 0 ? [255, 0, 255, 255] : [0, 0, 0, 255];
        checker.data.set(color, (y * 4 + x) * 4);
      }
    }
    await fs.writeFile(path.join(icons, filenames.motor), PNG.sync.write(checker));
    const config = options({ renderedIcons: icons });
    const report = await createIconVariant(config);
    expect(report.unchangedItemImages).toBe(1);
    expect(report.fallbackImages).toHaveLength(1);
    const dir = path.join(config.outputRoot, personalVersion);
    const output = await readDatasetJson(path.join(dir, "recipes.json.gz"));
    for (const id of ["test:plate", "test:motor"]) {
      const original = baseline.resources.find((entry) => entry.id === id);
      const resource = output.resources.find((entry) => entry.id === id);
      expect(resource.dominantColor).toBe(original.dominantColor);
      expect(await iconBytes(dir, resource.iconPath, personalVersion)).toEqual(
        await iconBytes(baselineDir, original.iconPath, version),
      );
    }
  }, 30_000);

  it("accepts legitimate fully black opaque item art", async () => {
    const icons = await personalCopy();
    const black = png(0, 0, 0);
    await fs.writeFile(path.join(icons, filenames.plate), black);
    const config = options({ renderedIcons: icons });
    const report = await createIconVariant(config);
    expect(report.fallbackImages).toEqual([]);
    const dir = path.join(config.outputRoot, personalVersion);
    const output = await readDatasetJson(path.join(dir, "recipes.json.gz"));
    expect(await iconBytes(dir, output.resources[0].iconPath, personalVersion)).toEqual(black);
  }, 30_000);

  it("uses a new image URL when personal pixels change under the same variant ID", async () => {
    const first = options();
    await createIconVariant(first);
    const icons = await personalCopy();
    await fs.writeFile(path.join(icons, filenames.plate), png(50, 230, 80));
    const second = options({ renderedIcons: icons });
    await createIconVariant(second);
    const a = await readDatasetJson(
      path.join(first.outputRoot, personalVersion, "recipes.json.gz"),
    );
    const b = await readDatasetJson(
      path.join(second.outputRoot, personalVersion, "recipes.json.gz"),
    );
    expect(a.resources[0].iconPath).not.toBe(b.resources[0].iconPath);
  }, 30_000);

  it("points standalone manifest defaults at the only personal version", async () => {
    const root = path.join(folder, `manifest-baseline-${ordinal++}`);
    await fs.cp(path.dirname(baselineDir), root, { recursive: true });
    const manifestFile = path.join(root, "datasets.manifest.json");
    const manifest = JSON.parse(await fs.readFile(manifestFile, "utf8"));
    manifest.latestStableVersion = version;
    manifest.latestDailyVersion = version;
    await fs.writeFile(manifestFile, JSON.stringify(manifest), "utf8");
    const config = options({ baselineDir: path.join(root, version) });
    await createIconVariant(config);
    const output = JSON.parse(
      await fs.readFile(path.join(config.outputRoot, "datasets.manifest.json"), "utf8"),
    );
    expect(output.latestStableVersion).toBe(personalVersion);
    expect(output.latestDailyVersion).toBe(personalVersion);
    expect(output.versions.map((entry) => entry.id)).toEqual([personalVersion]);
    expect(JSON.parse(await fs.readFile(manifestFile, "utf8"))).toEqual(manifest);
  }, 30_000);

  it("refuses to overwrite an existing output directory", async () => {
    const config = options();
    await fs.mkdir(config.outputRoot);
    await fs.writeFile(path.join(config.outputRoot, "keep.txt"), "保留", "utf8");
    await expect(createIconVariant(config)).rejects.toThrow(/exist/i);
    expect(await fs.readFile(path.join(config.outputRoot, "keep.txt"), "utf8")).toBe("保留");
  });

  it("rejects a personal icon map escaping its source directory", async () => {
    const icons = await personalCopy();
    const map = { [keys.plate]: "../outside.png" };
    await fs.writeFile(path.join(icons, "icon-map.json"), JSON.stringify(map), "utf8");
    const config = options({ renderedIcons: icons });
    await expect(createIconVariant(config)).rejects.toThrow();
    await expect(fs.stat(config.outputRoot)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("rejects source icon symlinks instead of following them", async () => {
    const icons = await personalCopy();
    await fs.rm(path.join(icons, filenames.plate));
    await fs.symlink(path.join(baselineIcons, filenames.plate), path.join(icons, filenames.plate));
    await expect(createIconVariant(options({ renderedIcons: icons }))).rejects.toThrow();
  });

  it("fails on conflicting personal images sharing one finalized baseline icon", async () => {
    const oldIcons = path.join(folder, `old-alias-${ordinal++}`);
    await fs.cp(baselineIcons, oldIcons, { recursive: true });
    const oldMap = JSON.parse(await fs.readFile(path.join(oldIcons, "icon-map.json"), "utf8"));
    oldMap["test:plate-alias@0#"] = filenames.plate;
    await fs.writeFile(path.join(oldIcons, "icon-map.json"), JSON.stringify(oldMap), "utf8");
    const icons = await personalCopy();
    const newMap = JSON.parse(await fs.readFile(path.join(icons, "icon-map.json"), "utf8"));
    newMap["test:plate-alias@0#"] = "alias-555555555555.png";
    await fs.writeFile(path.join(icons, "alias-555555555555.png"), png(50, 220, 20));
    await fs.writeFile(path.join(icons, "icon-map.json"), JSON.stringify(newMap), "utf8");
    const config = options({ baselineIcons: oldIcons, renderedIcons: icons });
    await assert.rejects(createIconVariant(config), /conflict|ambig/i);
  });
});
