import identities from "../../../src/lib/machines/data/machine-identities.json" with { type: "json" };

export const verifiedMachineNames = new Set(identities.curatedNames.map((name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "")));

/** 同一物品的 NBT 可能改变名称；只有英文候选唯一时才建立译名对应。 */
export function englishResourceNames(raw) {
  const candidates = new Map();
  const visit = (value) => {
    if (!value || typeof value !== "object") return;
    if (["item", "fluid", "aspect"].includes(value.kind) && value.id && value.displayName) {
      const key = JSON.stringify([value.kind, value.id, value.nbt ?? ""]);
      const names = candidates.get(key) ?? new Set();
      names.add(value.displayName);
      candidates.set(key, names);
    }
    for (const child of Object.values(value)) visit(child);
  };
  visit(raw);
  return new Map([...candidates].filter(([, names]) => names.size === 1).map(([key, names]) => [key, [...names][0]]));
}

/** 无英文输入时仅保留实际中文名称，不从注册名反推英文译名。 */
export function localizedResourceNames(resource, englishNames) {
  const names = { ...resource.localizedNames };
  if (/[\u3400-\u9fff]/u.test(resource.displayName ?? "")) names["zh-CN"] = resource.displayName;
  const english = englishNames.get(JSON.stringify([resource.kind, resource.id, resource.nbt ?? ""]));
  if (english) names["en-US"] = english;
  return Object.keys(names).length ? names : undefined;
}

/** 单独提取英文元数据，后续中文重建不必同时保留两份完整配方对象。 */
export function extractEnglishMachineMetadata(raw) {
  const maps = (raw.domains ?? []).find((domain) => domain.id === "gregtech")?.recipeMaps ?? [];
  return {
    format: "gtnh-machine-metadata.v1",
    minecraftVersion: raw.minecraftVersion,
    loadedMods: raw.loadedMods,
    domains: [{ id: "gregtech", recipeMaps: maps.map(({ id, name, catalysts }) => ({ id, name, catalysts })) }],
    resources: [...englishResourceNames(raw)].map(([key, displayName]) => {
      const [kind, id, nbt] = JSON.parse(key);
      return { kind, id, displayName, ...(nbt ? { nbt } : {}) };
    }),
  };
}

/** 只有资源 ID 和实现类均匹配时，才复用已有英文身份；显示名始终来自本次导出。 */
export function prepareMachineIdentities(raw, english) {
  const domains = raw.domains ?? raw.adapters ?? [];
  const englishDomains = english?.domains ?? english?.adapters ?? [];
  const mapsOf = (list) => list.find((domain) => domain.id === "gregtech")?.recipeMaps ?? [];
  const englishMaps = new Map(mapsOf(englishDomains).map((map) => [map.id, map]));
  if (english && raw.loadedMods && english.loadedMods &&
      JSON.stringify([...raw.loadedMods].sort()) !== JSON.stringify([...english.loadedMods].sort())) {
    throw new Error("English machine metadata must come from the same loaded mod set.");
  }
  if (english && raw.minecraftVersion !== english.minecraftVersion) {
    throw new Error("English machine metadata must come from the same Minecraft version.");
  }
  for (const map of mapsOf(domains)) {
    const englishMap = englishMaps.get(map.id);
    const mapSuffix = map.id.split(".").at(-1).toLowerCase();
    const exactMapName = identities.curatedNames.find((name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "") === mapSuffix);
    map.canonicalName = englishMap?.name ?? identities.recipeMaps[map.id] ?? exactMapName ?? map.id;
    const englishCatalysts = new Map((englishMap?.catalysts ?? []).map((c) => [c.resource?.id, c]));
    for (const catalyst of map.catalysts ?? []) {
      const resourceId = catalyst.resource?.id;
      const paired = englishCatalysts.get(resourceId);
      if (paired && paired.sourceClass !== catalyst.sourceClass) {
        throw new Error(`English machine metadata has a different implementation for ${resourceId}.`);
      }
      const snapshot = identities.resources[resourceId];
      const known = snapshot?.sourceClass === catalyst.sourceClass && snapshot.recipeMapIds.includes(map.id) ? snapshot : undefined;
      catalyst.canonicalName = paired?.resource?.displayName ?? known?.name ?? identities.sourceClasses[catalyst.sourceClass];
      catalyst.canonicalTooltip = paired?.resource?.tooltip;
      catalyst.voltageTier = known?.voltageTier;
      catalyst.recipeMapId = map.id;
    }
  }
  return raw;
}
