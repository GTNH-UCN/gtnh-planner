// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createEmptyProject } from "@/examples";
import { useFactoryStore } from "@/store/factory-store";
import { canonicalTourText, registerTourResources, tourResourceIds } from "./resource-targets";
import { itemTile } from "./script-targets";

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });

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
