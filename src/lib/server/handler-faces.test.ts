import { describe, expect, it } from "vitest";
import { withSynthesizedHandlerIcons } from "./dataset-query";

type Catalog = Parameters<typeof withSynthesizedHandlerIcons>[0];

const resource = (id: string, displayName: string) => ({ kind: "item", id, displayName, recipeCount: 1 });

describe("faces for the machines the app adds", () => {
  const catalog = {
    machineHandlerIcons: [],
    resources: [
      resource("magicbees:magicapiary", "Magic Apiary"),
      resource("forestry:alveary", "Alveary"),
      resource("gregtech:gt.blockmachines@9399", "Industrial Apiary"),
      // Gendustry's block shares the name; listed later, a name lookup would take it.
      resource("gendustry:industrialapiary", "Industrial Apiary"),
      resource("gregtech:gt.blockmachines@14202", "Industrial Apicultural Acclimatiser and Drone Domestication Station"),
    ],
  } as unknown as Catalog;
  const faces = new Map(withSynthesizedHandlerIcons(catalog).map((entry) => [entry.familyId, entry.resource]));

  it("give each bee housing its own block", () => {
    expect(faces.get("magic-apiary")?.id).toBe("magicbees:magicapiary");
    expect(faces.get("alveary")?.id).toBe("forestry:alveary");
    expect(faces.get("industrial-apiary")?.id).toBe("gregtech:gt.blockmachines@9399");
    expect(faces.get("mega-apiary")?.id).toBe("gregtech:gt.blockmachines@14202");
  });

  it("name the Mega Apiary as players do", () => {
    expect(faces.get("mega-apiary")?.displayName).toBe("Mega Apiary");
    expect(faces.get("alveary")?.displayName).toBe("Alveary");
  });

  it("中文导出按真实英文名称补齐作物机器及已有的七个管理器等级", () => {
    const names = [
      ["LV", "基础作物管理器", "Basic Crop Manager"],
      ["MV", "进阶作物管理器", "Advanced Crop Manager"],
      ["HV", "进阶作物管理器 II", "Advanced Crop Manager II"],
      ["EV", "进阶作物管理器 III", "Advanced Crop Manager III"],
      ["IV", "进阶作物管理器 IV", "Advanced Crop Manager IV"],
      ["LuV", "精英作物管理器", "Elite Crop Manager"],
      ["ZPM", "精英作物管理器 II", "Elite Crop Manager II"],
    ];
    const managers = names.map(([, chinese, english], index) => ({
      ...resource(`gregtech:gt.blockmachines@${28001 + index}`, chinese),
      localizedNames: { "zh-CN": chinese, "en-US": english },
    }));
    const farm = { ...resource("gregtech:gt.blockmachines@28055", "工业农场"),
      localizedNames: { "zh-CN": "工业农场", "en-US": "Industrial Farm" } };
    const input = { ...catalog, resources: [...managers, farm] } as unknown as Catalog;
    const before = structuredClone(input);
    const result = withSynthesizedHandlerIcons(input);
    const manager = result.find(entry => entry.familyId === "crop-manager");
    expect(manager?.resource).toMatchObject(managers[0]);
    expect(manager?.tiers?.map(({ tier, resource: icon }) => [tier, icon.id])).toEqual(
      names.map(([tier], index) => [tier, managers[index].id]),
    );
    expect(manager?.tiers?.[2].resource.localizedNames).toEqual(managers[2].localizedNames);
    expect(result.find(entry => entry.familyId === "crop-industrial-farm")?.resource).toMatchObject(farm);
    expect(input).toEqual(before);
  });

  it("自动合成台与蜂房优先匹配真实 ID，不能误选其他模组的同名方块", () => {
    const input = {
      ...catalog,
      resources: [
        ...catalog.resources.map(item => ({ ...item, displayName: "中文机器名" })),
        { ...resource("gregtech:gt.blockmachines@31091", "低压自动合成台"),
          localizedNames: { "en-US": "Low Voltage Auto Workbench" } },
        { ...resource("buildcraft|factory:autoworkbenchblock", "其他合成台"),
          localizedNames: { "en-US": "Auto Workbench (LV)" } },
        { ...resource("gendustry:industrialapiary", "其他工业蜂房"),
          localizedNames: { "en-US": "Industrial Apiary" } },
      ],
    } as unknown as Catalog;
    const result = new Map(withSynthesizedHandlerIcons(input).map(entry => [entry.familyId, entry.resource]));
    expect(result.get("auto-workbench")?.id).toBe("gregtech:gt.blockmachines@31091");
    for (const familyId of ["magic-apiary", "alveary", "industrial-apiary", "mega-apiary"]) {
      expect(result.get(familyId)?.id).toBe(faces.get(familyId)?.id);
    }
  });

  it("搜索别名不生成机器身份，已有家族条目保持不变", () => {
    const existing = { familyId: "crop-manager", resource: resource("test:existing", "已有管理器") };
    const result = withSynthesizedHandlerIcons({
      ...catalog,
      machineHandlerIcons: [existing],
      resources: [{ ...resource("test:unrelated", "其他物品"), searchAliases: ["Industrial Farm"] }],
    } as unknown as Catalog);
    expect(result).toEqual([existing]);
    expect(result[0]).toBe(existing);
  });
});
