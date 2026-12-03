// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { useFactoryStore } from "@/store/factory-store";
import { Cursor } from "./cursor";
import { Director } from "./director";
import { STEPS } from "./script";
import * as bridge from "./TourBridge";
import { resetTour } from "./tour-store";
import { registerTourResources } from "./resource-targets";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  resetTour();
});

it("鼠标缩放演示避开居中的数量控件，滚轮只落到空白画布", async () => {
  const state = useFactoryStore.getState();
  vi.spyOn(useFactoryStore, "getState").mockReturnValue({
    ...state,
    project: {
      ...state.project,
      nodes: [{ id: "tour-card", recipeId: "plate", machineCount: 1, parallel: 1, overclockTier: "LV", enabled: true, position: { x: 0, y: 0 } }],
    },
  });
  vi.stubGlobal("CSS", { ...globalThis.CSS, escape: (value: string) => value });
  const paneRect = new DOMRect(0, 0, 1000, 700);
  vi.spyOn(bridge, "getBoardBridge").mockReturnValue({
    paneRect: () => paneRect,
    viewport: () => ({ x: 0, y: 0, zoom: 1 }),
    setCenter: vi.fn(),
    toScreen: (x, y) => ({ x, y }),
  });
  document.body.innerHTML = '<div class="react-flow"><div class="react-flow__node" data-id="tour-card"><div class="cc-count"></div></div><button class="mb-key" data-mb="fit"></button></div><div data-tour="cursor-layer"></div>';
  const pane = document.querySelector<HTMLElement>(".react-flow")!;
  const card = document.querySelector<HTMLElement>(".react-flow__node")!;
  const count = document.querySelector<HTMLElement>(".cc-count")!;
  const fit = document.querySelector<HTMLElement>(".mb-key")!;
  for (const [el, rect] of [
    [pane, paneRect],
    [card, new DOMRect(300, 200, 400, 300)],
    [count, new DOMRect(450, 300, 100, 100)],
    [fit, new DOMRect(10, 10, 30, 30)],
  ] as const) vi.spyOn(el, "getBoundingClientRect").mockReturnValue(rect);
  Object.defineProperty(document, "elementsFromPoint", {
    configurable: true,
    value: (x: number, y: number) => [count, card, fit, pane].filter((el) => {
      const r = el.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    }),
  });
  const countWheel = vi.fn();
  const boardWheel = vi.fn();
  count.addEventListener("wheel", (event) => { countWheel(); event.stopPropagation(); });
  pane.addEventListener("wheel", boardWheel);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const cursor = new Cursor(document.querySelector("[data-tour]")!);
  cursor.fast = true;
  const step = STEPS.find((value) => value.id === "mouse")!;
  const director = new Director([step], cursor, { onNote: () => undefined, onLeave: () => undefined });
  try {
    await director.play(0, true);
    expect(warn).not.toHaveBeenCalled();
    expect(countWheel).not.toHaveBeenCalled();
    expect(boardWheel).toHaveBeenCalledTimes(4);
  } finally {
    cursor.destroy();
  }
});

it("产氧配方有49页时先在原端口搜索中筛选水，再添加中文水电解配方", async () => {
  const before = useFactoryStore.getState();
  const reactor = { id: "tour-reactor", recipeId: "acid", machineCount: 1, parallel: 1, overclockTier: "LV" as const, enabled: true, position: { x: 0, y: 0 } };
  const state = {
    ...before,
    selectedDatasetVersionId: "tour-water-pages",
    project: { ...before.project, nodes: [reactor], recipes: [] },
    lastResult: { ...before.lastResult, stale: false },
  };
  vi.spyOn(useFactoryStore, "getState").mockImplementation(() => state);
  registerTourResources([
    { id: "water", displayName: "水" },
    { id: "oxygen", displayName: "氧" },
    { id: "hydrogen-cell", displayName: "氢单元", oreDictionary: ["cellHydrogen"] },
  ], state.selectedDatasetVersionId);
  vi.stubGlobal("CSS", { ...globalThis.CSS, escape: (value: string) => value });
  document.body.innerHTML = `
    <div class="react-flow"><div class="react-flow__node" data-id="tour-reactor">
      <div data-port data-side="input" data-resource-id="oxygen"><button class="cc-icon"></button></div>
    </div><button class="mb-key" data-mb="fit"></button></div>
    <div class="fixed" hidden>
      <button data-ui-label="Close recipe search"></button>
      <button data-machine-tab data-ui-label="Electrolyzer">电解机</button>
      <span data-recipe-tab-title data-machine-name="gregtech:gt.recipe.electrolyzer">电解机</span>
      <button data-ui-label="Filter recipes by name"></button>
      <input data-ui-label="Filter recipes by name" hidden />
      <button data-ui-label="Next page"></button>
      <div data-recipe-page><div data-recipe>锡石粉3,000氧</div></div>
    </div><div data-tour="cursor-layer"></div>`;
  const overlay = document.querySelector<HTMLElement>(".fixed")!;
  const page = overlay.querySelector<HTMLElement>("[data-recipe-page]")!;
  const filter = overlay.querySelector<HTMLInputElement>("input")!;
  const originatingPort = { nodeId: reactor.id, side: "input", resourceId: "oxygen" };
  let searchPort: typeof originatingPort | undefined;
  let addedFrom: typeof originatingPort | undefined;
  let currentPage = 1;
  const showWaterRecipe = () => {
    page.innerHTML = '<div data-recipe>×2空单元×1编程电路31,000水×2氢单元1,000氧<button data-ui-label="Add recipe node"></button></div>';
    page.querySelector("button")!.addEventListener("click", () => {
      addedFrom = searchPort;
      state.project = { ...state.project, nodes: [reactor, { ...reactor, id: "tour-electrolyzer" }] };
      overlay.hidden = true;
    });
  };
  const turns = vi.fn(() => { if (++currentPage === 49) showWaterRecipe(); });
  document.querySelector(".cc-icon")!.addEventListener("click", () => {
    searchPort = originatingPort;
    overlay.hidden = false;
  });
  overlay.querySelector('button[data-ui-label="Filter recipes by name"]')!.addEventListener("click", () => { filter.hidden = false; });
  overlay.querySelector('[data-ui-label="Next page"]')!.addEventListener("click", turns);
  filter.addEventListener("input", () => {
    if (filter.value !== "water") return;
    page.innerHTML = '<div class="recipe-search-skeleton"></div>';
    window.setTimeout(showWaterRecipe, 180);
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.closest("[hidden]")) return new DOMRect();
    const controls = [...document.querySelectorAll("button,input")];
    const index = controls.indexOf(this);
    return new DOMRect(index < 0 ? 0 : 30 + index * 50, 100, 30, 30);
  });
  Object.defineProperty(document, "elementsFromPoint", {
    configurable: true,
    value: (x: number, y: number) => [...document.querySelectorAll("button,input")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    }),
  });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const cursor = new Cursor(document.querySelector("[data-tour]")!);
  cursor.fast = true;
  const step = STEPS.find((value) => value.id === "forced-wired")!;
  const director = new Director([step], cursor, { onNote: () => undefined, onLeave: () => undefined });
  try {
    await director.play(0, true);
    expect(warn).not.toHaveBeenCalled();
    expect(filter.value).toBe("water");
    expect(turns).not.toHaveBeenCalled();
    expect(addedFrom).toBe(originatingPort);
    expect(state.project.nodes).toHaveLength(2);
  } finally {
    cursor.destroy();
  }
}, 10000);
