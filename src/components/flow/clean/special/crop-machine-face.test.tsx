// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";
import { enrichPassiveProductionRecipe } from "@/lib/model/passive-production";
import { useFactoryStore } from "@/store/factory-store";
import { useCropCardModel } from "./use-special";

const initial = useFactoryStore.getState();
afterEach(() => { cleanup(); useFactoryStore.setState(initial, true); setLocale("zh-CN"); });

it("真实作物卡片按收割机等级显示双语名称和图标，切等级不改普通超频设置", () => {
  const recipe = enrichPassiveProductionRecipe({
    id: "crop", name: "Crop Farm: 玩家作物", machineType: "Crop Farm", minimumTier: "NONE",
    durationTicks: 3328, eut: 0, inputs: [], outputs: [{ kind: "item", id: "leaf", amount: 1 }],
    metadata: { cropsNh: { tier: 1, growthPoints: 100, dropChance: 1,
      growthCycleTicks: 256, drops: [{ id: "leaf", stackSize: 1, weight: 10000 }] } },
    source: { recipeMap: "Crop Farm" },
  });
  const resource = (tier: string, id: number, chinese: string, english: string) => ({
    tier, resource: { kind: "item" as const, id: `gregtech:gt.blockmachines@${id}`, displayName: chinese,
      localizedNames: { "zh-CN": chinese, "en-US": english }, iconPath: `/${tier}.png` },
  });
  const tiers = [resource("LV", 28001, "基础作物管理器", "Basic Crop Manager"),
    resource("MV", 28002, "进阶作物管理器", "Advanced Crop Manager"),
    resource("HV", 28003, "进阶作物管理器 II", "Advanced Crop Manager II")];
  useFactoryStore.getState().setProject({ ...initial.project, recipes: [recipe], nodes: [{
    id: "crop-node", recipeId: recipe.id, machineHandlerId: "crop-manager", machineCount: 1,
    parallel: 1, overclockTier: "LV", machineConfigTiers: { cropManagerTier: "3" },
    enabled: true, position: { x: 0, y: 0 },
  }], edges: [] });
  useFactoryStore.setState({ dataset: {
    schemaVersion: 1, datasetVersionId: "crop-faces", gtnhVersion: "2.9.2", generatedAt: "test",
    sourceInfo: { sourceId: "unknown", generatedAt: "test" }, resources: [], recipes: [], oreDictionary: {}, recipeMaps: [],
    machineHandlerIcons: [{ familyId: "crop-manager", resource: tiers[0]!.resource, tiers }],
  } });
  setLocale("zh-CN");
  const { result } = renderHook(() => {
    const project = useFactoryStore(state => state.project);
    return useCropCardModel({ recipe: project.recipes[0]!, projectNode: project.nodes[0]! }, false);
  });
  expect(result.current.view.name).toBe("进阶作物管理器 II");
  expect(result.current.view.glanceArt).toBe("/HV.png");
  const before = useFactoryStore.getState().project;
  act(() => setLocale("en-US"));
  expect(result.current.view.name).toBe("Advanced Crop Manager II");
  expect(result.current.view.tier?.label).toBe("HV");
  expect(useFactoryStore.getState().project).toBe(before);
  act(() => result.current.actions.stepTier(-1));
  expect(result.current.view.name).toBe("Advanced Crop Manager");
  expect(result.current.view.glanceArt).toBe("/MV.png");
  expect(useFactoryStore.getState().project.nodes[0]?.overclockTier).toBe("LV");
  expect(useFactoryStore.getState().project.nodes[0]?.machineConfigTiers?.cropManagerTier).toBe("2");
});
