import { beforeEach, describe, expect, it, vi } from "vitest";
import { getRecipeDatasetRecipe, getRecipeDatasetRecipeIds, resolveRecipeDatasetRecipes } from "@/lib/datasets/browser-loader";
import type { DatasetVersion } from "@/lib/datasets";
import { PROJECT_SCHEMA_VERSION, type FactoryProject, type Recipe } from "@/lib/model/types";
import { applyMachineHandlerToRecipe } from "@/lib/model/recipe-rules";
import { hydrateImportedProjectRecipes, looksLikePlanJson } from "./open-plan-file";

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

async function migrateRecipe(recipe: Recipe, machineHandlerId: string) {
  const incoming = { ...recipe, id: "new-recipe" };
  vi.mocked(getRecipeDatasetRecipeIds).mockResolvedValue([incoming.id]);
  vi.mocked(resolveRecipeDatasetRecipes).mockResolvedValue({
    matches: [{ importedId: recipe.id, recipeId: incoming.id, exact: true }],
  });
  vi.mocked(getRecipeDatasetRecipe).mockResolvedValue(incoming);
  return hydrateImportedProjectRecipes(importedProject(recipe, machineHandlerId), version);
}

describe("open-plan-file", () => {
  beforeEach(() => vi.resetAllMocks());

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
      const { project, migratedRecipes } = await migrateRecipe(recipe, machineHandlerId);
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
      const { project } = await migrateRecipe(recipe, machineHandlerId);
      expect(project.nodes[0]).toMatchObject({ recipeId: "new-recipe", machineHandlerId });
    },
  );

  it("drops a machine choice the migrated recipe cannot run", async () => {
    const recipe: Recipe = {
      id: "old-recipe", name: "Plate", machineType: "Bending Machine", minimumTier: "LV",
      durationTicks: 20, eut: 32, inputs: [], outputs: [{ kind: "item", id: "plate", amount: 1 }],
    };
    const { project } = await migrateRecipe(recipe, "unavailable-machine");
    expect(project.nodes[0]?.recipeId).toBe("new-recipe");
    expect(project.nodes[0]?.machineHandlerId).toBeUndefined();
  });
});
