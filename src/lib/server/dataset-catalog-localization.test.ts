import { expect, it, vi } from "vitest";
import { gzipSync } from "node:zlib";
import path from "node:path";

const files = vi.hoisted(() => new Map<string, string | Buffer>());
vi.mock("node:fs/promises", () => ({ default: {
  stat: vi.fn(async () => ({ mtimeMs: 1, size: 1 })),
  readFile: vi.fn(async (name: string) => {
    const contents = files.get(path.basename(name));
    if (contents === undefined) throw new Error(`Unexpected dataset read: ${name}`);
    return contents;
  }),
} }));

import { getDatasetCatalog } from "./dataset-query";

it("中文目录下发真实英文名匹配的作物控件，保留双语字段并排除搜索别名", async () => {
  const component = (id: string, chinese: string, english: string) => ({
    kind: "item", id, displayName: chinese,
    localizedNames: { "zh-CN": chinese, "en-US": english }, iconPath: `/${id}.png`,
  });
  const controls = [
    component("gregtech:gt.blockmachines@28003", "进阶作物管理器 II", "Advanced Crop Manager II"),
    component("cropsnh:cropsnh.seedbed@2", "种植床（MV）", "Seed Bed (MV)"),
    component("cropsnh:cropsnh.advancedharvestingunit@3", "进阶收获模块（HV）", "Advanced Harvesting Unit (HV)"),
    component("ic2:itemcropstick", "作物架", "Crop Sticks"),
    component("minecraft:water_bucket", "水桶", "Water Bucket"),
  ];
  const unrelated = { ...component("test:unrelated", "其他物品", "Unrelated"), searchAliases: ["Seed Bed (MV)"] };
  files.set("datasets.manifest.json", JSON.stringify({ schemaVersion: 1, versions: [{
    id: "localized-config-faces", resourceIndexPath: "/localized-config-resources.gz",
    publishedAt: "test", gtnhVersion: "test",
  }] }));
  const resources = [...controls, unrelated];
  files.set("localized-config-resources.gz", gzipSync(JSON.stringify({
    resources, resourceIndex: [], recipeCount: 0, recipeMaps: [], shards: [],
  })));

  const result = await getDatasetCatalog("localized-config-faces");
  expect(result.resourceIndex).toEqual(controls.map(resource => ({ ...resource, recipeCount: 0 })));
  expect(result.resources).toEqual([]);
  expect(result.recipes).toEqual([]);
  expect(resources.map(resource => resource.displayName)).toEqual([
    "进阶作物管理器 II", "种植床（MV）", "进阶收获模块（HV）", "作物架", "水桶", "其他物品",
  ]);
});
