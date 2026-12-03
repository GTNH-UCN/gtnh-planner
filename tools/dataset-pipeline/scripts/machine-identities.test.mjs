import { describe, expect, it } from "vitest";
import sourceMaps from "./__fixtures__/chinese-machine-catalysts.json";
import { prepareMachineIdentities, englishResourceNames, localizedResourceNames, extractEnglishMachineMetadata } from "./machine-identities.mjs";
import { buildMachineHandlerTemplates, instantiateRecipeMachineHandlers } from "./machine-configs.mjs";
import { getRecipeMachineHandlers, applyMachineHandlerToRecipe, isSteamMachineHandler } from "../../../src/lib/model/recipe-rules.ts";
import { getMachineBehaviour } from "../../../src/lib/machines/machine-table.ts";
import { getFusionMachine, isFusionRecipe } from "../../../src/lib/machines/fusion.ts";
import { recipeSchema } from "../../../src/lib/model/schemas.ts";

const base = { id: "identity-case", name: "身份检查", machineType: "Bending Machine", minimumTier: "LV", durationTicks: 100, eut: 30, inputs: [], outputs: [] };
function maps() {
  return prepareMachineIdentities({ minecraftVersion: "1.7.10", domains: [{ id: "gregtech", recipeMaps: structuredClone(sourceMaps) }] }).domains[0].recipeMaps;
}
function templates(id) {
  const map = maps().find((entry) => entry.id === id);
  return buildMachineHandlerTemplates(map.canonicalName, map.catalysts);
}

describe("本地化机器身份", () => {
  it("保留卷板机十二个真实电压等级及三种多方块，不依赖中文名称生成身份", () => {
    expect(sourceMaps.find((map) => map.id === "gt.recipe.metalbender").catalysts).toHaveLength(15);
    const handlers = templates("gt.recipe.metalbender");
    expect(handlers).toHaveLength(4);
    const single = handlers.find((handler) => handler.kind === "single");
    expect(single.minimumTier).toBe("LV");
    expect(single.maximumTier).toBe("UMV");
    expect(single.availableTiers).toHaveLength(12);
    expect(single.machineType).toBe("Bending Machine");
    expect(single.label).toBe("基础卷板机");
    expect(handlers.find((handler) => handler.machineType === "Industrial Bending Machine")).toBeDefined();
    expect(new Set(handlers.map((handler) => handler.id)).size).toBe(4);
    const map = maps().find((entry) => entry.id === "gt.recipe.metalbender");
    const reverse = buildMachineHandlerTemplates(map.canonicalName, [...map.catalysts].reverse());
    expect(reverse.find((handler) => handler.kind === "single").id).toBe(single.id);
  });

  it("普通与压缩聚变控制器分别保留五档，未知的球状闪电也不丢失", () => {
    const handlers = templates("gt.recipe.fusionreactor");
    expect(handlers).toHaveLength(11);
    expect(handlers.filter((handler) => getFusionMachine(handler.machineType)?.compact)).toHaveLength(5);
    expect(handlers.filter((handler) => getFusionMachine(handler.machineType)?.compact === false)).toHaveLength(5);
    expect(handlers.find((handler) => handler.label === "球状闪电").notes).toBe("Machine-specific modifiers are not verified for this export.");
    expect(isFusionRecipe({ machineType: "核聚变反应堆", metadata: { recipeMapId: "gt.recipe.fusionreactor" } })).toBe(true);
  });

  it("中文蒸汽名称使用规范身份计算，且不收取 EU", () => {
    const handlers = instantiateRecipeMachineHandlers(templates("gt.recipe.furnace"), base);
    const steam = handlers.find((handler) => handler.machineType === "Steam Furnace");
    expect(steam.label).toBe("蒸汽熔炉");
    expect(isSteamMachineHandler(steam)).toBe(true);
    const applied = applyMachineHandlerToRecipe({ ...base, machineHandlers: handlers }, { machineHandlerId: steam.id });
    expect(applied.eut).toBe(0);
  });

  it("旧选择通过 legacyIds 恢复，中文同种类机器不会在前端再次合并", () => {
    const handlers = instantiateRecipeMachineHandlers(templates("gt.recipe.metalbender"), base);
    const recipe = { ...base, machineDisplayName: "卷板机", machineHandlers: handlers };
    expect(getRecipeMachineHandlers(recipe)).toHaveLength(4);
    const applied = applyMachineHandlerToRecipe(recipe, { machineHandlerId: "industrial-bending-machine" });
    expect(applied.machineType).toBe("Industrial Bending Machine");
    expect(getMachineBehaviour(applied.machineType)).toBeDefined();
    expect(recipeSchema.parse(recipe).machineDisplayName).toBe("卷板机");
    expect(recipeSchema.parse(recipe).machineHandlers[0].legacyIds).toBeDefined();
  });

  it("同资源的不同实现拒绝配对英文元数据", () => {
    const raw = { minecraftVersion: "1.7.10", domains: [{ id: "gregtech", recipeMaps: structuredClone(sourceMaps) }] };
    const english = structuredClone(raw);
    english.domains[0].recipeMaps[0].catalysts[0].sourceClass = "different.machine.Class";
    expect(() => prepareMachineIdentities(raw, english)).toThrow("different implementation");
  });

  it("只从实际英文输入补充译名，并区分改变名称的 NBT", () => {
    const zh = { kind: "item", id: "test:plate", displayName: "钢板" };
    expect(localizedResourceNames(zh, englishResourceNames(undefined))).toEqual({ "zh-CN": "钢板" });
    const lookup = englishResourceNames([{ ...zh, displayName: "Steel Plate" }, { ...zh, nbt: "{variant:1}", displayName: "Special Plate" }]);
    expect(localizedResourceNames(zh, lookup)).toEqual({ "zh-CN": "钢板", "en-US": "Steel Plate" });
    expect(localizedResourceNames({ ...zh, nbt: "{variant:1}" }, lookup)["en-US"]).toBe("Special Plate");
    const ambiguous = englishResourceNames([{ ...zh, displayName: "Steel Plate" }, { ...zh, displayName: "Other Plate" }]);
    expect(localizedResourceNames(zh, ambiguous)["en-US"]).toBeUndefined();
  });

  it("英文接缝只保留身份和真实译名，同源校验仍然生效", () => {
    const raw = {
      minecraftVersion: "1.7.10", loadedMods: ["gregtech", "dreamcraft"],
      domains: [{ id: "gregtech", recipeMaps: [{ id: "gt.recipe.test", name: "Test Machine", catalysts: [], recipes: [{
        itemOutputs: [{ kind: "item", id: "test:plate", displayName: "Steel Plate" }],
      }] }] }],
    };
    const metadata = extractEnglishMachineMetadata(raw);
    expect(metadata.domains[0].recipeMaps[0].recipes).toBeUndefined();
    expect(localizedResourceNames({ kind: "item", id: "test:plate", displayName: "钢板" }, englishResourceNames(metadata)))
      .toEqual({ "zh-CN": "钢板", "en-US": "Steel Plate" });
    const chinese = structuredClone(raw);
    chinese.loadedMods.reverse();
    expect(() => prepareMachineIdentities(chinese, metadata)).not.toThrow();
    chinese.loadedMods.push("other-mod");
    expect(() => prepareMachineIdentities(chinese, metadata)).toThrow("same loaded mod set");
    chinese.loadedMods.pop();
    chinese.minecraftVersion = "1.12.2";
    expect(() => prepareMachineIdentities(chinese, metadata)).toThrow("same Minecraft version");
  });
});
