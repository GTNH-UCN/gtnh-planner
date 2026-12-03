import { useFactoryStore } from "@/store/factory-store";
import { queryRecipeDatasetResources } from "@/lib/datasets/browser-loader";
import { DEFAULT_DATASET_MANIFEST_URL } from "@/lib/datasets/remote";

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

export function tourResourceMatches(resource: { id: string; displayName?: string; oreDictionary?: string[]; localizedNames?: { "en-US"?: string; "zh-CN"?: string } }, name: string): boolean {
  const identity = IDENTITIES[name];
  if (identity?.ore && resource.oreDictionary?.includes(identity.ore)) return true;
  if (identity?.id && resource.id === identity.id) return true;
  return resource.localizedNames?.["en-US"] === name || resource.displayName === name;
}

type TourResource = Parameters<typeof tourResourceMatches>[0];
let queryVersion: string | undefined;
let queryResources = new Map<string, TourResource>();
let queryRevision = 0;
let cachedQueryRevision = -1;

/** 仅保留导览示例的真实资源身份，跨查询翻页保留，换数据版本时清空。 */
export function registerTourResources(resources: readonly TourResource[], versionId: string): void {
  resetQueryVersion();
  if (versionId !== queryVersion) return;
  for (const resource of resources) {
    if (Object.keys(IDENTITIES).some((name) => tourResourceMatches(resource, name))) {
      queryResources.set(resource.id, resource);
    }
  }
  queryRevision++;
}

/** 导览开始前只查询九种示例的真实元数据，使尚未添加的配方也能按身份识别。 */
export async function preloadTourResources(signal: AbortSignal): Promise<void> {
  const state = useFactoryStore.getState();
  const version = state.datasetManifest?.versions.find((entry) => entry.id === state.selectedDatasetVersionId);
  if (!version) throw new Error("Tour needs a selected dataset version.");
  await Promise.all(Object.values(IDENTITIES).map(async (identity) => {
    const answer = await queryRecipeDatasetResources(
      state.datasetManifestUrl ?? DEFAULT_DATASET_MANIFEST_URL,
      version,
      { query: identity.id ?? identity.ore!, offset: 0, limit: 120 },
      { signal },
    );
    signal.throwIfAborted();
    registerTourResources(answer.resources, version.id);
  }));
  signal.throwIfAborted();
  if (useFactoryStore.getState().selectedDatasetVersionId !== version.id) {
    throw new Error(`Tour dataset changed while loading ${version.id}. Start the tour again.`);
  }
  for (const name of Object.keys(IDENTITIES)) {
    if (tourResourceIds(name).size === 0) throw new Error(`Tour resource ${name} is missing from dataset ${version.id}.`);
  }
}

function resetQueryVersion(): void {
  const version = useFactoryStore.getState().selectedDatasetVersionId;
  if (version === queryVersion) return;
  queryVersion = version;
  queryResources = new Map();
  queryRevision++;
}

let cachedDataset: unknown;
let cachedRecipes: unknown;
let identities = new Map<string, Set<string>>();
let replacements: Array<[string, string]> = [];

/** 数据集或配方引用变化时重建；逐帧定位只遍历少量导览名称。 */
function refreshIdentities(): void {
  const state = useFactoryStore.getState();
  resetQueryVersion();
  if (state.dataset === cachedDataset && state.project.recipes === cachedRecipes && queryRevision === cachedQueryRevision) return;
  cachedQueryRevision = queryRevision;
  cachedDataset = state.dataset;
  cachedRecipes = state.project.recipes;
  const resources = [...(state.dataset?.resources ?? []), ...(state.dataset?.resourceIndex ?? []), ...queryResources.values(), ...state.project.recipes.flatMap((recipe) => [...recipe.inputs, ...recipe.outputs])];
  identities = new Map(Object.keys(IDENTITIES).map((name) => [name, new Set<string>()]));
  const actualNames = new Map<string, string>();
  for (const resource of resources) {
    for (const [name, ids] of identities) {
      if (!tourResourceMatches(resource, name)) continue;
      ids.add(resource.id);
      for (const alias of [resource.displayName, ...Object.values(resource.localizedNames ?? {})]) {
        if (alias && alias !== name) actualNames.set(alias, name);
      }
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
