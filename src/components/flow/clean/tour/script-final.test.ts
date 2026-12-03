// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { setLocale, tr } from "@/lib/i18n";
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
  setLocale("zh-CN");
});

function controls(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('button, textarea, .ml-tab > span')];
}

function layout() {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.closest("[hidden]")) return new DOMRect();
    if (this.classList.contains("react-flow")) return new DOMRect(0, 0, 1000, 700);
    const index = controls().indexOf(this);
    return new DOMRect(index < 0 ? 0 : 30 + index * 70, 100, 40, 30);
  });
  Object.defineProperty(document, "elementsFromPoint", {
    configurable: true,
    value: (x: number, y: number) => [...controls(), ...document.querySelectorAll<HTMLElement>(".react-flow")].filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    }),
  });
}

async function play(id: string) {
  const layer = document.createElement("div");
  layer.dataset.tour = "cursor-layer";
  document.body.append(layer);
  const cursor = new Cursor(layer);
  cursor.fast = true;
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const director = new Director([STEPS.find((step) => step.id === id)!], cursor, {
    onNote: () => undefined, onLeave: () => undefined,
  });
  try {
    await director.play(0, true);
    expect(warn).not.toHaveBeenCalled();
  } finally {
    cursor.destroy();
  }
}

it.each([
  ["zh-CN", "..."], ["en-US", "17"],
] as const)("%s 进入已打开计划库的社区，忽略计数后缀%s且不误关计划库", async (locale, count) => {
  setLocale(locale);
  document.body.innerHTML = `<button class="mb-key" data-mb="plans"></button><div data-mod-library><div class="ml-tab" role="tab"><span>${tr("COMMUNITY")}</span><i>${count}</i></div></div>`;
  layout();
  const toggle = vi.fn();
  const community = vi.fn();
  document.querySelector("button")!.addEventListener("click", toggle);
  const control = document.querySelector(".ml-tab")!;
  control.addEventListener("click", community);
  await play("library");
  expect(toggle).not.toHaveBeenCalled();
  expect(community).toHaveBeenCalledOnce();
});

it.each([
  ["zh-CN", "氢由门边的电解机提供。"],
  ["en-US", "Hydrogen comes from the electrolyzers by the door."],
] as const)("%s 在执行导览时生成对应语言的便签，切换语言保留既有文字", async (locale, expected) => {
  setLocale(locale);
  document.body.innerHTML = `<div class="react-flow"><button class="mb-key" data-mb="fit"></button></div><button id="add-note" hidden>${tr("Add sticky note")}</button><textarea id="player-note">玩家自行填写 Hydrogen</textarea>`;
  layout();
  vi.spyOn(bridge, "getBoardBridge").mockReturnValue({
    paneRect: () => new DOMRect(0, 0, 1000, 700),
    viewport: () => ({ x: 0, y: 0, zoom: 1 }),
    setCenter: vi.fn(), toScreen: (x, y) => ({ x, y }),
  });
  const board = document.querySelector(".react-flow")!;
  const add = document.querySelector<HTMLButtonElement>("#add-note")!;
  board.addEventListener("contextmenu", () => { add.hidden = false; });
  add.addEventListener("click", () => {
    board.insertAdjacentHTML("beforeend", '<div class="sn"><textarea class="sn-area"></textarea></div>');
    add.hidden = true;
  });
  await play("sticky-note");
  const note = document.querySelector<HTMLTextAreaElement>(".sn-area")!;
  expect(note.value).toBe(expected);
  setLocale(locale === "zh-CN" ? "en-US" : "zh-CN");
  expect(note.value).toBe(expected);
  expect(document.querySelector<HTMLTextAreaElement>("#player-note")!.value).toBe("玩家自行填写 Hydrogen");
}, 10000);
