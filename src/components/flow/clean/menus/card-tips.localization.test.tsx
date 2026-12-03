// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { PIN_RULE_LABEL } from "@/lib/model/pin-rule";
import { buildCountView, type CleanFootView } from "../clean-model";
import { CountRuleMenu } from "./CountRuleMenu";
import { countRowsTip, footTip, ruleTip } from "./card-tips";

afterEach(() => { cleanup(); setLocale("zh-CN"); });

it("运行数量提示覆盖全部运行和部分运行，保留计算输入", () => {
  setLocale("zh-CN");
  const foot: CleanFootView = {
    tone: "plain", word: "", say: "", frac: "", fill: 0,
    facts: { reason: null, rule: "upTo", running: 2, capacity: 2, tied: [], upstream: [], forced: [] },
  };
  const before = structuredClone(foot);
  expect(footTip("node", foot).title).toBe("全部 2 台运行中");
  const partial = { ...foot, facts: { ...foot.facts, running: 1 } };
  expect(footTip("node", partial).title).toBe("2 台中有 1 台运行中");
  setLocale("en-US");
  expect(footTip("node", foot).title).toBe("All 2 running");
  expect(footTip("node", partial).title).toBe("1 of 2 running");
  expect(foot).toEqual(before);
});

it("规则菜单保持打开时更新名称和解释，操作仍返回原始规则", () => {
  setLocale("zh-CN");
  const onPick = vi.fn();
  render(<CountRuleMenu anchor={{ left: 0, top: 0, bottom: 0 }} rule="any" onPick={onPick} onClose={() => {}} />);
  const rows = () => screen.getAllByRole("menuitemradio");
  expect(rows().map(row => row.textContent)).toEqual(["任意由计划决定", "最多现有数量上限", "恰好始终保持此数量"]);
  act(() => setLocale("en-US"));
  expect(rows().map(row => row.textContent)).toEqual(["Anythe plan picks", "Up towhat you have", "Exactlyno matter what"]);
  act(() => rows()[2].click());
  expect(onPick).toHaveBeenCalledWith("exact");
  expect(PIN_RULE_LABEL).toEqual({ any: "Any", upTo: "Up to", exact: "Exactly" });
});

it.each(["upTo", "exact"] as const)("%s 的数量和规则悬浮提示在显示层翻译", rule => {
  setLocale("zh-CN");
  const count = buildCountView({ rule, pin: 3, pinned: true, value: 2, needed: 2, unset: false, upTo: undefined });
  const view = { nodeId: "node", count };
  const label = rule === "upTo" ? "最多" : "恰好";
  expect(ruleTip(view).title).toBe(label);
  expect(countRowsTip(view, false).title).toBe(`${label} 3`);
  expect(countRowsTip(view, false).rows).toContainEqual({ label, value: "×3" });
  setLocale("en-US");
  expect(ruleTip(view).title).toBe(PIN_RULE_LABEL[rule]);
});
