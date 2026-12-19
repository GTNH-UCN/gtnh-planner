import { beforeAll, describe, expect, it, vi } from "vitest";
import { gzipSync } from "node:zlib";
import path from "node:path";
import fs from "node:fs/promises";
import { scheduler } from "node:timers/promises";

const files = vi.hoisted(() => new Map<string, string | Buffer>());
vi.mock("node:fs/promises", () => ({ default: {
  stat: vi.fn(async () => ({ mtimeMs: 1, size: 1 })),
  readFile: vi.fn(async (name: string) => {
    const contents = files.get(path.basename(name));
    if (contents === undefined) throw new Error(`Unexpected dataset read: ${name}`);
    return contents;
  }),
} }));

import { getDatasetCatalog, getDatasetRecipe, prewarmDatasetVersion, queryDatasetRecipes, queryDatasetResources } from "./dataset-query";

const resource = {
  kind: "item", id: "test:plate", displayName: "钢板", recipeCount: 1,
  localizedNames: { "zh-CN": "钢板", "en-US": "Steel Plate" },
  searchAliases: ["Steel Sheet"], iconPath: "/plate.png",
};
const recipe = {
  id: "plate-recipe", name: "钢板配方", machineType: "Bending Machine",
  machineDisplayName: "卷板机", recipeMap: "Bending Machine", minimumTier: "LV",
  durationTicks: 20, eut: 8, inputs: [],
  outputs: [{ kind: "item", id: resource.id, amount: 1 }],
  source: { recipeMap: "Bending Machine" },
};

beforeAll(() => {
  const put = (name: string, value: unknown) => files.set(name, gzipSync(JSON.stringify(value)));
  files.set("datasets.manifest.json", JSON.stringify({ schemaVersion: 1,
    versions: ["lookup", "summary", "batched"].map((id) => ({ id,
      resourceIndexPath: `/${id}-resources.gz`, recipeIndexPath: `/${id}-recipes.gz`,
      ...(id !== "summary" ? { recipeLookupIndexPath: `/${id}-index.gz` } : {}),
    })),
  }));
  const shards = [{ id: "0", path: "/shard.gz", start: 0, end: 1 }];
  for (const id of ["lookup", "summary"]) {
    put(`${id}-resources.gz`, { resources: [resource], resourceIndex: [resource],
      recipeCount: 1, recipeMaps: [recipe.recipeMap], shards });
    put(`${id}-recipes.gz`, { recipes: [recipe], recipeCount: 1, shards });
  }
  put("lookup-index.gz", { recipeCount: 1, shards, recipeMaps: [recipe.recipeMap],
    recipeIds: [recipe.id], tierIndexes: [1], iconScores: [1],
    searchText: ["钢板 卷板机 Steel Plate Steel Sheet"],
    entries: [[`recipes:item:${resource.id}`, [[0, [0]]]]],
  });
  put("shard.gz", { recipes: [recipe] });

  const texts = [...Array<string>(1024).fill("Iron Ingot"), "钢板 Steel Plate"];
  const batch = { recipeCount: texts.length, recipeMaps: [recipe.recipeMap],
    shards: [{ id: "last", path: "/shard.gz", start: texts.length - 1, end: texts.length }] };
  put("batched-resources.gz", { ...batch, resources: [resource], resourceIndex: [resource] });
  put("batched-index.gz", { ...batch, searchText: texts, tierIndexes: texts.map(() => 1),
    entries: [[`recipes:item:${resource.id}`, [[0, [texts.length - 1]]]]] });
});

it("配方预热分批交还事件循环，并发查词能命中最后一批且热查不重建", async () => {
  const pauses = vi.spyOn(scheduler, "yield");
  const search = (query: string) => queryDatasetRecipes("batched", {
    query, mode: "recipes", maxTier: "all", offset: 0, limit: 10,
  });
  try {
    const [, chinese, pinyin] = await Promise.all([
      prewarmDatasetVersion("batched"), search("钢板"), search("gangban"),
    ]);
    for (const result of [chinese, pinyin]) expect(result.recipes.map((row) => row.id)).toEqual([recipe.id]);
    expect(pauses).toHaveBeenCalled();
    pauses.mockClear();
    expect((await search("steel plate")).recipes).toHaveLength(1);
    expect(pauses).not.toHaveBeenCalled();
  } finally {
    pauses.mockRestore();
  }
});

it("独立模块实例共享数据缓存，启动预热与 API 不重复载入整套数据", async () => {
  await getDatasetCatalog("lookup");
  const catalogReads = () => vi.mocked(fs.readFile).mock.calls.filter(([name]) => path.basename(String(name)) === "lookup-resources.gz").length;
  const before = catalogReads();
  vi.resetModules();
  const secondModule = await import("./dataset-query");
  expect(secondModule.getDatasetCatalog).not.toBe(getDatasetCatalog);
  await secondModule.getDatasetCatalog("lookup");
  expect(catalogReads()).toBe(before);
});

describe.each(["lookup", "summary"])("%s 数据后端的双语查询边界", (version) => {
  it.each(["钢板", "Steel Plate", "steel sheet", "gangban", "gang ban", "gb", "gangbna", "setel"])("资源查询 %s 保留真实名称和别名", async (query) => {
    const result = await queryDatasetResources(version, { query, offset: 0, limit: 10 });
    expect(result.resources[0]).toMatchObject(resource);
  });
  it.each(["钢板", "steel sheet", "gangban", "gb"])("配方查询 %s 与资源查询使用同一检索字段", async (query) => {
    const result = await queryDatasetRecipes(version, { query, mode: "recipes", maxTier: "all", offset: 0, limit: 10 });
    expect(result.recipes).toHaveLength(1);
    expect(result.recipes[0].machineDisplayName).toBe("卷板机");
    expect(result.recipes[0].outputs[0]).toMatchObject({ localizedNames: resource.localizedNames, searchAliases: resource.searchAliases });
  });
  it("完整配方补齐本地化字段，供语言切换和导出使用", async () => {
    const result = await getDatasetRecipe(version, recipe.id);
    expect(result?.outputs[0]).toMatchObject({ localizedNames: resource.localizedNames, searchAliases: resource.searchAliases });
  });
});
