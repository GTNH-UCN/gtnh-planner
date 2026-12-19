import { beforeEach, describe, expect, it, vi } from "vitest";
import { getRecipeDatasetRecipe, getRecipeDatasetRecipeIds, resolveRecipeDatasetRecipes } from "@/lib/datasets/browser-loader";
import type { DatasetVersion } from "@/lib/datasets";
import { PROJECT_SCHEMA_VERSION, type FactoryProject, type Recipe } from "@/lib/model/types";
import { applyMachineHandlerToRecipe } from "@/lib/model/recipe-rules";
import { parseFactoryProjectJson, serializeFactoryProject } from "@/lib/import-export";
import { downloadPlanFile, hydrateImportedProjectRecipes, looksLikePlanJson } from "./open-plan-file";

vi.mock("@/lib/datasets/browser-loader", () => ({
  getRecipeDatasetRecipe: vi.fn(),
  getRecipeDatasetRecipeIds: vi.fn(),
  queryRecipeDatasetRecipes: vi.fn(),
  resolveRecipeDatasetRecipes: vi.fn(),
}));

const version: DatasetVersion = {
  id: "test", gtnhVersion: "2.9", channel: "stable", publishedAt: "test",
  manifestPath: "/manifest.json", recipeDatasetPath: "/recipes.json",
  sourceInfo: { sourceId: "gtnh-oracle", generatedAt: "test" },
};

function importedProject(recipe: Recipe, machineHandlerId: string): FactoryProject {
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION, id: "imported", name: "Imported", fuelProfiles: [],
    recipes: [recipe], edges: [],
    nodes: [{ id: "card", recipeId: recipe.id, machineHandlerId, machineCount: 1, parallel: 1,
      enabled: true, overclockTier: "LV", position: { x: 0, y: 0 } }],
  };
}

async function hydrateRecipe(recipe: Recipe, machineHandlerId: string, incoming: Recipe = { ...recipe, id: "new-recipe" }) {
  vi.mocked(getRecipeDatasetRecipeIds).mockResolvedValue([incoming.id]);
  vi.mocked(resolveRecipeDatasetRecipes).mockResolvedValue({
    matches: [{ importedId: recipe.id, recipeId: incoming.id, exact: true }],
  });
  vi.mocked(getRecipeDatasetRecipe).mockResolvedValue(incoming);
  return hydrateImportedProjectRecipes(importedProject(recipe, machineHandlerId), version);
}

describe("open-plan-file", () => {
  beforeEach(() => vi.resetAllMocks());

  it.each([
    ["钢板产线", "钢板产线.json"],
    ["LV / 铜线: 2", "lv-铜线-2.json"],
    ["My Oil Line", "my-oil-line.json"],
  ])("导出文件保留计划名中的文字和数字：%s", async (name, expected) => {
    const anchor = { download: "", click: vi.fn() };
    vi.stubGlobal("document", { createElement: () => anchor });
    try {
      await downloadPlanFile({
        schemaVersion: PROJECT_SCHEMA_VERSION, id: "plan", name, fuelProfiles: [],
        recipes: [], edges: [], nodes: [],
      });
      expect(anchor.click).toHaveBeenCalledOnce();
      expect(anchor.download).toBe(expected);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("tells a plan file's JSON from a link or a code", () => {
    expect(looksLikePlanJson('{"schemaVersion":1}')).toBe(true);
    expect(looksLikePlanJson('  \n {"name":"x"}')).toBe(true);
    expect(looksLikePlanJson("gtnh1.abc")).toBe(false);
    expect(looksLikePlanJson("https://gtnhplanner.com/#p=gtnh1.abc")).toBe(false);
  });

  it.each(["industrial-bending-machine", "machine:gregtech:gt.blockmachines@15553"])(
    "preserves machine choice %s when content matching migrates an imported recipe",
    async (machineHandlerId) => {
      const recipe: Recipe = {
        id: "old-recipe", name: "Plate", machineType: "Bending Machine", minimumTier: "LV",
        durationTicks: 20, eut: 32, inputs: [], outputs: [{ kind: "item", id: "plate", amount: 1 }],
        machineHandlers: [
          { id: "single:bender", label: "Bending Machine", machineType: "Bending Machine", minimumTier: "LV" },
          { id: "machine:gregtech:gt.blockmachines@15553", legacyIds: ["industrial-bending-machine"],
            label: "工业卷板机", machineType: "Industrial Bending Machine", minimumTier: "LV" },
        ],
      };
      const { project, migratedRecipes } = await hydrateRecipe(recipe, machineHandlerId);
      expect(migratedRecipes).toMatchObject([{ fromId: recipe.id, toId: "new-recipe", exact: true }]);
      expect(project.nodes[0]).toMatchObject({ recipeId: "new-recipe",
        machineHandlerId: "machine:gregtech:gt.blockmachines@15553" });
      expect(applyMachineHandlerToRecipe(project.recipes[0]!, project.nodes[0]!).machineType)
        .toBe("Industrial Bending Machine");
    },
  );

  it.each(["auto-workbench", "shaped-crafting"])(
    "keeps synthesized crafting choice %s during imported recipe migration",
    async (machineHandlerId) => {
      const recipe: Recipe = {
        id: "old-crafting", name: "Craft", machineType: "Shaped Crafting", minimumTier: "LV",
        durationTicks: 1, eut: 0, inputs: [], outputs: [{ kind: "item", id: "plate", amount: 1 }],
      };
      const { project } = await hydrateRecipe(recipe, machineHandlerId);
      expect(project.nodes[0]).toMatchObject({ recipeId: "new-recipe", machineHandlerId });
    },
  );

  it("drops a machine choice the migrated recipe cannot run", async () => {
    const recipe: Recipe = {
      id: "old-recipe", name: "Plate", machineType: "Bending Machine", minimumTier: "LV",
      durationTicks: 20, eut: 32, inputs: [], outputs: [{ kind: "item", id: "plate", amount: 1 }],
    };
    const { project } = await hydrateRecipe(recipe, "unavailable-machine");
    expect(project.nodes[0]?.recipeId).toBe("new-recipe");
    expect(project.nodes[0]?.machineHandlerId).toBeUndefined();
  });

  const provenanceKey = "gtnhplanner:gameOnlyMachineHandlerIds";
  const apiary = { id: "apiary", label: "Apiary", machineType: "Apiary", minimumTier: "LV" };
  const dataset: Recipe = {
    id: "dataset-bee", name: "Bee", machineType: "Bee Produce", minimumTier: "LV", durationTicks: 20, eut: 0,
    inputs: [], outputs: [{ kind: "item", id: "honey", amount: 1 }], metadata: { upstream: "new" },
    machineHandlers: [{ id: "magic-apiary", label: "Magic Apiary", machineType: "Magic Apiary", minimumTier: "LV" }],
  };

  it.each(["game", "same-id", "migrated"])("preserves game-only provenance across %s hydration", async (path) => {
    const stored: Recipe = { ...dataset,
      id: path === "game" ? "gtnhplanner:card" : path === "same-id" ? dataset.id : "old-bee",
      machineHandlers: path === "game" ? [apiary] : [apiary,
        { id: "stale-dataset", label: "Stale", machineType: "Stale", minimumTier: "LV" }],
      metadata: path === "game" ? undefined : { [provenanceKey]: [apiary.id] },
    };
    const saved = parseFactoryProjectJson(serializeFactoryProject(importedProject(stored, apiary.id)));
    const { project } = await hydrateRecipe(saved.recipes[0]!, apiary.id, dataset);
    expect(project.nodes[0]).toMatchObject({ recipeId: dataset.id, machineHandlerId: apiary.id });
    expect(project.recipes[0]?.machineHandlers?.map((handler) => handler.id)).toEqual([apiary.id, "magic-apiary"]);
    expect(project.recipes[0]?.metadata).toEqual({ upstream: "new", [provenanceKey]: [apiary.id] });
  });

  it("replaces an unmarked stale dataset machine during hydration", async () => {
    const stored = { ...dataset, machineHandlers: [apiary], metadata: undefined };
    const { project } = await hydrateRecipe(stored, apiary.id, dataset);
    expect(project.recipes[0]?.machineHandlers).toEqual(dataset.machineHandlers);
    expect(project.recipes[0]?.metadata?.[provenanceKey]).toBeUndefined();
  });

  it("retires game-only provenance when content migration promotes its legacy id", async () => {
    const stored = { ...dataset, id: "old-bee", machineHandlers: [apiary], metadata: { [provenanceKey]: [apiary.id] } };
    const promoted = { ...apiary, id: "machine:apiary", legacyIds: [apiary.id] };
    const incoming = { ...dataset, machineHandlers: [promoted] };
    const { project } = await hydrateRecipe(stored, apiary.id, incoming);
    expect(project.nodes[0]).toMatchObject({ recipeId: incoming.id, machineHandlerId: promoted.id });
    expect(project.recipes[0]?.machineHandlers).toEqual([promoted]);
    expect(project.recipes[0]?.metadata).toEqual(dataset.metadata);
  });
});
