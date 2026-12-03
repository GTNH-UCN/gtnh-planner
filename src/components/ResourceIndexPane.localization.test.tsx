// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLocale, setResourceNames, tr } from "@/lib/i18n";
import type { Recipe } from "@/lib/model/types";
import { useFactoryStore } from "@/store/factory-store";
import { ResourceIndexPane } from "./ResourceIndexPane";

vi.mock("@/lib/datasets/browser-loader", () => ({ queryRecipeDatasetResources: vi.fn(async () => ({ resources: [], total: 0, offset: 0, limit: 120, hasMore: false })) }));
const originalState = useFactoryStore.getState();
beforeEach(() => {
  setLocale("zh-CN");
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  useFactoryStore.setState({ datasetManifest: undefined, dataset: { schemaVersion: 1, datasetVersionId: "test", gtnhVersion: "test", sourceInfo: { sourceId: "unknown", generatedAt: "test" },
      resources: [], recipes: [], oreDictionary: {}, recipeMaps: [], generatedAt: "test" }, isDatasetLoading: false,
    project: { ...originalState.project, recipes: [], nodes: [], storages: [], edges: [] } });
});
afterEach(() => { cleanup(); useFactoryStore.setState(originalState); setLocale("zh-CN"); });

it.each(["stored", "alternative", "missing"] as const)("刷新具体输入后画布筛选展示自身名称，语言元数据来源：%s", async (metadata) => {
  setResourceNames([]);
  const names = { "zh-CN": "云杉原木", "en-US": "Spruce Log" };
  const spruce = { kind: "item" as const, id: "minecraft:log@1", displayName: "Spruce Log" };
  const recipe: Recipe = { id: "coke", name: "Coke", machineType: "Coke Oven", minimumTier: "MV",
    durationTicks: 256, eut: 96, inputs: [{ ...spruce, amount: 16,
      localizedNames: metadata === "stored" ? names : undefined }],
    outputs: [{ kind: "item", id: "minecraft:coal@1", amount: 20 }] };
  useFactoryStore.setState({ project: { ...originalState.project, name: "我的原始工厂", recipes: [recipe],
    nodes: [{ id: "n", recipeId: recipe.id, machineCount: 1, parallel: 1, overclockTier: "MV",
      enabled: true, position: { x: 0, y: 0 } }], edges: [], storages: [] } });
  useFactoryStore.getState().refreshProjectRecipes([{ ...recipe, inputs: [{ kind: "item", id: "oredict:logWood",
    amount: 16, displayName: "Oak Log", localizedNames: { "zh-CN": "橡木原木", "en-US": "Oak Log" },
    searchAliases: ["oak-only"], alternatives: [{ ...spruce, localizedNames: metadata === "alternative" ? names : undefined }] }] }]);
  const before = useFactoryStore.getState();
  const expectedChinese = metadata === "missing" ? "Spruce Log" : "云杉原木";
  render(<ResourceIndexPane search="Spruce" onSearchChange={() => {}} onBrowse={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: tr("Show and sort") }));
  fireEvent.click(screen.getByText(tr("On this board")));
  await waitFor(() => expect(screen.getByRole("option", { name: expectedChinese })).toBeTruthy());
  expect(screen.queryByRole("option", { name: "橡木原木" })).toBeNull();
  act(() => setLocale("en-US"));
  expect(screen.getByRole("option", { name: "Spruce Log" })).toBeTruthy();
  act(() => setLocale("zh-CN"));
  expect(screen.getByRole("option", { name: expectedChinese })).toBeTruthy();
  expect(useFactoryStore.getState().project).toBe(before.project);
  expect(useFactoryStore.getState().lastResult).toBe(before.lastResult);
  expect(before.project.name).toBe("我的原始工厂");
  expect(before.project.nodes[0]?.recipeInputOverrides?.["0"]?.searchAliases).toBeUndefined();
});

it.each([
  ["On this board", "画布上还没有放置内容。", "Nothing placed on the board yet."],
  ["Grown by crops", "没有作物产出此资源。", "No crop grows that."],
  ["Made by bees", "没有蜜蜂产出此资源。", "No bee makes that."],
])("%s 空结果说明随语言切换且保留筛选", async (filter, zh, en) => {
  render(<ResourceIndexPane search="" onSearchChange={() => {}} onBrowse={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: tr("Show and sort") }));
  fireEvent.click(screen.getByText(tr(filter)));
  await waitFor(() => expect(screen.getByText(zh)).toBeTruthy());
  act(() => setLocale("en-US"));
  expect(screen.getByText(en)).toBeTruthy();
  act(() => setLocale("zh-CN"));
  expect(screen.getByText(zh)).toBeTruthy();
});
