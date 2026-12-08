import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmptyProject } from "@/examples";
import type { FactoryProject, RecipeInput } from "@/lib/model/types";
import type { LegacyTexturePack } from "@/lib/textures/texture-pack";
import { getLegacyTexturePack } from "@/lib/textures/texture-pack";
import { captureBoardSelection, useFactoryStore } from "@/store/factory-store";
import { serializeFactoryProjectForExport } from "./factory-json";
import { decodePlanCode, encodePlanCode } from "./plan-code";
import { hasLegacyPlanIcons, normalizeLegacyPlanIcons } from "./legacy-plan-icons";

vi.mock("@/lib/textures/texture-pack", () => ({
  getLegacyTexturePack: vi.fn(),
  getLoadedLegacyTexturePack: vi.fn(),
}));

const personal = "/datasets/gtnh/local-2.9.2-personal-v1/textures/icons/";
const standard = "/datasets/gtnh/local-2.9.2/textures/icons/";
const itemPng = `item-${"4".repeat(64)}.png`;
const main = { basename: "icon-1111111111111111.png", color: "#0175a9" };
const alternate = { basename: "icon-2222222222222222.png", color: "#afa101" };
const tooltip = ['NBT: {GT.ToolStats:{PrimaryMaterial:"Steel"}}'];
const tool: RecipeInput = {
  id: "gregtech:gt.metatool.01@18",
  kind: "item",
  amount: 6,
  consumed: false,
  tooltip,
  iconPath: personal + itemPng,
  dominantColor: "#222222",
};
const pack: LegacyTexturePack = {
  baselineId: "local-2.9.2",
  legacyId: "local-2.9.2-personal-v1",
  lookup: (basename, kind, id, nbt) =>
    basename === itemPng && kind === tool.kind && id === tool.id && nbt === JSON.stringify(tooltip)
      ? [main]
      : [],
  lookupByIdentity: (basename, kind, id) =>
    basename === itemPng && kind === tool.kind && id === tool.id ? [main, alternate] : [],
};

function fixture(): FactoryProject {
  const recipe = {
    id: "bend-a",
    name: "Bending",
    machineType: "Bending Machine",
    minimumTier: "LV",
    durationTicks: 40,
    eut: 16,
    inputs: [tool],
    outputs: [{ kind: "item" as const, id: "test:plate", amount: 1 }],
    // 这里只是游戏留下的数据，不能按键名递归改写。
    metadata: { iconPath: tool.iconPath, stackNbt: { material: "Steel" } },
  };
  return {
    ...createEmptyProject(),
    name: "图纸",
    recipes: [recipe, { ...recipe, id: "bend-b" }],
    nodes: [
      {
        id: "machine",
        recipeId: recipe.id,
        recipeInputOverrides: { "0": { ...tool, amount: 3 } },
        extraRecipes: [
          { recipeId: "bend-b", recipeInputOverrides: { "0": { ...tool, amount: 7 } } },
        ],
        machineCount: 1,
        parallel: 1,
        overclockTier: "LV",
        enabled: true,
        position: { x: 0, y: 0 },
      },
    ],
    edges: [],
    storages: [
      {
        id: "drawer",
        kind: "item",
        resourceId: tool.id,
        iconPath: tool.iconPath,
        targetPerSecond: 9,
        position: { x: 80, y: 0 },
      },
    ],
    gtnhplanner: { iconPath: tool.iconPath },
  };
}

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe("旧 Modernity 图纸", () => {
  it("只恢复可核实的外观，保留主配方、共享配方选择及未决引用", () => {
    const original = fixture();
    const { plan, unresolved } = normalizeLegacyPlanIcons(original, pack);
    expect(plan.recipes[0].inputs[0]).toEqual({
      ...tool,
      iconPath: standard + main.basename,
      dominantColor: main.color,
    });
    const node = plan.nodes[0];
    expect(node.recipeInputOverrides?.["0"]).toEqual({ ...plan.recipes[0].inputs[0], amount: 3 });
    expect(node.extraRecipes?.[0].recipeInputOverrides?.["0"]).toEqual({
      ...plan.recipes[0].inputs[0],
      amount: 7,
    });
    expect(plan.storages).toBe(original.storages);
    expect(plan.gtnhplanner).toBe(original.gtnhplanner);
    expect(plan.recipes[0].metadata).toBe(original.recipes[0].metadata);
    expect(plan.edges).toBe(original.edges);
    expect(unresolved).toEqual([`item:${tool.id} ${personal + itemPng}`]);
    expect(normalizeLegacyPlanIcons(plan, pack).plan).toBe(plan);
  });

  it("可从配方槽位确认无 NBT 的旧选择，但不覆盖有冲突的 NBT", () => {
    const original = fixture();
    original.nodes[0].recipeInputOverrides!["0"] = { ...tool, tooltip: undefined };
    original.nodes[0].extraRecipes![0].recipeInputOverrides!["0"] = {
      ...tool,
      tooltip: ["NBT: {Other:1}"],
    };
    const { plan, unresolved } = normalizeLegacyPlanIcons(original, pack);
    expect(plan.nodes[0].recipeInputOverrides?.["0"].iconPath).toBe(standard + main.basename);
    expect(plan.nodes[0].extraRecipes?.[0].recipeInputOverrides?.["0"].iconPath).toBe(
      tool.iconPath,
    );
    expect(unresolved).toContain(`item:${tool.id} ${personal + itemPng}`);
  });

  it("文件与分享代码输出原图引用，普通图纸不查询兼容索引", async () => {
    vi.stubGlobal("window", {});
    vi.mocked(getLegacyTexturePack).mockResolvedValue(pack);
    const original = { ...fixture(), storages: [], gtnhplanner: undefined };
    const file = JSON.parse(await serializeFactoryProjectForExport(original)) as FactoryProject;
    const decoded = await decodePlanCode(await encodePlanCode(original));
    for (const result of [file, decoded]) {
      expect(hasLegacyPlanIcons(result)).toBe(false);
      expect(result.nodes[0].extraRecipes?.[0].recipeInputOverrides?.["0"].amount).toBe(7);
      expect(result.recipes[0].eut).toBe(16);
    }
    expect(hasLegacyPlanIcons(original)).toBe(true);
    vi.mocked(getLegacyTexturePack).mockClear();
    await serializeFactoryProjectForExport(file);
    expect(getLegacyTexturePack).not.toHaveBeenCalled();
  });

  it("索引迟到时保留等待期间的编辑，换图纸后忽略旧请求", async () => {
    vi.stubGlobal("window", {});
    const store = useFactoryStore.getState();
    const first = Promise.withResolvers<LegacyTexturePack>();
    vi.mocked(getLegacyTexturePack).mockReturnValueOnce(first.promise);
    const original = { ...fixture(), storages: [] };
    store.markHydratedProject(original);
    store.renameProject("等待时编辑");
    const edited = useFactoryStore.getState();
    first.resolve(pack);
    await first.promise;
    const migrated = useFactoryStore.getState();
    expect(migrated.project.name).toBe("等待时编辑");
    expect(hasLegacyPlanIcons(migrated.project)).toBe(false);
    expect(migrated.lastResult).toBe(edited.lastResult);
    expect(migrated.undoHistory.map(hasLegacyPlanIcons)).not.toContain(true);

    const late = Promise.withResolvers<LegacyTexturePack>();
    vi.mocked(getLegacyTexturePack).mockReturnValueOnce(late.promise);
    store.markHydratedProject(original);
    store.markHydratedProject(createEmptyProject());
    const other = useFactoryStore.getState().project;
    late.resolve(pack);
    await late.promise;
    expect(useFactoryStore.getState().project).toBe(other);
  });

  it.each([false, true])("粘贴旧卡片，索引就绪前撤销：%s", async (undoBeforeLookup) => {
    vi.stubGlobal("window", {});
    const store = useFactoryStore.getState();
    const old = fixture();
    const canonical = normalizeLegacyPlanIcons(old, pack).plan;
    store.markHydratedProject({ ...canonical, storages: [] });
    const pending = Promise.withResolvers<LegacyTexturePack>();
    vi.mocked(getLegacyTexturePack).mockReturnValueOnce(pending.promise);
    const payload = captureBoardSelection(old, ["machine"]);
    const recipes = useFactoryStore.getState().project.recipes;
    const ids = store.pasteBoardItems(payload!, { x: 400, y: 0 });
    expect(ids).toHaveLength(1);
    // 该配方已经存在，不会以新配方触发图标恢复。
    expect(useFactoryStore.getState().project.recipes).toBe(recipes);
    if (undoBeforeLookup) store.undo();
    pending.resolve(pack);
    await pending.promise;
    if (undoBeforeLookup) {
      expect(useFactoryStore.getState().redoHistory).toHaveLength(1);
      expect(hasLegacyPlanIcons(useFactoryStore.getState().redoHistory[0])).toBe(false);
    } else {
      expect(useFactoryStore.getState().undoHistory).toHaveLength(1);
      store.undo();
    }
    expect(hasLegacyPlanIcons(useFactoryStore.getState().project)).toBe(false);
    expect(useFactoryStore.getState().project.nodes).toHaveLength(1);
    store.redo();
    const pasted = useFactoryStore.getState().project.nodes.find((node) => node.id === ids[0]);
    expect(pasted?.extraRecipes?.[0].recipeInputOverrides?.["0"]).toMatchObject({
      id: tool.id,
      amount: 7,
      iconPath: standard + main.basename,
    });
  });

  it("重做带回旧引用后重新尝试加载索引", async () => {
    vi.stubGlobal("window", {});
    const store = useFactoryStore.getState();
    const original = fixture();
    const canonical = normalizeLegacyPlanIcons(original, pack).plan;
    store.markHydratedProject({ ...canonical, storages: [] });
    const old = captureBoardSelection(original, ["machine"])!;
    const lookup = vi.mocked(getLegacyTexturePack);
    lookup.mockResolvedValueOnce(undefined);
    const [id] = store.pasteBoardItems(old, { x: 400, y: 0 });
    store.undo();
    await vi.waitFor(() => expect(lookup).toHaveBeenCalledTimes(1));
    lookup.mockResolvedValueOnce(pack);
    store.redo();
    await vi.waitFor(() => expect(hasLegacyPlanIcons(useFactoryStore.getState().project)).toBe(false));
    expect(useFactoryStore.getState().project.nodes.find((node) => node.id === id)).toBeDefined();
    expect(lookup).toHaveBeenCalledTimes(2);
  });
});
