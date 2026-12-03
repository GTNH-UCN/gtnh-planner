import { pinyin } from "pinyin-pro";

const HAN = /\p{Script=Han}/u;
const HAN_RUNS = /\p{Script=Han}+/gu;
const CACHE_LIMIT = 16384;
const pronunciations = new Map();

/** 只把已有名称和别名用于检索，不猜造缺失的英文显示名。 */
export function resourceSearchNames(resource) {
  return [...new Set([
    resource?.displayName,
    ...Object.values(resource?.localizedNames ?? {}),
    ...(resource?.searchAliases ?? []),
  ].filter((name) => typeof name === "string" && name.trim()))];
}

/** 拼音只在建立索引时生成；有界缓存复用配方里反复出现的物料名。 */
export function pronunciationTokens(names) {
  const full = new Set();
  const initials = new Set();
  for (const name of names) {
    if (!HAN.test(name)) continue;
    for (const match of name.matchAll(HAN_RUNS)) {
      const run = match[0];
      // 长说明保留原文搜索；不为整段 tooltip 枚举读音。
      if (run.length > 80) continue;
      let entry = pronunciations.get(run);
      if (!entry) {
        const syllables = pinyin(run, { toneType: "none", type: "array", v: true })
          .map((part) => part.toLowerCase().replace(/ü/g, "v"));
        entry = { full: [...new Set([syllables.join(""), ...syllables])], initials: syllables.map((part) => part[0]).join("") };
        if (pronunciations.size >= CACHE_LIMIT) pronunciations.delete(pronunciations.keys().next().value);
        pronunciations.set(run, entry);
      }
      entry.full.forEach((token) => full.add(token));
      if (entry.initials.length >= 2) initials.add(entry.initials);
    }
  }
  return { pinyin: [...full], initials: [...initials] };
}

/** 注册名和矿辞保留原文，并拆开驼峰词供英文查询使用。 */
export function identitySearchText(resource) {
  const text = [resource?.id, ...(resource?.oreDictionary ?? [])].filter(Boolean).join(" ");
  return `${text} ${text.replace(/([a-z])([A-Z])/g, "$1 $2")}`;
}
