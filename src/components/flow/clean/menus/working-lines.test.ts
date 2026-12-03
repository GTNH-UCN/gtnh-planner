// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import type { FactoryNode, Recipe } from "@/lib/model/types";
import { formulaText } from "@/lib/machines/formula-lines";
import { setLocale } from "@/lib/i18n";
import { workingLines } from "./working-lines";

afterEach(() => setLocale("zh-CN"));

it("translates the singleblock supply unit without changing the working or its values", () => {
  const recipe: Recipe = { id: "bender", name: "Plate", machineType: "Bending Machine",
    minimumTier: "LV", durationTicks: 20, eut: 30, inputs: [], outputs: [] };
  const node: FactoryNode = { id: "n", recipeId: recipe.id, machineCount: 1, parallel: 1,
    enabled: true, position: { x: 0, y: 0 }, overclockTier: "LV" };
  const chinese = workingLines(recipe, node).find((line) => line.label === "supply")!;
  expect(formulaText(chinese.math)).toBe("LV 机器");
  setLocale("en-US");
  const english = workingLines(recipe, node).find((line) => line.label === "supply")!;
  expect(formulaText(english.math)).toBe("LV machine");
  expect(chinese.result).toBe(english.result);
});
