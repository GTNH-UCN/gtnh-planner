// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { RecipeSummary } from "@/lib/datasets/types";
import { LookupRecipeCard } from "./lookup-card";

afterEach(() => {
  cleanup();
  setLocale("zh-CN");
});

it("免费输入与概率提示随语言切换，概率只计入一次且原始数据不变", () => {
  setLocale("zh-CN");
  const recipe: RecipeSummary = {
    id: "chance",
    name: "玩家配方名",
    recipeMap: "Rock Breaker",
    machineType: "Rock Breaker",
    minimumTier: "LV",
    durationTicks: 20,
    eut: 0,
    slots: [],
    inputs: [
      {
        kind: "item",
        id: "gregtech:gt.metaitem.02@32765",
        amount: 1,
        displayName: "Lava placeholder",
      },
      {
        kind: "item",
        id: "test:leaf",
        amount: 0.125,
        consumeChance: 0.125,
        displayName: "玩家叶片",
      },
    ],
    outputs: [{ kind: "item", id: "test:gem", amount: 2, chance: 0.375, displayName: "玩家宝石" }],
  };
  const original = structuredClone(recipe);
  render(
    <LookupRecipeCard
      recipe={recipe}
      rateView="recipe"
      onSelectRecipe={vi.fn()}
      onAdd={vi.fn()}
      onCardMenu={vi.fn()}
      handlers={{ onBrowseResource: vi.fn(), onChipMenu: vi.fn(), onHoverSlot: vi.fn() }}
    />,
  );
  expect(screen.getByText("免费")).toBeTruthy();
  const leaf = screen.getByRole("button", { name: "玩家叶片" });
  fireEvent.mouseMove(leaf, { clientX: 30, clientY: 40, buttons: 0 });
  expect(screen.getByText("每次运行有 12.5% 概率消耗，已计入用量")).toBeTruthy();
  const gem = screen.getByRole("button", { name: "玩家宝石" });
  fireEvent.mouseLeave(leaf);
  fireEvent.mouseMove(gem, { clientX: 30, clientY: 40, buttons: 0 });
  expect(screen.getByText("产出概率 37.5%，已计入产量")).toBeTruthy();
  expect(gem.querySelector(".cc-num")?.textContent).toBe("×0.75");

  act(() => setLocale("en-US"));
  expect(screen.getByText("free")).toBeTruthy();
  expect(screen.getByText("37.5% chance, counted in")).toBeTruthy();
  fireEvent.mouseLeave(gem);
  fireEvent.mouseMove(leaf, { clientX: 30, clientY: 40, buttons: 0 });
  expect(screen.getByText("Used up 12.5% of runs, counted in")).toBeTruthy();
  expect(leaf.querySelector(".cc-num")?.textContent).toBe("×0.125");
  act(() => setLocale("zh-CN"));
  expect(screen.getByText("每次运行有 12.5% 概率消耗，已计入用量")).toBeTruthy();
  expect(recipe).toEqual(original);
});
