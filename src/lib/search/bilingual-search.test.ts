import { describe, expect, it } from "vitest";
import {
  buildNameSearchFields, matchSearchEntry, parseSearchQuery, searchEntryTokens,
  searchVocabularyNames, buildSearchVocabulary, buildTextSearchIndex,
  buildTokenSearchIndex, queryTextSearchIndex, resolveSearchPhases,
} from "./index";
import { datasetResourceSchema } from "../datasets/schemas";
import { resourceAmountSchema } from "../model/schemas";

const plate = {
  id: "gregtech:gt.metaitem.01@17001", displayName: "钢板",
  localizedNames: { "zh-CN": "钢板", "en-US": "Steel Plate" },
  searchAliases: ["Steel Sheet"], oreDictionary: ["plateSteel"],
};

describe("中英名称与拼音使用同一候选和评分链路", () => {
  const fields = [buildNameSearchFields(plate), buildNameSearchFields({ id: "test:steel", displayName: "石头" })];
  const index = buildTokenSearchIndex(fields.map(searchEntryTokens), [0, 1]);
  const vocabulary = buildSearchVocabulary(searchVocabularyNames(plate));
  const search = (value: string) => resolveSearchPhases(parseSearchQuery(value), vocabulary, (query, options) =>
    (queryTextSearchIndex(index, query, options) ?? [0, 1])
      .filter((id) => matchSearchEntry(query, fields[id], options) !== undefined));

  it.each(["钢板", "钢", "Steel Plate", "steel sheet", "gangban", "gang ban", "gb", "gang 钢", "plateSteel"])("%s 能找到同一物料", (query) => {
    expect(search(query).results).toContain(0);
  });

  it("转置错拼通过词库纠正后仍进入候选索引", () => {
    const result = search("gangbna");
    expect(result.results).toContain(0);
    expect(result.phase).toBe("corrected");
  });

  it("真实英文名称优先于拼音同音名称", () => {
    const query = parseSearchQuery("gangban");
    const exact = buildNameSearchFields({ id: "named", displayName: "Gangban" });
    expect(matchSearchEntry(query, exact)).toBeGreaterThan(matchSearchEntry(query, fields[0])!);
  });

  it("不同语言的完整名称获得相同精确名称权重", () => {
    expect(matchSearchEntry(parseSearchQuery("Steel Plate"), fields[0])).toBeGreaterThan(8);
    expect(matchSearchEntry(parseSearchQuery("钢板"), fields[0])).toBeGreaterThan(8);
  });

  it("游戏颜色和字体代码不进入英文名称的候选或评分", () => {
    const formatted = buildNameSearchFields({ id: "gregtech:controller", displayName: "§l§8Indistinct Tentacle" });
    const plain = buildNameSearchFields({ id: "gregtech:controller", displayName: "Indistinct Tentacle" });
    const query = parseSearchQuery("indistinct tentacle");
    const candidates = buildTokenSearchIndex([searchEntryTokens(formatted)], [0]);
    expect(queryTextSearchIndex(candidates, query)).toEqual([0]);
    expect(matchSearchEntry(query, formatted)).toBe(matchSearchEntry(query, plain));
  });

  it("单字母不扩展成拼音或首字母的广泛匹配", () => {
    expect(matchSearchEntry(parseSearchQuery("g"), buildNameSearchFields({ id: "test:1", displayName: "钢板" }))).toBeUndefined();
  });

  it("词典不把缺失英文名伪装成真实翻译，矿辞驼峰词仍可搜索", () => {
    const chineseOnly = buildNameSearchFields({ ...plate, localizedNames: undefined, searchAliases: undefined });
    expect(matchSearchEntry(parseSearchQuery("steel plate"), chineseOnly)).toBeDefined();
    expect(chineseOnly.nameTexts).toEqual(["钢板"]);
  });

  it("错误查询不会被无条件当成已找到", () => {
    expect(search("notarealresource").results).toEqual([]);
  });

  it.each(["constructor", "Constructor", "CONSTRUCTOR", "constructors"])("%s 只作为搜索词进入候选和评分，不读取继承属性", (text) => {
    const resources = [
      buildNameSearchFields({ id: "test:constructor", displayName: "Constructor" }),
      buildNameSearchFields(plate),
    ];
    const candidates = buildTokenSearchIndex(resources.map(searchEntryTokens), [0, 1]);
    const query = parseSearchQuery(text);
    expect(query.terms[0].variants.every(variant => Array.isArray(variant.tokens))).toBe(true);
    const matching = (queryTextSearchIndex(candidates, query) ?? [0, 1])
      .filter(id => matchSearchEntry(query, resources[id]) !== undefined);
    expect(matching).toEqual([0]);
    expect(query.terms[0].raw).toBe(text.toLowerCase());
  });
});

describe("配方扁平文本中的拼音索引", () => {
  it.each([["setel", "Steel Plate"], ["tnog", "铜板"], ["abdcefhg", "abcdefgh"]])("短词 %s 的转置错拼不因缺少共同三元组而丢失", (query, name) => {
    const fields = buildNameSearchFields({ id: "test:resource", displayName: name });
    const index = buildTokenSearchIndex([searchEntryTokens(fields)], [0]);
    const vocabulary = buildSearchVocabulary(searchVocabularyNames({ displayName: name }));
    const result = resolveSearchPhases(parseSearchQuery(query), vocabulary, (parsed, options) =>
      (queryTextSearchIndex(index, parsed, options) ?? [0])
        .filter(() => matchSearchEntry(parsed, fields, options) !== undefined));
    expect(result.results).toEqual([0]);
    expect(result.phase).toBe("corrected");
  });

  it("预筛选包含读音，但读音评分仍低于原文", () => {
    const index = buildTextSearchIndex(["卷板机 钢板", "Gangban"], [0, 1]);
    const query = parseSearchQuery("gangban");
    expect(queryTextSearchIndex(index, query)).toEqual([0, 1]);
    expect(matchSearchEntry(query, index.fieldsByEntry![1])).toBeGreaterThan(matchSearchEntry(query, index.fieldsByEntry![0])!);
  });

  it.each(["lvqi", "lüqi", "lǜqi", "lv qi"])("氯气接受 %s", (query) => {
    expect(matchSearchEntry(parseSearchQuery(query), buildNameSearchFields({ id: "chlorine", displayName: "氯气" }))).toBeDefined();
  });

  it("不把 lu 强行当作 lv", () => {
    expect(matchSearchEntry(parseSearchQuery("luqi"), buildNameSearchFields({ id: "chlorine", displayName: "氯气" }))).toBeUndefined();
  });
});

describe("本地化检索字段通过边界 schema 保留", () => {
  it("dataset 和计划资源均保留名称与别名", () => {
    const input = { ...plate, kind: "item", amount: 1 };
    expect(datasetResourceSchema.parse(input).localizedNames).toEqual(plate.localizedNames);
    expect(resourceAmountSchema.parse(input).searchAliases).toEqual(plate.searchAliases);
  });
});
