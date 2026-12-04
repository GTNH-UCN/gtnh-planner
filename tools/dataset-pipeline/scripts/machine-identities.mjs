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
  // 紧凑元数据的 resources 已排除歧义；不能从催化剂重新引入被排除的译名。
  visit(raw?.format === "gtnh-machine-metadata.v1" ? raw.resources : raw);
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

/** 合成蜜蜂、种子和刷怪笼没有对应物品 ID，按所属域及运行时身份匹配名称。 */
export function englishSubjectNames(raw) {
  const candidates = new Map();
  const add = (domain, subject, displayName) => {
    const key = subjectNameKey(domain, subject);
    if (!key || typeof displayName !== "string" || !displayName.trim()) return;
    const names = candidates.get(key) ?? new Set();
    names.add(displayName);
    candidates.set(key, names);
  };
  if (raw?.format === "gtnh-machine-metadata.v1") {
    // 与资源译名相同，紧凑数据只读取已消歧的专用数组，旧格式缺失时不猜名称。
    for (const entry of raw.subjects ?? []) {
      add(entry.domain, {
        id: entry.id, uid: entry.id, key: entry.id, owner: entry.owner,
      }, entry.displayName);
    }
  } else {
    for (const domain of raw?.domains ?? raw?.adapters ?? []) {
      if (domain.id === "forestryBees") {
        for (const species of domain.species ?? []) add(domain.id, species, species.name);
      } else if (["ic2Crops", "cropsNhCrops"].includes(domain.id)) {
        for (const crop of domain.crops ?? []) add(domain.id, crop, crop.name);
      } else if (domain.id === "mobDrops") {
        for (const mob of domain.mobs ?? []) add(domain.id, mob, mob.displayName);
      }
    }
  }
  return new Map([...candidates].filter(([, names]) => names.size === 1).map(([key, names]) => [key, [...names][0]]));
}

/** 仅使用稳定身份查询英文主体名，不把中文名或注册名当作英文回退。 */
export function lookupEnglishSubjectName(domain, subject, englishNames) {
  const key = subjectNameKey(domain, subject);
  return key ? englishNames.get(key) : undefined;
}

function subjectNameKey(domain, subject) {
  const id = domain === "forestryBees" ? subject?.uid
    : domain === "mobDrops" ? subject?.key : subject?.id;
  if (!["forestryBees", "ic2Crops", "cropsNhCrops", "mobDrops"].includes(domain) ||
    typeof id !== "string" || !id.trim()) return undefined;
  const owner = domain === "ic2Crops" ? subject?.owner : "";
  if (typeof owner !== "string" || (domain === "ic2Crops" && !owner.trim())) return undefined;
  return JSON.stringify([domain, owner, id]);
}

/** 单独提取英文元数据，后续中文重建不必同时保留两份完整配方对象。 */
export function extractEnglishMachineMetadata(raw) {
  const maps = (raw.domains ?? []).find((domain) => domain.id === "gregtech")?.recipeMaps ?? [];
  return {
    format: "gtnh-machine-metadata.v1",
    generatedAt: raw.generatedAt,
    minecraftVersion: raw.minecraftVersion,
    loadedMods: raw.loadedMods,
    domains: [{ id: "gregtech", recipeMaps: maps.map(({ id, name, catalysts }) => ({ id, name, catalysts })) }],
    resources: [...englishResourceNames(raw)].map(([key, displayName]) => {
      const [kind, id, nbt] = JSON.parse(key);
      return { kind, id, displayName, ...(nbt ? { nbt } : {}) };
    }),
    subjects: [...englishSubjectNames(raw)].map(([key, displayName]) => {
      const [domain, owner, id] = JSON.parse(key);
      return { domain, id, ...(owner ? { owner } : {}), displayName };
    }),
  };
}

/** 英文导出只补展示名称；机器数学仍使用已核实身份与主导出的参数。 */
export function prepareMachineIdentities(raw, english, { allowedModDifferences = [] } = {}) {
  const domains = raw.domains ?? raw.adapters ?? [];
  const englishDomains = english?.domains ?? english?.adapters ?? [];
  const mapsOf = (list) => list.find((domain) => domain.id === "gregtech")?.recipeMaps ?? [];
  const englishMaps = new Map(mapsOf(englishDomains).map((map) => [map.id, map]));
  if (english) {
    if (!Array.isArray(raw.loadedMods) || !Array.isArray(english.loadedMods)) {
      throw new Error("English machine metadata requires both loaded mod sets.");
    }
    const sourceMods = new Set(raw.loadedMods);
    const englishMods = new Set(english.loadedMods);
    const differences = [...new Set([...sourceMods, ...englishMods])]
      .filter((id) => sourceMods.has(id) !== englishMods.has(id));
    // 导出工具可能单独增减；仅放行调用者已核实并逐项声明的差异。
    const unexpected = differences.filter((id) => !allowedModDifferences.includes(id));
    if (unexpected.length) {
      throw new Error(`English machine metadata must come from the same loaded mod set. Unexpected differences: ${unexpected.sort().join(", ")}`);
    }
  }
  if (english && raw.minecraftVersion !== english.minecraftVersion) {
    throw new Error("English machine metadata must come from the same Minecraft version.");
  }
  for (const map of mapsOf(domains)) {
    const englishMap = englishMaps.get(map.id);
    const mapSuffix = map.id.split(".").at(-1).toLowerCase();
    const exactMapName = identities.curatedNames.find((name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "") === mapSuffix);
    map.canonicalName = identities.recipeMaps[map.id] ?? exactMapName ?? map.id;
    const englishCatalysts = new Map((englishMap?.catalysts ?? []).map((c) => [c.resource?.id, c]));
    for (const catalyst of map.catalysts ?? []) {
      const resourceId = catalyst.resource?.id;
      const paired = englishCatalysts.get(resourceId);
      if (paired && paired.sourceClass !== catalyst.sourceClass) {
        throw new Error(`English machine metadata has a different implementation for ${resourceId}.`);
      }
      const snapshot = identities.resources[resourceId];
      // 配方图归属由本次导出决定；旧版表中的 map 列表不能否认同一注册机器的新归属。
      const known = snapshot?.sourceClass === catalyst.sourceClass ? snapshot : undefined;
      catalyst.canonicalName = known?.name ?? identities.sourceClasses[catalyst.sourceClass];
      catalyst.voltageTier = known?.voltageTier;
      catalyst.recipeMapId = map.id;
    }
  }
  return raw;
}
