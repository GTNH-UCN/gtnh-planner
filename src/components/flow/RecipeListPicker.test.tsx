// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { DatasetVersion } from "@/lib/datasets/types";
import { useFactoryStore } from "@/store/factory-store";
import { RecipeListPicker } from "./RecipeListPicker";

afterEach(() => { cleanup(); setLocale("zh-CN"); });

it.each([ ["crops", "作物"], ["mobs", "生物"] ])("%s 搜索和加载错误跟随语言切换，不重复加载", async (noun, translated) => {
  const version: DatasetVersion = { id: `picker-${noun}`, gtnhVersion: "2.9", channel: "daily", publishedAt: "",
    manifestPath: "manifest.json", recipeDatasetPath: "recipes.json", sourceInfo: { sourceId: "unknown", generatedAt: "" } };
  useFactoryStore.setState({ selectedDatasetVersionId: version.id, datasetManifest: { schemaVersion: 1, versions: [version] } });
  const load = vi.fn().mockRejectedValue(undefined);
  setLocale("zh-CN");
  render(<div><RecipeListPicker cacheKey={`test-${noun}`} noun={noun} load={load} toggleSelector=".test-toggle"
    onPick={() => {}} onClose={() => {}} tileResource={() => undefined} hover={() => null} /></div>);
  expect(await screen.findByText(`无法加载${translated}。`)).toBeTruthy();
  expect(screen.getByRole("textbox").getAttribute("placeholder")).toBe(`搜索${translated}或掉落物…`);
  act(() => setLocale("en-US"));
  expect(screen.getByText(`Could not load ${noun}.`)).toBeTruthy();
  expect(screen.getByRole("textbox").getAttribute("placeholder")).toBe(`Search ${noun} or drops...`);
  expect(load).toHaveBeenCalledTimes(1);
});
