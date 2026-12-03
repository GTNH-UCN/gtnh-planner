// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { queryRecipeDatasetRecipes } from "@/lib/datasets/browser-loader";
import type { DatasetVersion } from "@/lib/datasets/types";
import { setLocale } from "@/lib/i18n";
import { PROJECT_SCHEMA_VERSION } from "@/lib/model/types";
import { useFactoryStore } from "@/store/factory-store";
import { RecipeBrowser } from "./RecipeBrowser";

const loader = vi.hoisted(() => {
  const recipe = {
    id: "bender-plate",
    name: "卷板机: 钢板",
    machineType: "Bending Machine",
    machineDisplayName: "卷板机",
    recipeMap: "Bending Machine",
    minimumTier: "LV",
    durationTicks: 20,
    eut: 30,
    inputs: [],
    outputs: [{ kind: "item", id: "test:plate", amount: 1, displayName: "钢板" }],
    slots: [],
  };
  return { recipe };
});

vi.mock("@/lib/datasets/browser-loader", () => ({
  getRecipeDatasetRecipe: vi.fn(async () => loader.recipe),
  queryRecipeDatasetRecipes: vi.fn(async () => ({
    recipes: [loader.recipe],
    recipeMaps: ["Bending Machine"],
    recipeMapCounts: { "Bending Machine": 1 },
    total: 1,
    offset: 0,
    limit: 120,
    hasMore: false,
  })),
  queryRecipeDatasetResources: vi.fn(async () => ({
    resources: [],
    total: 0,
    offset: 0,
    limit: 120,
    hasMore: false,
  })),
}));

const datasetVersion: DatasetVersion = {
  id: "map-names-version",
  gtnhVersion: "test",
  channel: "daily",
  publishedAt: "2026-05-25T00:00:00.000Z",
  manifestPath: "manifest.json",
  recipeDatasetPath: "recipes.json",
  sourceInfo: { sourceId: "recex", generatedAt: "2026-05-25T00:00:00.000Z" },
};

let originalState: ReturnType<typeof useFactoryStore.getState>;
beforeEach(() => {
  originalState = useFactoryStore.getState();
  vi.clearAllMocks();
  setLocale("zh-CN");
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  useFactoryStore.getState().setProject({
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: "map-names-test",
    name: "保留玩家计划",
    fuelProfiles: [],
    recipes: [],
    nodes: [],
    edges: [],
  });
  useFactoryStore.getState().setDatasetManifest(
    {
      schemaVersion: 1,
      latestDailyVersion: datasetVersion.id,
      versions: [datasetVersion],
    },
    "/datasets/manifest.json",
  );
  useFactoryStore
    .getState()
    .browseResource({ kind: "item", id: "test:plate", displayName: "钢板" }, "recipes");
});

afterEach(() => {
  cleanup();
  useFactoryStore.setState(originalState, true);
  setLocale("zh-CN");
  vi.unstubAllGlobals();
});

it("switches the map tab and header language without requerying or changing the plan", async () => {
  render(<RecipeBrowser onLoadDatasetVersion={() => {}} />);
  expect(await screen.findByRole("tab", { name: "卷板机" })).toBeTruthy();
  await waitFor(() =>
    expect(document.querySelector("[data-recipe-tab-title]")?.textContent).toBe("卷板机"),
  );
  const before = useFactoryStore.getState();
  const queryCount = vi.mocked(queryRecipeDatasetRecipes).mock.calls.length;

  act(() => setLocale("en-US"));
  expect(await screen.findByRole("tab", { name: "Bending Machine" })).toBeTruthy();
  const header = document.querySelector("[data-recipe-tab-title]");
  expect(header?.textContent).toBe("Bending Machine");
  expect(header?.getAttribute("data-machine-name")).toBe("Bending Machine");

  act(() => setLocale("zh-CN"));
  expect(await screen.findByRole("tab", { name: "卷板机" })).toBeTruthy();
  expect(document.querySelector("[data-recipe-tab-title]")?.textContent).toBe("卷板机");
  expect(queryRecipeDatasetRecipes).toHaveBeenCalledTimes(queryCount);
  expect(useFactoryStore.getState().project).toBe(before.project);
  expect(useFactoryStore.getState().lastResult).toBe(before.lastResult);
});
