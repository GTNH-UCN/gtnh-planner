// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { useFactoryStore } from "@/store/factory-store";
import { Cursor } from "./cursor";
import { Director } from "./director";
import { STEPS } from "./script";
import * as bridge from "./TourBridge";
import { resetTour } from "./tour-store";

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
