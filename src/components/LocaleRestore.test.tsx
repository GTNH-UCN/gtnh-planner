// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { resourceName, setLocale, setResourceNames } from "@/lib/i18n";
import { useFactoryStore } from "@/store/factory-store";
import { createEmptyProject } from "@/examples";
import type { Recipe } from "@/lib/model/types";
import { LocaleRestore } from "./LocaleRestore";

afterEach(() => { cleanup(); setResourceNames([]); setLocale("zh-CN"); });

it("空 catalog 从工程配方和候选材料登记真实双语名，切换不编辑工程", () => {
  localStorage.clear();
  const iron = { kind: "item" as const, id: "iron", amount: 1, displayName: "铁锭", localizedNames: { "en-US": "Iron Ingot" } };
  const copper = { kind: "item" as const, id: "copper", displayName: "铜锭", localizedNames: { "en-US": "Copper Ingot" } };
  const recipe: Recipe = { id: "r", name: "Test", minimumTier: "LV", machineType: "Test", durationTicks: 20, eut: 0,
    inputs: [{ ...iron, alternatives: [copper] }], outputs: [{ ...iron, localizedNames: { "zh-CN": "铁锭" } }], };
  const project = { ...createEmptyProject(), recipes: [recipe] };
  useFactoryStore.setState({ project, dataset: undefined });
  render(<LocaleRestore />);
  act(() => setLocale("en-US"));
  expect(resourceName({ id: "iron", kind: "item" })).toBe("Iron Ingot");
  expect(resourceName({ id: "copper", kind: "item" })).toBe("Copper Ingot");
  expect(useFactoryStore.getState().project).toBe(project);
});
