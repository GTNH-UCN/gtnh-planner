// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { enrichPassiveProductionRecipe } from "@/lib/model/passive-production";
import { createCustomRatePlaceholderRecipe } from "@/lib/model/custom-rate";
import type { FactoryNode, Recipe } from "@/lib/model/types";
import { useFactoryStore } from "@/store/factory-store";
import type { RecipeNodeData } from "../../RecipeNode";
import { useCropCardModel, useHolderCardModel, usePowerCardModel, type SpecialModel } from "./use-special";

vi.mock("../clean-model", async original => ({
  ...await original<typeof import("../clean-model")>(),
  useCleanCardModel: () => ({
    view: { name: "Generator", inputs: [], outputs: [], chips: [], stripHeight: 0 }, actions: {}, context: { handleIds: [] },
  }),
}));
vi.mock("../../machine-icons", () => ({ useRecipeMapIcons: () => new Map() }));

const originalState = useFactoryStore.getState();
const setPowerSetting = vi.fn();
const setCustomRateConfig = vi.fn();

beforeEach(() => {
  setLocale("zh-CN");
  useFactoryStore.setState({
    isReadOnly: false, checklistMode: false, lastResult: undefined,
    setPowerSetting, setCustomRateConfig,
    project: { ...originalState.project, settingPins: {
      "power:railcraft-water-tank": ["sky"], "power:solar-boiler": ["calcified"],
    } },
  });
});
afterEach(() => {
  cleanup();
  useFactoryStore.setState(originalState);
  vi.clearAllMocks();
  setLocale("zh-CN");
});

function powerData(sourceId: string, values: Record<string, string>): RecipeNodeData {
  const recipe: Recipe = {
    ...createCustomRatePlaceholderRecipe("generator"), machineType: "Generator",
    power: { sourceId, euPerTick: 0, stats: [{ label: "Fill", value: "8 L every 8 ticks" }] },
  };
  const projectNode = { id: "node", recipeId: recipe.id, machineConfigTiers: values } as FactoryNode;
  return { recipe, projectNode } as RecipeNodeData;
}

function rows(model: SpecialModel) {
  if (model.context.sheet.kind !== "rows") throw new Error("Expected settings rows");
  return model.context.sheet.rows;
}

it("发电机设置与统计随语言切换，保留选项键且不写入计划", () => {
  const data = powerData("railcraft-water-tank", { sky: "rain" });
  const before = structuredClone(data);
  const { result } = renderHook(() => usePowerCardModel(data, false));
  expect(rows(result.current).find(row => row.id === "sky")).toMatchObject({
    value: "露天，下雨", currentKey: "rain",
  });
  expect(rows(result.current).find(row => row.id === "sky")?.options)
    .toContainEqual({ key: "rain", label: "露天，下雨" });
  expect(result.current.view.chips.find(chip => chip.id === "sky")?.value).toBe("露天，下雨");
  expect(result.current.context.readings[0]?.value).toBe("每 8 刻 8 L");
  expect(result.current.context.sheet.kind === "rows" && result.current.context.sheet.foot)
    .not.toContain("Pinned settings");
  act(() => setLocale("en-US"));
  expect(rows(result.current).find(row => row.id === "sky")?.value).toBe("Open sky, raining");
  expect(result.current.context.readings).toEqual([{ label: "Fill", value: "8 L every 8 ticks" }]);
  expect(setPowerSetting).not.toHaveBeenCalled();
  expect(data).toEqual(before);
  act(() => rows(result.current).find(row => row.id === "sky")?.onPick?.("snow"));
  expect(setPowerSetting).toHaveBeenCalledWith("node", "sky", "snow");
});

it.each(["0", "1"])("中文开关 %s 仍按原始 On/Off 状态切换", (value) => {
  const data = powerData("solar-boiler", { waterKind: "Water", calcified: value });
  const { result } = renderHook(() => usePowerCardModel(data, false));
  const row = rows(result.current).find(row => row.id === "calcified")!;
  expect(row.label).toBe("完全结垢");
  expect(row.value).toBe(value === "1" ? "开启" : "关闭");
  act(() => row.flip?.());
  expect(setPowerSetting).toHaveBeenCalledWith("node", "calcified", value === "1" ? "0" : "1");
});

it.each(["supply", "request"] as const)("自定义速率 %s 的翻译不改变模式标识", mode => {
  const recipe = createCustomRatePlaceholderRecipe("custom");
  const projectNode = { id: "custom-node", recipeId: recipe.id, customRate: { mode, perSecond: 2 } } as FactoryNode;
  const data = { recipe, projectNode } as RecipeNodeData;
  const { result } = renderHook(() => useHolderCardModel(data, false, "custom-rate"));
  const row = () => rows(result.current).find(entry => entry.id === "mode")!;
  expect(row().value).toBe(mode === "supply" ? "供给" : "需求");
  expect(row().currentKey).toBe(mode);
  expect(result.current.view.chips.find(chip => chip.id === "mode")?.value).toBe(row().value);
  act(() => setLocale("en-US"));
  expect(row().value).toBe(mode === "supply" ? "Supply" : "Request");
  expect(setCustomRateConfig).not.toHaveBeenCalled();
  act(() => row().flip?.());
  expect(setCustomRateConfig).toHaveBeenCalledWith("custom-node", { mode: mode === "supply" ? "request" : "supply" });
});

it("作物数量和等级提示随语言切换，不改种植参数", () => {
  const recipe = enrichPassiveProductionRecipe({
    id: "crop", name: "Crop Farm: 玩家作物", machineType: "Crop Farm", minimumTier: "NONE",
    durationTicks: 3328, eut: 0,
    inputs: [{ kind: "item", id: "factoryflow:cropsnh_seed:argentia", amount: 1, consumed: false, displayName: "玩家种子" }],
    outputs: [{ kind: "item", id: "leaf", amount: 2.29, displayName: "玩家叶片" }],
    metadata: { cropsNh: { tier: 7, growthPoints: 1400, dropChance: 0.6983373, growthCycleTicks: 256,
      growthMultiplier: 1, drops: [{ id: "leaf", stackSize: 1, weight: 10000 }] } },
    source: { recipeMap: "Crop Farm" },
  });
  const projectNode: FactoryNode = { id: "crop-node", recipeId: recipe.id, machineCount: 1,
    parallel: 1, overclockTier: "LV", enabled: true, position: { x: 0, y: 0 } };
  const data = { recipe, projectNode } as RecipeNodeData;
  const before = structuredClone(data);
  const { result } = renderHook(() => useCropCardModel(data, false));
  expect(result.current.view.count?.title).toBe("计划种植的种子数量，所需机器数量据此计算。");
  expect(result.current.view.tier?.title).toContain("左键升一级，右键降一级。");
  expect(result.current.view.tier?.title).not.toContain("Manager");
  act(() => setLocale("en-US"));
  expect(result.current.view.count?.title).toBe("How many seeds the plan plants. Machines follow from the seeds.");
  expect(result.current.view.tier?.title).toContain(". Click up, right click down.");
  expect(data).toEqual(before);
});
