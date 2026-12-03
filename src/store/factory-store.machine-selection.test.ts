import { describe, expect, it } from "vitest";
import { applyMachineHandlerToRecipe } from "@/lib/model/recipe-rules";
import { PROJECT_SCHEMA_VERSION, type FactoryProject, type MachineHandler, type Recipe } from "@/lib/model/types";
import { useFactoryStore } from "./factory-store";

const first: MachineHandler = {
  id: "machine:test:first", label: "第一台机器", machineType: "Test First Machine",
  kind: "multiblock", minimumTier: "LV", durationTicks: 100, eut: 8,
};
const chosen: MachineHandler = {
  id: "machine:test:chosen", legacyIds: ["old-chosen-machine"],
  label: "原先选择的机器", machineType: "Test Chosen Machine",
  kind: "multiblock", minimumTier: "LV", durationTicks: 25, eut: 16,
};

function recipe(id: string, handlers = [first, chosen]): Recipe {
  return {
    id, name: id, machineType: "Test Machine Map", minimumTier: "LV",
    durationTicks: 100, eut: 8, machineHandlers: handlers,
    inputs: [{ kind: "item", id: `test:${id}-input`, amount: 1 }],
    outputs: [{ kind: "item", id: `test:${id}-output`, amount: 1 }],
    source: { recipeMap: "Test Machine Map" },
  };
}

function load(selection: string, secondHandlers?: MachineHandler[]): void {
  const project: FactoryProject = {
    schemaVersion: PROJECT_SCHEMA_VERSION, id: "legacy-machine-selection", name: "旧机器选择",
    planMode: true, solveMode: true, fuelProfiles: [],
    recipes: [recipe("primary"), recipe("secondary", secondHandlers)],
    nodes: ["primary", "secondary"].map((recipeId, index) => ({
      id: `${recipeId}-node`, recipeId, machineHandlerId: selection,
      machineCount: 1, parallel: 1, overclockTier: "LV", enabled: true,
      position: { x: index * 500, y: 0 },
    })),
    edges: [],
  };
  useFactoryStore.getState().setProject(project);
}

function expectChosenMath(): void {
  const { project } = useFactoryStore.getState();
  const node = project.nodes.find((entry) => entry.id === "primary-node")!;
  expect(node.machineHandlerId).toBe(chosen.id);
  const effective = applyMachineHandlerToRecipe(project.recipes.find((entry) => entry.id === node.recipeId)!, node);
  expect(effective).toMatchObject({ machineType: chosen.machineType, durationTicks: 25, eut: 16 });
}

describe("已有节点操作兼容旧机器选择", () => {
  it.each(["old-chosen-machine", chosen.id])("浏览机器配方保留 %s 指定的机器", (selection) => {
    load(selection);
    const { project, lastResult } = useFactoryStore.getState();
    useFactoryStore.getState().browseMachineRecipes("primary-node");
    const state = useFactoryStore.getState();
    expect(state.recipeBrowserMachinePin).toMatchObject({ handlerId: chosen.id, label: chosen.label });
    expect(state.project).toBe(project);
    expect(state.lastResult).toBe(lastResult);
  });

  it.each(["old-chosen-machine", chosen.id])("添加共享配方保留 %s 指定的机器和计算", (selection) => {
    load(selection);
    expect(useFactoryStore.getState().addRecipeToNode("primary-node", recipe("new"))).toBe(true);
    expectChosenMath();
    expect(useFactoryStore.getState().project.nodes[0]?.extraRecipes).toEqual([{ recipeId: "new" }]);
  });

  it.each(["old-chosen-machine", chosen.id])("合并机器保留 %s 指定的机器和计算", (selection) => {
    load(selection);
    expect(useFactoryStore.getState().combineNodesIntoMachine(["primary-node", "secondary-node"])).toBe("primary-node");
    expectChosenMath();
    expect(useFactoryStore.getState().project.nodes).toHaveLength(1);
    expect(useFactoryStore.getState().project.nodes[0]?.extraRecipes).toEqual([{ recipeId: "secondary" }]);
  });

  it("旧选择不能运行新配方时只回退到兼容的机器", () => {
    load("old-chosen-machine");
    expect(useFactoryStore.getState().addRecipeToNode("primary-node", recipe("restricted", [first]))).toBe(true);
    expect(useFactoryStore.getState().project.nodes[0]?.machineHandlerId).toBe(first.id);
  });

  it("合并时旧选择不兼容其他配方则只回退到共享机器", () => {
    load("old-chosen-machine", [first]);
    expect(useFactoryStore.getState().combineNodesIntoMachine(["primary-node", "secondary-node"])).toBe("primary-node");
    expect(useFactoryStore.getState().project.nodes[0]?.machineHandlerId).toBe(first.id);
  });
});
