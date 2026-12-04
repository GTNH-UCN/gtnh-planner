// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { enrichPassiveProductionRecipe } from "@/lib/model/passive-production";
import { PROJECT_SCHEMA_VERSION, type FactoryNode } from "@/lib/model/types";
import { useFactoryStore } from "@/store/factory-store";
import { RecipeNodeEditor, resolveDatasetMachineConfigResource } from "./RecipeNode";

// 展开富文本提示，验证 Pool 共用编辑器中的实际控件和辅助说明。
vi.mock("@/components/nei/MinecraftTooltip", () => ({
  MinecraftTooltip: ({
    content,
    children,
  }: {
    content?: ReactNode | (() => ReactNode);
    children: ReactNode;
  }) => (
    <>
      {children}
      {typeof content === "function" ? content() : content}
    </>
  ),
}));

let initial: ReturnType<typeof useFactoryStore.getState>;
beforeEach(() => {
  initial = useFactoryStore.getState();
  setLocale("zh-CN");
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  useFactoryStore.setState(initial, true);
  setLocale("zh-CN");
  vi.unstubAllGlobals();
});

it("作物控件按英文展示别名解析中文目录物品，精确 ID 优先且不修改配置", () => {
  const configured = { kind: "item" as const, id: "seed-bed-mv", displayName: "Seed Bed (MV)", amount: 2 };
  const indexed = { kind: "item" as const, id: "gregtech:seed-bed", displayName: "中压种植床",
    localizedNames: { "zh-CN": "中压种植床", "en-US": "Seed Bed (MV)" }, iconPath: "/seed.png", recipeCount: 0 };
  const dataset = { ...initial.dataset!, resources: [], resourceIndex: [indexed] };
  expect(resolveDatasetMachineConfigResource(configured, dataset)).toMatchObject({
    id: indexed.id, amount: 2, localizedNames: indexed.localizedNames, iconPath: "/seed.png",
  });
  const precise = { ...indexed, id: configured.id, displayName: "精确物品" };
  expect(resolveDatasetMachineConfigResource(configured, { ...dataset, resourceIndex: [indexed, precise] }).displayName).toBe("精确物品");
  expect(configured.id).toBe("seed-bed-mv");
  expect(configured.displayName).toBe("Seed Bed (MV)");
});

function renderCrop(handler: string, tiers: Record<string, string> = {}, subjectNames?: Record<string, string>) {
  const recipe = enrichPassiveProductionRecipe({
    id: "crop",
    name: "Crop Farm: 玩家作物",
    machineType: "Crop Farm",
    minimumTier: "NONE",
    durationTicks: 3328,
    eut: 0,
    inputs: [
      {
        kind: "item",
        id: "factoryflow:cropsnh_seed:argentia",
        amount: 1,
        consumed: false,
        displayName: "玩家种子",
      },
    ],
    outputs: [{ kind: "item", id: "leaf", amount: 2.29, displayName: "玩家叶片" }],
    metadata: {
      ...(subjectNames ? { "gtnhplanner:subjectNames": subjectNames } : {}),
      cropsNh: {
        tier: 7,
        growthPoints: 1400,
        dropChance: 0.6983373,
        growthCycleTicks: 256,
        growthMultiplier: 1,
        drops: [{ id: "leaf", stackSize: 1, weight: 10000 }],
      },
    },
    source: { recipeMap: "Crop Farm" },
  });
  const node: FactoryNode = {
    id: "machine",
    recipeId: recipe.id,
    machineHandlerId: handler,
    machineCount: 1,
    parallel: 1,
    overclockTier: "LV",
    enabled: true,
    position: { x: 0, y: 0 },
    machineConfigTiers: tiers,
  };
  useFactoryStore
    .getState()
    .setProject({
      schemaVersion: PROJECT_SCHEMA_VERSION,
      id: "crop-test",
      name: "玩家计划",
      fuelProfiles: [],
      recipes: [recipe],
      nodes: [node],
      edges: [],
    });
  const state = useFactoryStore.getState();
  return render(
    <RecipeNodeEditor
      data={{
        projectNode: state.project.nodes[0],
        recipe: state.project.recipes[0],
        result: state.lastResult?.nodes.machine,
      }}
      render={(controls, _picture, settings) => subjectNames ? <>{controls}{settings}</> : settings}
    />,
  );
}

it("作物切换按钮使用生成主题名，切语言不重建配方或求解结果", () => {
  renderCrop("crop-manager", {}, { "zh-CN": "玩家作物", "en-US": "Generated Crop Subject" });
  const before = useFactoryStore.getState();
  expect(screen.getByRole("button", { name: "更换作物：玩家作物" })).toBeTruthy();
  act(() => setLocale("en-US"));
  expect(screen.getByRole("button", { name: "Change crop: Generated Crop Subject" })).toBeTruthy();
  act(() => setLocale("zh-CN"));
  expect(screen.getByRole("button", { name: "更换作物：玩家作物" })).toBeTruthy();
  expect(useFactoryStore.getState().project).toBe(before.project);
  expect(useFactoryStore.getState().lastResult).toBe(before.lastResult);
  expect(before.project.recipes[0]?.name).toBe("Crop Farm: 玩家作物");
});

it("作物效果和正负说明全部切换语言，保留玩家名称、计划与计算结果", () => {
  const view = renderCrop("crop-manager");
  for (const text of ["约为五倍", "约为 2.5 倍", "养分 +2", "养分 +14", "减速甚至停止生长"]) {
    expect(screen.getAllByText(text).length).toBeGreaterThan(0);
  }
  expect(view.container.textContent).toContain("生长属性越高，成熟越快");
  expect(view.container.textContent).toContain("产量属性越高，每次收获越多");
  const before = useFactoryStore.getState();
  act(() => setLocale("en-US"));
  for (const text of [
    "about five times faster",
    "roughly 2.5× as much",
    "+2 food",
    "+14 food",
    "slows down or stops",
  ]) {
    expect(screen.getAllByText(text).length).toBeGreaterThan(0);
  }
  expect(view.container.textContent).toContain("Higher ripens sooner");
  expect(view.container.textContent).toContain("Higher drops more per harvest");
  expect(useFactoryStore.getState().project).toBe(before.project);
  expect(useFactoryStore.getState().lastResult).toBe(before.lastResult);
  expect(before.project.recipes[0].outputs[0].displayName).toBe("玩家叶片");
});

it.each([
  [
    { cropSeedBedTier: "2", cropIfGrowthUnits: "1" },
    ["生长速度 +100%", "没有空闲升级槽位", "需要 ZPM 或更高等级的种植床"],
    ["+100% growth speed", "No free upgrade slot", "Needs a ZPM seed bed or better"],
  ],
  [
    {
      cropSeedBedTier: "7",
      cropIfFertilizerUnits: "1",
      cropIfHarvestUnits: "2",
      cropIfEnvironmentUnits: "2",
    },
    [
      "生长速度 ×1.5 · 收获轮数 +0.5",
      "收获轮数 ×1.4",
      "当前群系的群系得分 +0",
      "工业农场最多安装 1 个",
      "工业农场最多安装 2 个",
    ],
    [
      "×1.5 speed · +0.5 harvest rounds",
      "×1.4 harvest rounds",
      "+0 biome score in this biome",
      "The farm fits one",
      "The farm fits two",
    ],
  ],
  [
    { cropSeedBedTier: "7", cropIfOverclocks: "2" },
    ["超频单元会替代生长单元", "产出 ×4 · 耗电 ×16", "供给富集肥料"],
    ["The Overclocked unit replaces these", "×4 output · ×16 EU", "Feeds enriched fertilizer"],
  ],
])("工业农场升级效果和锁定提示保留实际数值：%j", (tiers, chinese, english) => {
  const view = renderCrop("crop-industrial-farm", tiers);
  for (const text of chinese) expect(view.container.textContent).toContain(text);
  const before = useFactoryStore.getState();
  act(() => setLocale("en-US"));
  for (const text of english) expect(view.container.textContent).toContain(text);
  expect(useFactoryStore.getState().project).toBe(before.project);
  expect(useFactoryStore.getState().lastResult).toBe(before.lastResult);
});
