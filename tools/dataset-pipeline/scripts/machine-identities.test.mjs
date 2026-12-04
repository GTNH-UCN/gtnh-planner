import { describe, expect, it } from "vitest";
import sourceMaps from "./__fixtures__/chinese-machine-catalysts.json";
import { prepareMachineIdentities, englishResourceNames, localizedResourceNames, englishSubjectNames, lookupEnglishSubjectName, extractEnglishMachineMetadata } from "./machine-identities.mjs";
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
    const raw = { minecraftVersion: "1.7.10", loadedMods: [], domains: [{ id: "gregtech", recipeMaps: structuredClone(sourceMaps) }] };
    const english = structuredClone(raw);
    english.domains[0].recipeMaps[0].catalysts[0].sourceClass = "different.machine.Class";
    expect(() => prepareMachineIdentities(raw, english)).toThrow("different implementation");
  });

  it("机器在新配方图中仍沿用同注册 ID 与实现类的规范身份", () => {
    const fixture = sourceMaps.find(map => map.id === "gt.recipe.metalbender");
    const raw = { domains: [{ id: "gregtech", recipeMaps: [
      { ...structuredClone(fixture), id: "gt.recipe.new-bending-map" },
    ] }] };
    const map = prepareMachineIdentities(raw).domains[0].recipeMaps[0];
    const original = templates("gt.recipe.metalbender");
    const current = buildMachineHandlerTemplates(map.canonicalName, map.catalysts);
    expect(current.map(handler => handler.machineType)).toEqual(original.map(handler => handler.machineType));
    expect(current.find(handler => handler.kind === "single").availableTiers).toEqual(original.find(handler => handler.kind === "single").availableTiers);
    const invalid = structuredClone(raw);
    invalid.domains[0].recipeMaps[0].catalysts[0].sourceClass = "different.machine.Class";
    const changed = prepareMachineIdentities(invalid).domains[0].recipeMaps[0].catalysts[0];
    expect(changed.canonicalName).toBeUndefined();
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

  it("导出工具差异须逐项声明，例外不放行其他模组或实现差异", () => {
    const raw = {
      minecraftVersion: "1.7.10", loadedMods: ["gregtech", "RecEx"],
      domains: [{ id: "gregtech", recipeMaps: structuredClone(sourceMaps) }],
    };
    const english = structuredClone(raw);
    english.loadedMods = ["gregtech"];
    const options = { allowedModDifferences: ["RecEx"] };
    expect(() => prepareMachineIdentities(raw, english)).toThrow("RecEx");
    expect(() => prepareMachineIdentities(raw, english, options)).not.toThrow();
    english.loadedMods.push("unknown-content-mod");
    expect(() => prepareMachineIdentities(raw, english, options)).toThrow("unknown-content-mod");
    english.loadedMods.pop();
    english.domains[0].recipeMaps[0].catalysts[0].sourceClass = "different.machine.Class";
    expect(() => prepareMachineIdentities(raw, english, options)).toThrow("different implementation");
    const missingMods = { ...english, loadedMods: undefined };
    expect(() => prepareMachineIdentities(raw, missingMods, options)).toThrow("both loaded mod sets");
  });

  it("英文导出的名称和工具提示不能改变机器家族、选项或数学参数", () => {
    const raw = {
      minecraftVersion: "1.7.10", loadedMods: ["gregtech"],
      domains: [{ id: "gregtech", recipeMaps: structuredClone(sourceMaps) }],
    };
    const english = structuredClone(raw);
    for (const map of english.domains[0].recipeMaps) {
      map.name = "Different Machine Name";
      for (const catalyst of map.catalysts) {
        catalyst.resource.displayName = "Different English Controller";
        catalyst.resource.tooltip = ["Deprecated", "Speed: +900%", "Voltage IN: 8192 (IV)"];
      }
    }
    const baseline = prepareMachineIdentities(structuredClone(raw));
    const bilingual = prepareMachineIdentities(structuredClone(raw), english);
    expect(bilingual).toEqual(baseline);
    for (let index = 0; index < baseline.domains[0].recipeMaps.length; index++) {
      const first = baseline.domains[0].recipeMaps[index];
      const second = bilingual.domains[0].recipeMaps[index];
      expect(buildMachineHandlerTemplates(second.canonicalName, second.catalysts))
        .toEqual(buildMachineHandlerTemplates(first.canonicalName, first.catalysts));
    }
  });

  it("紧凑英文元数据不会从催化剂重新引入原导出的歧义名称", () => {
    const resource = { kind: "item", id: "test:controller", displayName: "Controller A" };
    const raw = { domains: [{ id: "gregtech", recipeMaps: [{
      id: "gt.recipe.test", catalysts: [{ resource }],
      recipes: [{ itemOutputs: [{ ...resource, displayName: "Controller B" }] }],
    }] }] };
    const metadata = extractEnglishMachineMetadata(raw);
    expect(metadata.resources).toEqual([]);
    expect(englishResourceNames(metadata).size).toBe(0);
  });

  it("合成资源的英文主体名按域及稳定身份提取，往返保留 IC2 作物所有者", () => {
    const raw = { domains: [
      { id: "forestryBees", species: [{ uid: "shared", name: "Forest" }] },
      { id: "ic2Crops", crops: [
        { owner: "IC2", id: "shared", name: "Coffee" },
        { owner: "Other", id: "shared", name: "Custom Coffee" },
      ] },
      { id: "cropsNhCrops", crops: [{ id: "shared", name: "Crop Coffee" }] },
      { id: "mobDrops", mobs: [{ key: "shared", displayName: "Zombie" }] },
    ] };
    const metadata = extractEnglishMachineMetadata(raw);
    expect(metadata.subjects).toHaveLength(5);
    expect(metadata.subjects).toContainEqual({ domain: "ic2Crops", owner: "IC2", id: "shared", displayName: "Coffee" });
    const names = englishSubjectNames(JSON.parse(JSON.stringify(metadata)));
    expect(names).toEqual(englishSubjectNames(raw));
    expect(lookupEnglishSubjectName("forestryBees", { uid: "shared", name: "森林" }, names)).toBe("Forest");
    expect(lookupEnglishSubjectName("ic2Crops", { owner: "IC2", id: "shared" }, names)).toBe("Coffee");
    expect(lookupEnglishSubjectName("ic2Crops", { owner: "Other", id: "shared" }, names)).toBe("Custom Coffee");
    expect(lookupEnglishSubjectName("cropsNhCrops", { id: "shared" }, names)).toBe("Crop Coffee");
    expect(lookupEnglishSubjectName("mobDrops", { key: "shared" }, names)).toBe("Zombie");
    expect(lookupEnglishSubjectName("ic2Crops", { owner: "Unknown", id: "shared" }, names)).toBeUndefined();
  });

  it("主体同身份异名时排除译名，身份或名称缺失时不从展示名猜配对", () => {
    const raw = { domains: [
      { id: "forestryBees", species: [
        { uid: "ambiguous", name: "Forest" }, { uid: "ambiguous", name: "Woodland" },
        { uid: "unique", name: "Meadows" }, { uid: "unique", name: "Meadows" },
        { name: "No UID" }, { uid: "no-name" }, { uid: "blank", name: "  " },
      ] },
      { id: "ic2Crops", crops: [{ id: "missing-owner", name: "Coffee" }, { owner: "IC2", name: "No ID" }] },
      { id: "mobDrops", mobs: [{ displayName: "Missing Key" }] },
    ] };
    const names = englishSubjectNames(raw);
    expect(names.size).toBe(1);
    expect(lookupEnglishSubjectName("forestryBees", { uid: "ambiguous" }, names)).toBeUndefined();
    expect(lookupEnglishSubjectName("forestryBees", { uid: "unique" }, names)).toBe("Meadows");
    expect(lookupEnglishSubjectName("forestryBees", { name: "Meadows" }, names)).toBeUndefined();
    expect(englishSubjectNames(extractEnglishMachineMetadata(raw))).toEqual(names);
    expect(englishSubjectNames(undefined).size).toBe(0);
  });

  it("旧元数据允许缺少主体数组，紧凑主体译名不回读原始域以恢复歧义名称", () => {
    const metadata = {
      format: "gtnh-machine-metadata.v1",
      domains: [{ id: "forestryBees", species: [{ uid: "rejected", name: "Forest" }] }],
    };
    expect(englishSubjectNames(metadata).size).toBe(0);
    metadata.subjects = [
      { domain: "forestryBees", id: "rejected", displayName: "Forest" },
      { domain: "forestryBees", id: "rejected", displayName: "Woodland" },
    ];
    expect(englishSubjectNames(metadata).size).toBe(0);
  });
});
