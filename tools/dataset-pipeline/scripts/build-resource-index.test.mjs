import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { identitySearchText } from "../../../src/lib/search/name-aliases.mjs";

const normalizeScript = fileURLToPath(new URL("./normalize-oracle-export.mjs", import.meta.url));
const resourceIndexScript = fileURLToPath(new URL("./build-resource-index.mjs", import.meta.url));

/** Both scripts work at import time, so they run as the pipeline runs them: normalize, then index. */
function normalizeAndIndex(rawExport) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "resource-index-"));
  const input = path.join(dir, "oracle-export.json");
  const output = path.join(dir, "recipes.json");
  fs.writeFileSync(input, JSON.stringify(rawExport));
  const env = { ...process.env, GTNH_DATASET_VERSION_ID: "test-fixture", GTNH_DATASET_VERSION_LABEL: "test" };
  execFileSync(process.execPath, [normalizeScript, input, output], { env, stdio: "pipe" });
  execFileSync(process.execPath, [resourceIndexScript, output], { env, stdio: "pipe" });
  const dataset = JSON.parse(fs.readFileSync(output, "utf8"));
  fs.rmSync(dir, { recursive: true, force: true });
  return dataset;
}

function indexNormalizedDataset(dataset) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "resource-index-normalized-"));
  const input = path.join(dir, "recipes.json.gz");
  try {
    fs.writeFileSync(input, gzipSync(JSON.stringify(dataset)));
    execFileSync(process.execPath, [resourceIndexScript, input], { stdio: "pipe" });
    return JSON.parse(gunzipSync(fs.readFileSync(input)).toString("utf8"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function fluid(id, amount, displayName) {
  return { kind: "fluid", id, amount, displayName };
}

function item(id, amount, displayName) {
  return { kind: "item", id, amount, displayName };
}

const ASH = "gregtech:gt.metaitem.01@2815";

/**
 * Two GTNH recipes that both take plain Water. The Chemical Reactor's
 * Fertilizer recipe registers Distilled Water as a substitute for its Water
 * (`mAltFluidInputs`); the Distillery's Water to Distilled Water recipe takes
 * Water and nothing else. The Fertilizer's ash slot is an ore dictionary group,
 * which IS a property of the item and belongs in the index.
 */
const RAW_EXPORT = {
  schemaVersion: 1,
  exporter: "gtnh-oracle",
  format: "dev.gtnhplanner.oracle.v1",
  generatedAt: "2026-10-16T12:00:00.000Z",
  minecraftVersion: "1.7.10",
  loadedMods: [],
  adapters: [],
  recipeCount: 2,
  domains: [
    {
      id: "gregtech",
      recipeMaps: [
        {
          id: "gt.recipe.chemicalreactor",
          name: "Chemical Reactor",
          sourceClass: "gregtech.api.recipe.RecipeMap",
          catalysts: [],
          recipes: [
            {
              id: "fertilizer",
              enabled: true,
              durationTicks: 200,
              eut: 30,
              itemInputs: [
                item("gregtech:gt.metaitem.01@2823", 1, "Calcite Dust"),
                {
                  kind: "oreDictionary",
                  names: ["dustAsh"],
                  amount: 3,
                  alternatives: [item(ASH, 3, "Ashes"), item("forestry:ash", 3, "Ash")],
                },
              ],
              itemOutputs: [item("cropsnh:fertilizer", 1, "Fertilizer")],
              fluidInputs: [
                {
                  ...fluid("water", 1000, "Water"),
                  alternatives: [fluid("water", 1000, "Water"), fluid("ic2distilledwater", 1000, "Distilled Water")],
                },
              ],
              fluidOutputs: [],
              nonConsumedInputs: [],
            },
          ],
        },
        {
          id: "gt.recipe.distillery",
          name: "Distillery",
          sourceClass: "gregtech.api.recipe.RecipeMap",
          catalysts: [],
          recipes: [
            {
              id: "distilled-water",
              enabled: true,
              durationTicks: 25,
              eut: 7,
              itemInputs: [],
              itemOutputs: [],
              fluidInputs: [fluid("water", 10, "Water")],
              fluidOutputs: [fluid("ic2distilledwater", 10, "Distilled Water")],
              nonConsumedInputs: [],
            },
          ],
        },
      ],
    },
  ],
};

describe("the resource index keeps a slot's substitutes on its recipe", () => {
  let dataset;

  beforeAll(() => {
    dataset = normalizeAndIndex(RAW_EXPORT);
  });

  afterAll(() => {
    dataset = undefined;
  });

  const recipeFor = (output) =>
    dataset.recipes.find((recipe) => recipe.outputs.some((entry) => entry.id === output));
  const indexed = (kind, id) =>
    dataset.resourceIndex.find((entry) => entry.kind === kind && entry.id === id);

  it("gives Water no alternatives, so no Water slot is served Distilled Water", () => {
    // The server hands every slot without choices of its own the index entry's
    // (hydrateResource). Water carrying the Fertilizer slot's Distilled Water
    // made the Distillery read Distilled Water to Distilled Water.
    expect(indexed("fluid", "water")).toBeDefined();
    expect(indexed("fluid", "water").alternatives).toBeUndefined();
  });

  it("keeps the Distillery on Water alone", () => {
    const distillery = recipeFor("ic2distilledwater");

    expect(distillery.inputs.map((input) => [input.id, input.alternatives])).toEqual([
      ["water", undefined],
    ]);
  });

  it("still lets the Fertilizer slot take Distilled Water", () => {
    const water = recipeFor("cropsnh:fertilizer").inputs.find((input) => input.id === "water");

    expect(water.alternatives?.map((entry) => entry.id)).toEqual(["water", "ic2distilledwater"]);
  });

  it("keeps an ore dictionary group's members, which belong to the item", () => {
    expect(indexed("item", "oredict:dustAsh")?.alternatives?.map((entry) => entry.id)).toEqual([
      ASH,
      "forestry:ash",
    ]);
  });
});

describe("concrete item membership comes from the exported root ore dictionary", () => {
  const steelId = "gregtech:gt.metaitem.01@17305";
  const steel = item(steelId, 1, "钢板");

  it("carries the real plateSteel membership through raw normalization into both catalogs", () => {
    const dataset = normalizeAndIndex({ domains: [
      { id: "oreDictionary", entries: { plateSteel: [steel] } },
      { id: "gregtech", recipeMaps: [{ id: "gt.recipe.metalbender", name: "卷板机", catalysts: [], recipes: [{
        id: "steel-plate", durationTicks: 20, eut: 30, itemInputs: [], itemOutputs: [steel],
      }] }] },
    ] });
    for (const catalog of [dataset.resources, dataset.resourceIndex]) {
      const entry = catalog.find((resource) => resource.kind === "item" && resource.id === steelId);
      expect(entry).toMatchObject({ id: steelId, displayName: "钢板", localizedNames: { "zh-CN": "钢板" }, oreDictionary: ["plateSteel"] });
      expect(entry.localizedNames["en-US"]).toBeUndefined();
      expect(identitySearchText(entry)).toContain("plate Steel");
      expect(entry.alternatives).toBeUndefined();
    }
  });

  it("recovers normalized gzip input, unions names once and preserves concrete resource metadata", () => {
    const alternative = { kind: "item", id: "test:other-steel", displayName: "另一种钢板" };
    const canonicalSteel = { ...steel, oreDictionary: ["knownSteel", "plateSteel"], localizedNames: { "zh-CN": "钢板" }, searchAliases: ["钢片"], alternatives: [alternative], customMetadata: { retained: true } };
    const sameIdFluid = fluid(steelId, 1, "同名注册 ID 的流体");
    const pseudo = item("oredict:plateSteel", 1, "钢板矿辞");
    const choice = item("choice:test", 1, "配方选择");
    const input = {
      datasetVersionId: "membership-fixture", customRoot: { retained: true },
      resources: [canonicalSteel, sameIdFluid, pseudo, choice],
      oreDictionary: { plateSteel: [steelId, steelId], itemPlate: [steelId], notConcrete: [pseudo.id, choice.id] },
      recipes: [{ id: "membership-recipe", inputs: [], outputs: [steel, sameIdFluid, pseudo, choice] }],
    };
    const dataset = indexNormalizedDataset(input);
    expect(dataset.customRoot).toEqual(input.customRoot);
    expect(dataset.oreDictionary).toEqual(input.oreDictionary);
    expect(dataset.recipes).toEqual(input.recipes);
    expect(dataset.resources[0]).toEqual({ ...canonicalSteel, oreDictionary: ["knownSteel", "plateSteel", "itemPlate"] });
    expect(dataset.resources.slice(1)).toEqual(input.resources.slice(1));
    const indexedSteel = dataset.resourceIndex.find((resource) => resource.kind === "item" && resource.id === steelId);
    expect(indexedSteel).toMatchObject({ oreDictionary: ["knownSteel", "plateSteel", "itemPlate"], localizedNames: canonicalSteel.localizedNames, searchAliases: canonicalSteel.searchAliases, alternatives: [alternative] });
    for (const resource of dataset.resourceIndex.filter((entry) => entry !== indexedSteel)) expect(resource.oreDictionary).toBeUndefined();
  });

  it("enriches a concrete recipe resource even when the canonical catalog lacks it", () => {
    const dataset = indexNormalizedDataset({ resources: [], oreDictionary: { plateSteel: [steelId] }, recipes: [{ id: "r", inputs: [], outputs: [steel] }] });
    expect(dataset.resources).toEqual([]);
    expect(dataset.resourceIndex[0]).toMatchObject({ kind: "item", id: steelId, oreDictionary: ["plateSteel"] });
  });
});
