// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { FactoryNode, MachineHandler, Recipe } from "@/lib/model/types";
import type { RecipeSummary } from "@/lib/datasets/types";
import { useFactoryStore } from "@/store/factory-store";
import { MachineMenu } from "./MachinePicker";
import { cardNameIn } from "./clean/clean-model";

const initial = useFactoryStore.getState();
afterEach(() => { cleanup(); useFactoryStore.setState(initial); setLocale("zh-CN"); });

const handler: MachineHandler = {
  id: "machine:test:centrifuge", machineType: "test:centrifuge", label: "离心机", minimumTier: "LV",
};
const recipe: Recipe = {
  id: "recipe", name: "原始配方名", machineType: "test:centrifuge", minimumTier: "LV",
  durationTicks: 20, eut: 0, inputs: [], outputs: [], machineHandlers: [handler],
};
const node: FactoryNode = {
  id: "machine", recipeId: recipe.id, machineHandlerId: handler.id, overclockTier: "HV",
  machineCount: 1, parallel: 1, enabled: true, position: { x: 0, y: 0 },
};
const twinHandler: MachineHandler = {
  id: "machine:test:vacuum", machineType: "test:vacuum", label: "真空冷冻机", minimumTier: "LV",
};
const twin: RecipeSummary = {
  ...recipe, id: "twin", recipeMap: "Vacuum Freezer", machineHandlers: [twinHandler], slots: [],
};

function loadNames(twinOwnIcon = true) {
  useFactoryStore.setState({
    project: { ...initial.project, recipes: [recipe], nodes: [node] },
    dataset: {
      schemaVersion: 1, datasetVersionId: "machine-names", gtnhVersion: "test", generatedAt: "test",
      sourceInfo: { sourceId: "unknown", generatedAt: "test" },
      resources: [], recipes: [], oreDictionary: {}, recipeMaps: [],
      machineHandlerIcons: [{ familyId: handler.id, resource: {
        kind: "item", id: "test:centrifuge-lv", displayName: "基础离心机",
        localizedNames: { "zh-CN": "基础离心机", "en-US": "Basic Centrifuge" },
      }, tiers: [{ tier: "HV", resource: {
        kind: "item", id: "test:centrifuge-hv", displayName: "高级离心机 II",
        localizedNames: { "zh-CN": "高级离心机 II", "en-US": "Advanced Centrifuge II" },
      } }] }, ...(twinOwnIcon ? [{ familyId: twinHandler.id, resource: {
        kind: "item" as const, id: "test:vacuum", displayName: "真空冷冻机",
        localizedNames: { "zh-CN": "真空冷冻机", "en-US": "Vacuum Freezer" },
      } }] : [])],
    },
  });
}

it.each([true, false])("机器菜单和同料配方只按自身物品名称切换语言（同料机器有图标：%s）", (ownIcon) => {
  setLocale("en-US");
  loadNames(ownIcon);
  const { project, lastResult } = useFactoryStore.getState();
  const onUse = vi.fn();
  render(<div data-machine-editor-anchor>
    <MachineMenu recipe={recipe} node={node} handlers={[handler]} selectedId={handler.id}
      iconsById={new Map()} onHover={() => {}} onUse={onUse} onClose={() => {}}
      twins={[{ recipe: twin, handler: twinHandler }]}
      mapIcons={new Map([[twin.recipeMap, {
        kind: "item", id: "test:map", displayName: "配方图物品",
        localizedNames: { "zh-CN": "配方图物品", "en-US": "Recipe Map Item" },
      }]])} />
  </div>);
  const options = screen.getAllByRole("option");
  expect(options[0]?.textContent).toContain("Advanced Centrifuge II");
  expect(options[0]?.textContent).not.toContain("Basic Centrifuge");
  expect(options[1]?.textContent).toContain(ownIcon ? "Vacuum Freezer" : "真空冷冻机");
  expect(options[1]?.textContent).not.toContain("Recipe Map Item");
  act(() => setLocale("zh-CN"));
  expect(options[0]?.textContent).toContain("高级离心机 II");
  expect(options[1]?.textContent).toContain("真空冷冻机");
  expect(options[1]?.textContent).not.toContain("配方图物品");
  act(() => setLocale("en-US"));
  expect(options[0]?.textContent).toContain("Advanced Centrifuge II");
  fireEvent.click(options[0]!);
  expect(onUse).toHaveBeenCalledWith(handler.id);
  expect(useFactoryStore.getState().project).toBe(project);
  expect(useFactoryStore.getState().lastResult).toBe(lastResult);
  expect(project.recipes[0]?.name).toBe("原始配方名");
  expect(project.recipes[0]?.machineHandlers?.[0]?.label).toBe("离心机");
});

it("上游原因中的卡片名使用目录的电压等级名称，不改写保存的标签", () => {
  setLocale("en-US");
  loadNames();
  const { project, lastResult } = useFactoryStore.getState();
  expect(cardNameIn(project, node.id)).toBe("Advanced Centrifuge II");
  setLocale("zh-CN");
  expect(cardNameIn(project, node.id)).toBe("高级离心机 II");
  setLocale("en-US");
  expect(cardNameIn(project, node.id)).toBe("Advanced Centrifuge II");
  expect(useFactoryStore.getState().project).toBe(project);
  expect(useFactoryStore.getState().lastResult).toBe(lastResult);
  expect(project.recipes[0]?.machineHandlers?.[0]?.label).toBe("离心机");
});
