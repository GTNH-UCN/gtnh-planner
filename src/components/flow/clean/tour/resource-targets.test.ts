// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createEmptyProject } from "@/examples";
import { useFactoryStore } from "@/store/factory-store";
import { canonicalTourText, preloadTourResources, registerTourResources, tourResourceIds } from "./resource-targets";
import { itemTile } from "./script-targets";
import { queryRecipeDatasetResources, type RecipeDatasetResourceQueryResult } from "@/lib/datasets/browser-loader";
import type { DatasetResourceIndexEntry } from "@/lib/datasets/types";

vi.mock("@/lib/datasets/browser-loader", () => ({ queryRecipeDatasetResources: vi.fn() }));

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });

const examples: DatasetResourceIndexEntry[] = [
  { id: "plate", displayName: "铁板", oreDictionary: ["plateIron"] },
  { id: "minecraft:iron_ingot", displayName: "铁锭" },
  { id: "gregtech:gt.metaitem.01@2022", displayName: "硫粉", oreDictionary: ["dustSulfur"], localizedNames: { "zh-CN": "硫粉" } },
  { id: "gregtech:gt.metaitem.01@30001", displayName: "氢单元", oreDictionary: ["cellHydrogen"], localizedNames: { "zh-CN": "氢单元" } },
  { id: "water", displayName: "水" }, { id: "oxygen", displayName: "氧" },
  { id: "sulfuricacid", displayName: "硫酸" }, { id: "minecraft:sugar", displayName: "糖" }, { id: "minecraft:coal@1", displayName: "木炭" },
].map((resource) => ({ ...resource, kind: ["water", "oxygen", "sulfuricacid"].includes(resource.id) ? "fluid" : "item", recipeCount: 1 }));

function selectVersion(id: string) {
  const version = { id, gtnhVersion: "2.9", channel: "daily" as const, publishedAt: "", manifestPath: "", recipeDatasetPath: "",
    sourceInfo: { sourceId: "unknown" as const, generatedAt: "" } };
  useFactoryStore.setState({ project: createEmptyProject(), dataset: undefined, selectedDatasetVersionId: id,
    datasetManifest: { schemaVersion: 1, versions: [version] } });
}

it("九次有界预加载从真实矿辞和注册ID识别尚未入工程的硫粉和氢单元", async () => {
  selectVersion("preload");
  const before = structuredClone(examples);
  vi.mocked(queryRecipeDatasetResources).mockResolvedValue({ resources: examples, total: examples.length, offset: 0, limit: 120, hasMore: false });
  await preloadTourResources(new AbortController().signal);
  expect(queryRecipeDatasetResources).toHaveBeenCalledTimes(9);
  expect(canonicalTourText("×1硫粉3,000氧1,000水")).toBe("×1Sulfur Dust3,000Oxygen1,000Water");
  expect(canonicalTourText("1,000水×2氢单元1,000氧")).toBe("1,000Water×2Hydrogen Cell1,000Oxygen");
  expect(tourResourceIds("Sulfur Dust").has("gregtech:gt.metaitem.01@2022")).toBe(true);
  expect(useFactoryStore.getState().project.recipes).toHaveLength(0);
  expect(examples).toEqual(before);
});

it.each(["cancel", "version"])("%s 后返回的预加载响应不能登记身份", async (reason) => {
  selectVersion(`late-${reason}`);
  let resolve!: (value: RecipeDatasetResourceQueryResult) => void;
  const pending = new Promise<RecipeDatasetResourceQueryResult>((done) => { resolve = done; });
  vi.mocked(queryRecipeDatasetResources).mockReturnValue(pending);
  const controller = new AbortController();
  const work = preloadTourResources(controller.signal);
  if (reason === "cancel") controller.abort();
  else useFactoryStore.setState({ selectedDatasetVersionId: "other-version" });
  resolve({ resources: examples, total: examples.length, offset: 0, limit: 120, hasMore: false });
  await expect(work).rejects.toThrow(reason === "cancel" ? /abort/i : /dataset changed/);
  expect([...tourResourceIds("Hydrogen Cell")]).toEqual([]);
});

it("已确认身份的中英文导出名称均能对应导览的英文资源行", () => {
  useFactoryStore.setState({ project: createEmptyProject(), dataset: undefined, selectedDatasetVersionId: "tour-aliases" });
  registerTourResources([
    { id: "water", displayName: "Water", localizedNames: { "zh-CN": "水", "en-US": "Water" } },
    { id: "oxygen", displayName: "氧气", localizedNames: { "zh-CN": "氧气", "en-US": "Oxygen" } },
  ], "tour-aliases");
  expect(canonicalTourText("1,000水 → 500氧气")).toBe("1,000Water → 500Oxygen");
  expect(canonicalTourText("1,000Water → 500Oxygen")).toBe("1,000Water → 500Oxygen");
});

it("空 catalog 从查询结果识别中文铁板，翻页保留身份，切版本清空并拒绝旧响应", () => {
  const project = createEmptyProject();
  useFactoryStore.setState({ project, selectedDatasetVersionId: "tour-a", dataset: {
    schemaVersion: 1, datasetVersionId: "tour-a", gtnhVersion: "2.9", sourceInfo: { sourceId: "unknown", generatedAt: "" },
    resources: [], resourceIndex: [], recipes: [], oreDictionary: {}, recipeMaps: [], generatedAt: "",
  } });
  expect([...tourResourceIds("Iron Plate")]).toEqual([]);
  const plate = { id: "gregtech:plate@iron", displayName: "铁板", oreDictionary: ["plateIron"] };
  registerTourResources([plate], "tour-a");
  const tile = document.createElement("div");
  tile.setAttribute("role", "option");
  tile.setAttribute("data-resource-id", plate.id);
  tile.textContent = "铁板";
  document.body.append(tile);
  vi.spyOn(tile, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 16, 16));
  expect(itemTile("Iron Plate")()).toBe(tile);
  expect(canonicalTourText("铁板 ×2")).toBe("Iron Plate ×2");
  registerTourResources([], "tour-a");
  registerTourResources([{ id: "unrelated", displayName: "石头" }], "tour-a");
  expect(itemTile("Iron Plate")()).toBe(tile);
  useFactoryStore.setState({ selectedDatasetVersionId: "tour-b" });
  expect([...tourResourceIds("Iron Plate")]).toEqual([]);
  registerTourResources([plate], "tour-a");
  expect(itemTile("Iron Plate")()).toBeNull();
  expect(useFactoryStore.getState().project).toBe(project);
});
