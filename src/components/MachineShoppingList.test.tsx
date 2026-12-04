// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MachineShoppingList } from "./MachineShoppingList";
import { useFactoryStore } from "@/store/factory-store";
import { PROJECT_SCHEMA_VERSION, type FactoryProject } from "@/lib/model/types";
import { closeBoundaries } from "@/lib/solver/close-boundaries";
import { getLocale, setLocale } from "@/lib/i18n";

const initialState = useFactoryStore.getState();
const initialLocale = getLocale();
afterEach(() => {
  cleanup();
  useFactoryStore.setState(initialState);
  setLocale(initialLocale);
});
function seed(solveMode = false, poolMode = false) {
  const p: FactoryProject = {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: "list-ui",
    name: "List UI",
    fuelProfiles: [],
    solveMode,
    poolMode,
    edges: [],
    recipes: [
      {
        id: "plate",
        name: "Copper Plate",
        machineType: "Bender",
        minimumTier: "LV",
        durationTicks: 20,
        eut: 8,
        inputs: [{ kind: "item", id: "copper", amount: 1 }],
        outputs: [{ kind: "item", id: "plate", displayName: "Copper Plate", amount: 1 }],
      },
    ],
    nodes: [0, 1].map((index) => ({
      id: `n${index}`,
      recipeId: "plate",
      machineCount: index + 2,
      parallel: 1,
      overclockTier: "LV",
      enabled: true,
      position: { x: index * 400, y: 0 },
      solvePin: index ? 6.25 : 0.125,
    })),
  };
  useFactoryStore.getState().setProject(closeBoundaries(p));
}

describe("MachineShoppingList", () => {
  it("renders one row per card and focuses/checks only that card", () => {
    seed();
    const { container } = render(<MachineShoppingList />);
    expect(container.querySelectorAll("[data-machine-node-id]")).toHaveLength(2);
    expect(screen.queryByText("Copper Plate")).toBeNull();
    const first = screen.getByRole("button", { name: "2× Bender" });
    const second = screen.getByRole("button", { name: "3× Bender" });
    fireEvent.click(first);
    expect(useFactoryStore.getState().boardFocusRequest?.nodeIds).toEqual(["n0"]);
    fireEvent.click(second);
    expect(useFactoryStore.getState().boardFocusRequest?.nodeIds).toEqual(["n1"]);
    act(() => useFactoryStore.getState().setChecklistMode(true));
    fireEvent.click(first);
    expect(useFactoryStore.getState().project.checklist?.cards).toEqual(["n0"]);
  });

  it.each([false, true])("shows fractional solved row counts and their total (pool=%s)", (pool) => {
    seed(true, pool);
    const { container } = render(<MachineShoppingList />);
    const first = screen.getByRole("button", { name: "0.125× Bender" });
    expect(within(first).getByText("0.125×")).toBeDefined();
    expect(screen.getByRole("button", { name: "6.25× Bender" })).toBeDefined();
    expect(container.querySelector(".inspector-count")?.textContent).toBe("6.375");
  });

  it("同组机器按各自电压显示双语名称，切换语言保留分组与循环焦点", () => {
    seed();
    const source = useFactoryStore.getState().project;
    const handlerId = "machine:test:centrifuge";
    const lv = {
      kind: "item" as const, id: "test:centrifuge-lv", displayName: "基础离心机",
      localizedNames: { "zh-CN": "基础离心机", "en-US": "Basic Centrifuge" },
    };
    const hv = {
      kind: "item" as const, id: "test:centrifuge-hv", displayName: "高级离心机 II",
      localizedNames: { "zh-CN": "高级离心机 II", "en-US": "§6Advanced Centrifuge II" },
    };
    useFactoryStore.setState({
      project: {
        ...source,
        recipes: source.recipes.map(recipe => ({
          ...recipe, machineType: "Centrifuge",
          machineHandlers: [{ id: handlerId, label: "离心机", machineType: "Centrifuge", minimumTier: "LV", kind: "single" }],
        })),
        nodes: source.nodes.map((node, index) => ({ ...node, machineHandlerId: handlerId, overclockTier: index ? "HV" : "LV" })),
      },
      dataset: {
        schemaVersion: 1, datasetVersionId: "test", gtnhVersion: "test", generatedAt: "test",
        sourceInfo: { sourceId: "unknown", generatedAt: "test" },
        resources: [], recipes: [], oreDictionary: {}, recipeMaps: [],
        machineHandlerIcons: [{ familyId: handlerId, resource: lv, tiers: [{ tier: "LV", resource: lv }, { tier: "HV", resource: hv }] }],
      },
    });
    setLocale("en-US");
    const { project, lastResult } = useFactoryStore.getState();
    const { container } = render(<MachineShoppingList />);
    const group = container.querySelector<HTMLButtonElement>(".inspector-machine-title")!;
    expect(container.querySelectorAll(".inspector-machine-title")).toHaveLength(1);
    expect(group.textContent).toContain("Basic Centrifuge");
    const low = screen.getByRole("button", { name: "2× Basic Centrifuge" });
    const high = screen.getByRole("button", { name: "3× Advanced Centrifuge II" });
    expect([low.dataset.machineNodeId, high.dataset.machineNodeId]).toEqual(["n0", "n1"]);
    fireEvent.click(group);
    expect(useFactoryStore.getState().boardFocusRequest?.nodeIds).toEqual(["n0"]);
    act(() => setLocale("zh-CN"));
    expect(container.querySelector(".inspector-machine-title")).toBe(group);
    expect(group.textContent).toContain("基础离心机");
    expect(screen.getByRole("button", { name: "2× 基础离心机" })).toBe(low);
    expect(screen.getByRole("button", { name: "3× 高级离心机 II" })).toBe(high);
    fireEvent.click(group);
    expect(useFactoryStore.getState().boardFocusRequest?.nodeIds).toEqual(["n1"]);
    act(() => setLocale("en-US"));
    expect(high.getAttribute("aria-label")).toBe("3× Advanced Centrifuge II");
    fireEvent.click(group);
    expect(useFactoryStore.getState().boardFocusRequest?.nodeIds).toEqual(["n0"]);
    expect(useFactoryStore.getState().project).toBe(project);
    expect(useFactoryStore.getState().lastResult).toBe(lastResult);
    expect(project.recipes[0]?.machineHandlers?.[0]?.label).toBe("离心机");
  });

  it("没有机器目录条目时保留合成名称的语言回退", () => {
    seed();
    const source = useFactoryStore.getState().project;
    useFactoryStore.setState({
      dataset: undefined,
      project: { ...source, recipes: source.recipes.map(recipe => ({ ...recipe, machineType: "Furnace" })) },
    });
    setLocale("en-US");
    const { container } = render(<MachineShoppingList />);
    expect(container.querySelector(".inspector-machine-title")?.textContent).toContain("Furnace");
    expect(screen.getByRole("button", { name: "2× Furnace" })).toBeDefined();
    act(() => setLocale("zh-CN"));
    expect(container.querySelector(".inspector-machine-title")?.textContent).toContain("熔炉");
    expect(screen.getByRole("button", { name: "2× 熔炉" })).toBeDefined();
  });
});
