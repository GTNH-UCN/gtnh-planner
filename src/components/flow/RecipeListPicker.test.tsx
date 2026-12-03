// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { DatasetVersion } from "@/lib/datasets/types";
import { useFactoryStore } from "@/store/factory-store";
import { RecipeListPicker } from "./RecipeListPicker";
import { getRecipeDatasetRecipe } from "@/lib/datasets/browser-loader";

vi.mock("@/lib/datasets/browser-loader", () => ({ getRecipeDatasetRecipe: vi.fn() }));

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

it.each([ ["crops", "作物"], ["mobs", "生物"] ])("%s 的空结果与选择失败在展示时翻译，切语言不重查", async (noun, translated) => {
  const version: DatasetVersion = { id: `picker-result-${noun}`, gtnhVersion: "2.9", channel: "daily", publishedAt: "",
    manifestPath: "manifest.json", recipeDatasetPath: "recipes.json", sourceInfo: { sourceId: "unknown", generatedAt: "" } };
  useFactoryStore.setState({ selectedDatasetVersionId: version.id, datasetManifest: { schemaVersion: 1, versions: [version] } });
  const choice = { id: "choice", name: "Farm: My 自定义名称", recipeMap: "Crop Farm", machineType: "Crop Farm", minimumTier: "NONE",
    durationTicks: 20, eut: 0, inputs: [], outputs: [] };
  const load = vi.fn().mockResolvedValue([choice]);
  vi.mocked(getRecipeDatasetRecipe).mockRejectedValue(undefined);
  const onPick = vi.fn();
  const onClose = vi.fn();
  setLocale("zh-CN");
  render(<div><RecipeListPicker cacheKey={`result-${noun}`} noun={noun} load={load} toggleSelector=".test-toggle"
    onPick={onPick} onClose={onClose} tileResource={() => undefined} hover={() => null} /></div>);
  await screen.findByRole("button", { name: "My 自定义名称" });
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "no-such-choice" } });
  expect(screen.getByText(`没有匹配的${translated}。`)).toBeTruthy();
  act(() => setLocale("en-US"));
  expect(screen.getByText(`No ${noun} match.`)).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "My 自定义名称" }));
  await screen.findByText("Could not load the pick.");
  act(() => setLocale("zh-CN"));
  expect(screen.getByText("无法加载所选配方。")).toBeTruthy();
  expect(load).toHaveBeenCalledTimes(1);
  expect(onPick).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});
