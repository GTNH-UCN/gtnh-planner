// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLocale, tr } from "@/lib/i18n";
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
