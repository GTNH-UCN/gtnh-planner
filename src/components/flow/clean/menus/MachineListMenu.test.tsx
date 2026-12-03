// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { RecipeDataset } from "@/lib/datasets/types";
import type { MachineHandler } from "@/lib/model/types";
import { useFactoryStore } from "@/store/factory-store";
import { MachineListMenu } from "./MachineListMenu";

afterEach(() => { cleanup(); setLocale("zh-CN"); });

it("按当前语言显示机器和分类，同时保留 canonical 选择标识", () => {
  const handler: MachineHandler = { id: "machine:test", label: "卷板机", machineType: "Bending Machine", minimumTier: "LV", kind: "multiblock" };
  const dataset: RecipeDataset = {
    schemaVersion: 1, datasetVersionId: "test", gtnhVersion: "2.9", generatedAt: "",
    sourceInfo: { sourceId: "unknown", generatedAt: "" }, resources: [], recipes: [], oreDictionary: {}, recipeMaps: [],
    machineHandlerIcons: [{ familyId: handler.id, resource: { id: "test:machine", kind: "item", displayName: "卷板机", localizedNames: { "en-US": "Bending Machine", "zh-CN": "卷板机" } } }],
  };
  useFactoryStore.setState({ dataset });
  setLocale("zh-CN");
  const onUse = vi.fn();
  render(<MachineListMenu anchor={{ left: 10, top: 10, bottom: 20 }} handlers={[handler]} selectedId={handler.id} recipeMap="test" onUse={onUse} onClose={() => {}} />);
  expect(screen.getByText("多方块机器")).toBeTruthy();
  expect(screen.getByText("卷板机")).toBeTruthy();
  act(() => setLocale("en-US"));
  expect(screen.getByText("Bending Machine")).toBeTruthy();
  expect(screen.getByText("Multiblock")).toBeTruthy();
  fireEvent.click(screen.getByRole("menuitem"));
  expect(onUse).toHaveBeenCalledWith(handler.id);
});
