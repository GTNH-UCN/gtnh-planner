// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { createCustomRatePlaceholderRecipe } from "@/lib/model/custom-rate";
import type { FactoryNode, Recipe } from "@/lib/model/types";
import { useFactoryStore } from "@/store/factory-store";
import type { RecipeNodeData } from "../../RecipeNode";
import { useHolderCardModel, usePowerCardModel, type SpecialModel } from "./use-special";

vi.mock("../clean-model", async original => ({
  ...await original<typeof import("../clean-model")>(),
  useCleanCardModel: () => ({
    view: { name: "Generator", inputs: [], outputs: [] }, actions: {}, context: { handleIds: [] },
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
