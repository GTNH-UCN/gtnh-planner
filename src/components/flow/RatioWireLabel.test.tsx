// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";

// 此组交互断言核对既有英文文案。
beforeEach(() => setLocale("en-US"));
afterEach(() => setLocale("zh-CN"));
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useFactoryStore } from "@/store/factory-store";
import { getProjectRatioBranches } from "@/lib/model/storage-ratios";
import { RatioSetupOutput, RatioWireLabel } from "./RatioWireLabel";
import { RatioSplitPreview } from "./RatioSplitPreview";

const initial = useFactoryStore.getState();

it("updates the number's contrast when the arrow fill changes", () => {
  const props = {
    edgeId: "wire",
    label: { key: "output", text: "50%", ratio: 0.5, point: { x: 0, y: 0 } },
    shares: { output: 0.5 },
  };
  const { container, rerender } = render(<RatioWireLabel {...props} arrowFill="#121212" />);
  expect((container.firstElementChild as HTMLElement).style.color).toBe("rgb(255, 255, 255)");
  rerender(<RatioWireLabel {...props} arrowFill="#eeeeee" />);
  expect((container.firstElementChild as HTMLElement).style.color).toBe("rgb(0, 0, 0)");
});
beforeEach(() => {
  useFactoryStore.setState({
    isReadOnly: false,
    checklistMode: false,
    project: {
      schemaVersion: 1,
      id: "wire-edit",
      name: "Wire",
      recipes: [],
      nodes: [],
      fuelProfiles: [],
      storages: ["source", "a", "b", "other", "product"].map((id) => ({
        id,
        resourceId: "iron",
        kind: "item",
        position: { x: 0, y: 0 },
        bufferMode: "ratio",
      })),
      edges: [
        ["feed", "source", "a"],
        ["wire", "a", "b"],
        ["out", "a", "product"],
        ["in", "other", "b"],
        ["end", "b", "product"],
      ].map(([id, source, target]) => ({
        id,
        source,
        target,
        resourceKind: "item",
        resourceId: "iron",
      })),
    },
  });
});
afterEach(() => {
  cleanup();
  useFactoryStore.setState(initial);
});
const share = (storage: string, side: "input" | "output") =>
  getProjectRatioBranches(useFactoryStore.getState().project, side)
    .get(storage)!
    .find((branch) => branch.edges.some((edge) => edge.id === "wire"))!.share * 100;
function show() {
  render(
    <RatioWireLabel
      edgeId="wire"
      label={{ key: "both", text: "Out 50%\nIn 50%", ratio: 0.5, point: { x: 60, y: 0 } }}
      shares={{ input: 0.5, output: 0.5 }}
    />,
  );
}

it("localizes fixed percentage directions in Chinese", () => {
  setLocale("zh-CN");
  show();
  expect(screen.getByRole("spinbutton", { name: "流入的百分比" })).toBeTruthy();
  expect(screen.getByRole("spinbutton", { name: "流出的百分比" })).toBeTruthy();
});

it("比例预览按机器电压等级显示双语名称，切换语言不改工程或求解结果", () => {
  const state = useFactoryStore.getState();
  const handler = { id: "machine:test:centrifuge", label: "离心机", machineType: "test:centrifuge", minimumTier: "LV" };
  const recipe = {
    id: "machine-recipe", name: "原始配方名", machineType: "test:centrifuge", minimumTier: "LV",
    durationTicks: 20, eut: 0, inputs: [], outputs: [], machineHandlers: [handler],
  };
  useFactoryStore.setState({
    project: { ...state.project, recipes: [recipe], nodes: [{
      id: "machine", recipeId: recipe.id, machineHandlerId: handler.id, overclockTier: "HV",
      machineCount: 1, parallel: 1, enabled: true, position: { x: 0, y: 0 },
    }], edges: [...state.project.edges, {
      id: "machine-wire", source: "a", target: "machine", resourceKind: "item", resourceId: "iron",
    }] },
    dataset: {
      schemaVersion: 1, datasetVersionId: "ratio-names", gtnhVersion: "test", generatedAt: "test",
      sourceInfo: { sourceId: "unknown", generatedAt: "test" },
      resources: [], recipes: [], oreDictionary: {}, recipeMaps: [],
      machineHandlerIcons: [{ familyId: handler.id, resource: {
        kind: "item", id: "test:centrifuge-lv", displayName: "基础离心机",
        localizedNames: { "zh-CN": "基础离心机", "en-US": "Basic Centrifuge" },
      }, tiers: [{ tier: "HV", resource: {
        kind: "item", id: "test:centrifuge-hv", displayName: "高级离心机 II",
        localizedNames: { "zh-CN": "高级离心机 II", "en-US": "Advanced Centrifuge II" },
      } }] }],
    },
  });
  const { project, lastResult } = useFactoryStore.getState();
  render(<RatioSplitPreview edgeId="wire" side="output" locked={false} />);
  expect(screen.getByText("Advanced Centrifuge II")).toBeTruthy();
  expect(screen.queryByText("Basic Centrifuge")).toBeNull();
  act(() => setLocale("zh-CN"));
  expect(screen.getByText("高级离心机 II")).toBeTruthy();
  expect(screen.getByRole("region", { name: "流入" }).textContent).not.toContain("Source");
  act(() => setLocale("en-US"));
  expect(screen.getByText("Advanced Centrifuge II")).toBeTruthy();
  expect(useFactoryStore.getState().project).toBe(project);
  expect(useFactoryStore.getState().lastResult).toBe(lastResult);
  expect(project.recipes[0]?.machineHandlers?.[0]?.label).toBe("离心机");
});

it("previews the full split on hover and keeps every percentage live while scrolling", async () => {
  show();
  const output = screen.getByRole("spinbutton", { name: "Outgoing percentage" });
  fireEvent.mouseMove(output, { clientX: 300, clientY: 300, buttons: 0 });
  const preview = await screen.findByRole("tooltip", { name: "Ratio split" });
  const incoming = within(preview).getByRole("region", { name: "Incoming" });
  const outgoing = within(preview).getByRole("region", { name: "Outgoing" });
  expect(within(incoming).getByText("Source")).toBeTruthy();
  expect(within(incoming).getByText("100%")).toBeTruthy();
  expect(within(outgoing).getAllByText("50%")).toHaveLength(2);
  expect(within(outgoing).getByText("Setup output")).toBeTruthy();
  expect(within(preview).getByRole("img", { name: "Mouse wheel" })).toBeTruthy();
  expect(within(preview).getByText("↑ +1% · ↓ −1%")).toBeTruthy();
  fireEvent.wheel(output, { deltaY: -100 });
  expect(await within(outgoing).findByText("51%")).toBeTruthy();
  expect(within(outgoing).getByText("49%")).toBeTruthy();
  expect(screen.getByRole("tooltip")).toBe(preview);
  fireEvent.mouseLeave(output.closest("[data-tooltip-root]")!);
  expect(screen.queryByRole("tooltip")).toBeNull();
});

it("shows the destination drawer's split when hovering an incoming percentage", async () => {
  show();
  const input = screen.getByRole("spinbutton", { name: "Incoming percentage" });
  fireEvent.mouseMove(input, { clientX: 300, clientY: 300, buttons: 0 });
  const preview = await screen.findByRole("tooltip");
  expect(
    within(within(preview).getByRole("region", { name: "Incoming" })).getAllByText("50%"),
  ).toHaveLength(2);
  expect(
    within(within(preview).getByRole("region", { name: "Outgoing" })).getByText("100%"),
  ).toBeTruthy();
});

it("opens the same overview from Setup output and updates it as export changes", async () => {
  render(<RatioSetupOutput storageId="a" percentage={0} />);
  const output = screen.getByRole("spinbutton", { name: "Setup output percentage" });
  fireEvent.mouseMove(output, { clientX: 300, clientY: 300, buttons: 0 });
  const preview = await screen.findByRole("tooltip");
  fireEvent.wheel(output, { deltaY: -100, shiftKey: true });
  expect(await within(preview).findByText("10%")).toBeTruthy();
  expect(within(preview).getAllByText("45%")).toHaveLength(2);
});

it("scrolls Setup output on the drawer and redistributes its wired outgoing shares", () => {
  render(<RatioSetupOutput storageId="a" percentage={0} />);
  const control = screen.getByRole("spinbutton", { name: "Setup output percentage" });
  expect(control.hasAttribute("title")).toBe(false);
  fireEvent.wheel(control, { deltaY: -100, shiftKey: true });
  expect(
    useFactoryStore.getState().project.storages?.find((s) => s.id === "a")?.ratioExportPercent,
  ).toBe(10);
  expect(share("a", "output")).toBeCloseTo(45);
  expect(share("b", "input")).toBe(50);
  act(() => useFactoryStore.getState().undo());
  expect(share("a", "output")).toBe(50);
});
it("edits both sides independently, consumes wheel events, and reads fresh percentages during a burst", () => {
  show();
  const output = screen.getByRole("spinbutton", { name: "Outgoing percentage" });
  act(() => {
    for (let i = 0; i < 3; i++) {
      const event = new WheelEvent("wheel", { deltaY: -100, bubbles: true, cancelable: true });
      output.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
  });
  expect(share("a", "output")).toBeCloseTo(53);
  expect(share("b", "input")).toBe(50);
  fireEvent.wheel(screen.getByRole("spinbutton", { name: "Incoming percentage" }), {
    deltaY: 100,
    shiftKey: true,
  });
  expect(share("b", "input")).toBeCloseTo(40);
  expect(share("a", "output")).toBeCloseTo(53);
  act(() => useFactoryStore.getState().undo());
  expect(share("b", "input")).toBe(50);
});
it("supports keyboard steps and clamps at zero and one hundred", () => {
  show();
  const output = screen.getByRole("spinbutton", { name: "Outgoing percentage" });
  for (let i = 0; i < 7; i++) fireEvent.keyDown(output, { key: "ArrowUp", shiftKey: true });
  expect(share("a", "output")).toBeCloseTo(100);
  for (let i = 0; i < 12; i++) fireEvent.wheel(output, { deltaY: 100, shiftKey: true });
  expect(share("a", "output")).toBe(0);
});
it.each(["isReadOnly", "checklistMode"] as const)("does not edit in %s", (key) => {
  show();
  act(() => useFactoryStore.setState({ [key]: true }));
  const output = screen.getByRole("spinbutton", { name: "Outgoing percentage" });
  fireEvent.wheel(output, { deltaY: -100 });
  fireEvent.keyDown(output, { key: "ArrowUp" });
  expect(share("a", "output")).toBe(50);
  expect(output.getAttribute("tabindex")).toBe("-1");
});
