// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";
import { PowerFactsPanel, PowerGuide } from "./PowerInputPanel";
import type { PowerFacts } from "./power-facts";

afterEach(() => { cleanup(); setLocale("zh-CN"); });

it("功率统计、下一档单位与操作说明随语言切换，保持原始数值", () => {
  const facts: PowerFacts = {
    amps: 1, tier: "LV", volt: 32, demand: 8, shared: false, overclocks: 0, perfect: 0,
    now: { duration: 20, eut: 8, parallels: 1, runsPerSecond: 1 },
    nextAmps: 2, next: { duration: 10, eut: 32, parallels: 1, runsPerSecond: 2 },
  };
  const before = structuredClone(facts);
  setLocale("zh-CN");
  const { container } = render(<><PowerFactsPanel facts={facts} /><PowerGuide /></>);
  const labels = () => [...container.querySelectorAll(".pw-stat > span:first-child")].map(el => el.textContent);
  expect(labels()).toEqual(["超频", "并行数", "单次耗时", "每秒配方次数", "单次耗能", "耗电"]);
  expect(container.querySelector(".pw-stat > span:last-child")?.textContent).toBe("无");
  expect(container.textContent).toContain("输入电流");
  expect(container.textContent).toContain("单击或向上滚动");
  expect(container.textContent).toContain("每次配方");
  act(() => setLocale("en-US"));
  expect(labels()).toEqual(["Overclocks", "Parallels", "Time / recipe", "Recipes / second", "EU / recipe", "Draw"]);
  expect(container.querySelector(".pw-stat > span:last-child")?.textContent).toBe("none");
  expect(container.textContent).toContain("Type amps");
  expect(facts).toEqual(before);
});
