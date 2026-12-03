import { useFactoryStore } from "@/store/factory-store";

/** 导览通过注册名和矿辞识别示例资源，显示名可以来自任何语言的导出。 */
const IDENTITIES: Record<string, { ore?: string; id?: string }> = {
  "Iron Plate": { ore: "plateIron" },
  "Iron Ingot": { ore: "ingotIron", id: "minecraft:iron_ingot" },
  "Sulfur Dust": { ore: "dustSulfur" },
  "Hydrogen Cell": { ore: "cellHydrogen" },
  "Sulfuric Acid": { id: "sulfuricacid" },
  "Oxygen": { id: "oxygen" },
  "Water": { id: "water" },
  "Sugar": { ore: "dustSugar", id: "minecraft:sugar" },
  "Charcoal": { ore: "gemCharcoal", id: "minecraft:coal@1" },
};

export function tourResourceMatches(resource: { id: string; displayName?: string; oreDictionary?: string[]; localizedNames?: { "en-US"?: string } }, name: string): boolean {
  const identity = IDENTITIES[name];
  if (identity?.ore && resource.oreDictionary?.includes(identity.ore)) return true;
  if (identity?.id && resource.id === identity.id) return true;
  return resource.localizedNames?.["en-US"] === name || resource.displayName === name;
}

let cachedDataset: unknown;
let cachedRecipes: unknown;
let identities = new Map<string, Set<string>>();
let replacements: Array<[string, string]> = [];

/** 数据集或配方引用变化时重建；逐帧定位只遍历少量导览名称。 */
function refreshIdentities(): void {
  const state = useFactoryStore.getState();
  if (state.dataset === cachedDataset && state.project.recipes === cachedRecipes) return;
  cachedDataset = state.dataset;
  cachedRecipes = state.project.recipes;
  const resources = [...(state.dataset?.resources ?? []), ...state.project.recipes.flatMap((recipe) => [...recipe.inputs, ...recipe.outputs])];
  identities = new Map(Object.keys(IDENTITIES).map((name) => [name, new Set<string>()]));
  const actualNames = new Map<string, string>();
  for (const resource of resources) {
    for (const [name, ids] of identities) {
      if (!tourResourceMatches(resource, name)) continue;
      ids.add(resource.id);
      if (resource.displayName && resource.displayName !== name) actualNames.set(resource.displayName, name);
    }
  }
  replacements = [...actualNames].sort((left, right) => right[0].length - left[0].length);
}

export function tourResourceIds(name: string): ReadonlySet<string> {
  refreshIdentities();
  return identities.get(name) ?? new Set<string>();
}

/** 兼容旧导览中的资源行正则，只在导览读取时构造对应的英文示例文字。 */
export function canonicalTourText(text: string): string {
  refreshIdentities();
  let value = text;
  for (const [actual, name] of replacements) value = value.split(actual).join(name);
  return value;
}

/** 导览示例机器使用配方图身份，不依赖导出显示语言。 */
export function canonicalTourMachine(raw: string): string {
  const key = raw.toLowerCase();
  if (/large.*chemical|chemical.*large|multiblock.*chemical/.test(key)) return "Large Chemical Reactor";
  if (/bender|bending/.test(key)) return "Bending Machine";
  if (/electroly/.test(key)) return "Electrolyzer";
  if (/mixer/.test(key)) return "Mixer";
  return raw;
}
