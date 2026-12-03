// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { useDesignStore } from "@/store/design-store";
import { useFactoryStore } from "@/store/factory-store";
import { enterSandbox, leaveSandbox, tourProject } from "./sandbox";
import { tourPlanTab } from "./script-targets";

afterEach(async () => {
  await leaveSandbox();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  setLocale("zh-CN");
});

it.each([["zh-CN", "导览计划"], ["en-US", "Tour plan"]] as const)("%s 创建导览时本地化名称，按身份定位含后缀的标签且保留玩家名称", async (locale, name) => {
  setLocale(locale);
  const prior = { id: "player", name: "Tour plan 玩家名称", createdAt: "", updatedAt: "" };
  const designs = {
    ...useDesignStore.getState(), activeDesignId: prior.id, designs: [prior],
    saveActiveProject: vi.fn(async () => {}),
    importProjectAsDesign: vi.fn(async () => {}),
    switchToDesign: vi.fn(async () => {}), removeDesign: vi.fn(async () => {}),
  };
  designs.importProjectAsDesign.mockImplementation(async () => {
    designs.activeDesignId = "tour";
    designs.designs = [prior, { ...prior, id: "tour", name: `${name} (2)` }];
  });
  vi.spyOn(useDesignStore, "getState").mockReturnValue(designs);
  const factory = useFactoryStore.getState();
  vi.spyOn(useFactoryStore, "getState").mockReturnValue({
    ...factory,
    project: { ...factory.project, nodes: [], storages: [], annotations: [] },
    clearResourceBrowser: vi.fn(), setRecipeSearch: vi.fn(),
  });
  expect(tourProject().name).toBe(name);
  await enterSandbox();
  expect(designs.importProjectAsDesign).toHaveBeenCalledWith(expect.objectContaining({ name, planMode: true }), name);
  document.body.innerHTML = `<div class="mt-tab" role="tab" data-design-id="player"><span class="mt-name">${name}</span><span class="mt-close" role="button">×</span></div><div class="mt-tab" role="tab" data-design-id="tour"><span class="mt-name">${name} (2)</span><span class="mt-close" role="button">×</span></div>`;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 20));
  vi.stubGlobal("CSS", { ...globalThis.CSS, escape: (value: string) => value });
  const label = document.querySelector<HTMLElement>('.mt-tab[data-design-id="tour"] .mt-name')!;
  const activate = vi.fn();
  const close = vi.fn();
  label.parentElement!.addEventListener("click", activate);
  label.parentElement!.querySelector(".mt-close")!.addEventListener("click", close);
  expect(tourPlanTab()).toBe(label);
  (tourPlanTab() as HTMLElement).click();
  expect(activate).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  setLocale(locale === "zh-CN" ? "en-US" : "zh-CN");
  expect(tourPlanTab()).toBe(label);
  expect(prior.name).toBe("Tour plan 玩家名称");
});
