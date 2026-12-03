// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";

// 此组交互断言核对既有英文文案。
beforeEach(() => setLocale("en-US"));
afterEach(() => { cleanup(); setLocale("zh-CN"); });
import type { Recipe } from "@/lib/model/types";
import type { DatasetManifest, DatasetVersion } from "@/lib/datasets/types";
import { PROJECT_SCHEMA_VERSION } from "@/lib/model/types";
import { useFactoryStore } from "@/store/factory-store";
import { RecipeBrowser, contextualizePreviewRecipe } from "./RecipeBrowser";
import { queryRecipeDatasetRecipes } from "@/lib/datasets/browser-loader";
import { addRecipe as tourAddRecipe } from "./flow/clean/tour/script-targets";

const datasetVersion: DatasetVersion = {
  id: "test-version",
  gtnhVersion: "test",
  channel: "daily",
  publishedAt: "2026-05-25T00:00:00.000Z",
  manifestPath: "manifest.json",
  recipeDatasetPath: "recipes.json",
  sourceInfo: {
    sourceId: "recex",
    generatedAt: "2026-05-25T00:00:00.000Z",
  },
};

const browserLoaderMock = vi.hoisted(() => {
  const fullRecipe = {
    id: "coke-oven-log",
    name: "Coke Oven: Charcoal",
    machineType: "Coke Oven",
    minimumTier: "MV",
    durationTicks: 256,
    eut: 96,
    inputs: [
      {
        kind: "item",
        id: "gregtech:gt.integrated_circuit@1",
        amount: 0,
        displayName: "Integrated Circuit",
        consumed: false,
        neiSlot: { x: 44, y: 35 },
      },
      {
        kind: "item",
        id: "oredict:logWood",
        amount: 16,
        displayName: "Ore Dictionary: logWood",
        iconPath: "/items/oak-log.png",
        tooltip: ["Ore Dictionary: logWood"],
        neiSlot: { x: 62, y: 35 },
      },
    ],
    outputs: [{ kind: "item", id: "minecraft:coal@1", amount: 20, displayName: "Charcoal" }],
  };

  return {
    getRecipeDatasetRecipe: vi.fn(async () => fullRecipe),
    queryRecipeDatasetRecipes: vi.fn(async () => ({
      recipes: [
        {
          ...fullRecipe,
          recipeMap: "Coke Oven",
          slots: [],
          inputs: [
            {
              kind: "item",
              id: "minecraft:log@1",
              amount: 16,
              displayName: "Spruce Log",
              iconPath: "/items/spruce-log.png",
              tooltip: ["Spruce Log"],
              neiSlot: { x: 62, y: 35 },
            },
          ],
        },
      ],
      total: 1,
      recipeMaps: ["Coke Oven"],
      recipeMapCounts: { "Coke Oven": 1 },
      offset: 0,
      limit: 120,
      hasMore: false,
    })),
  };
});

vi.mock("@/lib/datasets/browser-loader", () => ({
  getRecipeDatasetRecipe: browserLoaderMock.getRecipeDatasetRecipe,
  queryRecipeDatasetRecipes: browserLoaderMock.queryRecipeDatasetRecipes,
  queryRecipeDatasetResources: vi.fn(async () => ({
    resources: [],
    total: 0,
    offset: 0,
    limit: 6,
    hasMore: false,
  })),
}));

describe("RecipeBrowser", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    class TestResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }

    vi.stubGlobal("ResizeObserver", TestResizeObserver);

    const manifest: DatasetManifest = {
      schemaVersion: 1,
      latestDailyVersion: datasetVersion.id,
      versions: [datasetVersion],
    };

    useFactoryStore.getState().setProject({
      schemaVersion: PROJECT_SCHEMA_VERSION,
      id: "recipe-browser-test",
      name: "Recipe browser test",
      fuelProfiles: [],
      recipes: [],
      nodes: [],
      edges: [],
    });
    useFactoryStore.getState().setDatasetManifest(manifest, "/datasets/manifest.json");
    useFactoryStore.getState().browseResource(
      {
        kind: "item",
        id: "minecraft:log@1",
        displayName: "Spruce Log",
      },
      "uses",
    );
  });

  it("keeps the concrete Spruce Log context when adding a recipe from the recipe book", async () => {
    render(<RecipeBrowser onLoadDatasetVersion={() => {}} />);

    // The map name now shows twice: category rail row + category header.
    await screen.findAllByText("Coke Oven");
    await waitFor(() => {
      expect(queryRecipeDatasetRecipes).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Object),
        expect.objectContaining({ mode: "uses" }),
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });

    fireEvent.click(await screen.findByLabelText("Add recipe node"));

    await waitFor(() => {
      const node = useFactoryStore.getState().project.nodes[0];
      expect(node?.recipeInputOverrides?.["1"]).toEqual(
        expect.objectContaining({
          id: "minecraft:log@1",
          displayName: "Spruce Log",
          iconPath: "/items/spruce-log.png",
          tooltip: ["Spruce Log"],
          alternatives: undefined,
        }),
      );
    });
    expect(useFactoryStore.getState().project.recipes[0]?.inputs[1]).toEqual(
      expect.objectContaining({
        id: "oredict:logWood",
      }),
    );
  });

  it("配方浮层的分页、匹配规则与计数随语言切换，保留查询和工程", async () => {
    const view = render(<RecipeBrowser onLoadDatasetVersion={() => {}} />);
    await screen.findAllByText("Coke Oven");
    await screen.findByText("Page 1/1");
    const project = useFactoryStore.getState().project;
    const result = useFactoryStore.getState().lastResult;
    const requests = vi.mocked(queryRecipeDatasetRecipes).mock.calls.length;
    act(() => setLocale("zh-CN"));
    expect(screen.getByText("第 1/1 页")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "任意" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "全部" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "仅限" })).toHaveLength(2);
    expect(useFactoryStore.getState().project).toBe(project);
    expect(useFactoryStore.getState().lastResult).toBe(result);
    expect(vi.mocked(queryRecipeDatasetRecipes).mock.calls).toHaveLength(requests);
    fireEvent.mouseMove(screen.getByRole("tab", { name: "焦炉" }), { clientX: 10, clientY: 10 });
    expect(screen.getByText("1 个配方")).toBeTruthy();
    act(() => setLocale("en-US"));
    expect(screen.getByText("Page 1/1")).toBeTruthy();
    expect(screen.getByText("1 recipe")).toBeTruthy();
    view.unmount();
    cleanup();
  });

  it("物品栏的六种显示筛选跟随语言切换，保持查询与工程", async () => {
    useFactoryStore.setState({ dataset: {
      schemaVersion: 1, datasetVersionId: datasetVersion.id, gtnhVersion: "test", sourceInfo: datasetVersion.sourceInfo,
      resources: [], resourceIndex: [], recipes: [], oreDictionary: {}, recipeMaps: [], generatedAt: "",
    } });
    setLocale("zh-CN");
    render(<RecipeBrowser onLoadDatasetVersion={() => {}} />);
    await screen.findByText("第 1/1 页");
    const project = useFactoryStore.getState().project;
    const result = useFactoryStore.getState().lastResult;
    const requests = vi.mocked(queryRecipeDatasetRecipes).mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "显示与排序" }));
    for (const name of ["全部", "仅物品", "仅流体", "在此画布上", "作物产出", "蜜蜂产出"]) {
      expect(screen.getByRole("menuitem", { name: new RegExp(`^${name}`) })).toBeTruthy();
    }
    act(() => setLocale("en-US"));
    for (const name of ["Everything", "Items only", "Fluids only", "On this board", "Grown by crops", "Made by bees"]) {
      expect(screen.getByRole("menuitem", { name: new RegExp(`^${name}`) })).toBeTruthy();
    }
    expect(vi.mocked(queryRecipeDatasetRecipes).mock.calls).toHaveLength(requests);
    expect(useFactoryStore.getState().project).toBe(project);
    expect(useFactoryStore.getState().lastResult).toBe(result);
  });

  it("导览在简中和英文均能定位实际查询卡片并添加配方", async () => {
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 260, 100));
    try {
      setLocale("zh-CN");
      render(<RecipeBrowser onLoadDatasetVersion={() => {}} />);
      await screen.findByText("第 1/1 页");
      const add = tourAddRecipe(/Coke Oven/)();
      expect(add).not.toBeNull();
      expect(add?.getAttribute("data-ui-label")).toBe("Add recipe node");
      expect(add?.getAttribute("aria-label")).not.toBe("Add recipe node");
      act(() => setLocale("en-US"));
      expect(tourAddRecipe(/Coke Oven/)()).toBe(add);
      expect(add?.getAttribute("aria-label")).toBe("Add recipe node");
      fireEvent.click(add!);
      await waitFor(() => expect(useFactoryStore.getState().project.nodes).toHaveLength(1));
    } finally {
      rect.mockRestore();
    }
  });

  it("空工程和空 catalog 的查询材料携带双语名进入 stencil，切语言不重新查询", async () => {
    useFactoryStore.setState({ dataset: undefined });
    useFactoryStore.getState().browseResource({ kind: "item", id: "minecraft:log@1", displayName: "云杉原木",
      localizedNames: { "zh-CN": "云杉原木", "en-US": "Spruce Log" } }, "uses");
    setLocale("zh-CN");
    render(<RecipeBrowser onLoadDatasetVersion={() => {}} />);
    await screen.findByText("第 1/1 页");
    expect(screen.getAllByText("云杉原木").length).toBeGreaterThan(0);
    const project = useFactoryStore.getState().project;
    const result = useFactoryStore.getState().lastResult;
    const requests = vi.mocked(queryRecipeDatasetRecipes).mock.calls.length;
    act(() => setLocale("en-US"));
    expect(screen.queryByText("云杉原木")).toBeNull();
    expect(screen.getAllByText("Spruce Log").length).toBeGreaterThan(0);
    expect(vi.mocked(queryRecipeDatasetRecipes).mock.calls).toHaveLength(requests);
    expect(useFactoryStore.getState().project).toBe(project);
    expect(useFactoryStore.getState().lastResult).toBe(result);
  });

  it("keeps filled-cell recipe slots renderable when browsing by equivalent fluid", () => {
    const recipe: Recipe = {
      id: "fluid-canner-empty-oxygen-cell",
      name: "Fluid Canner: Oxygen",
      machineType: "Fluid Canner",
      minimumTier: "ULV",
      durationTicks: 16,
      eut: 1,
      inputs: [
        {
          kind: "item",
          id: "gregtech:gt.metaitem.01@32000",
          amount: 1,
          displayName: "Oxygen Cell",
          iconPath: "/items/oxygen-cell.png",
          alternatives: [{ kind: "fluid", id: "oxygen", displayName: "Oxygen" }],
          neiSlot: { x: 34, y: 17 },
        },
      ],
      outputs: [
        { kind: "item", id: "gregtech:gt.metaitem.01@32001", amount: 1, displayName: "Empty Cell" },
        { kind: "fluid", id: "oxygen", amount: 1000, displayName: "Oxygen" },
      ],
      nei: {
        slots: [
          { side: "input", kind: "item", slotIndex: 0, x: 34, y: 17 },
          { side: "output", kind: "item", slotIndex: 0, x: 88, y: 17 },
          { side: "output", kind: "fluid", slotIndex: 0, x: 88, y: 53 },
        ],
      },
    };

    const preview = contextualizePreviewRecipe(recipe, {
      kind: "fluid",
      id: "oxygen",
      displayName: "Oxygen",
      iconPath: "/fluids/oxygen.png",
    });

    expect(preview.inputs[0]).toEqual(
      expect.objectContaining({
        kind: "item",
        id: "gregtech:gt.metaitem.01@32000",
        displayName: "Oxygen Cell",
        iconPath: "/items/oxygen-cell.png",
      }),
    );
  });
});
