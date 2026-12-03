// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { diagnosticMessage } from "./diagnostic-messages";
import { setLocale, tr } from "./index";
import { getNodePowerReport } from "@/lib/solver/power-report";
import type { Recipe } from "@/lib/model/types";

afterEach(() => setLocale("zh-CN"));

it.each([
  ["Rendering the SVG", "正在渲染 SVG"],
  ["Drawing frame 3 of 120", "正在绘制第 3/120 帧"],
  ["Layout copied: 2048 characters.", "布局已复制，共 2048 个字符。"],
  ["Placed 7 cards.", "已放置 7 张卡片。"],
  ["Placed 7 cards, 2 unknown keys skipped, 3 cards not in the layout (layout was made for another plan).", "已放置 7 张卡片，跳过 2 个未知标识，3 张卡片未包含在布局中（布局来自其他计划）。"],
  ["Placed 7 cards, 3 cards not in the layout.", "已放置 7 张卡片，3 张卡片未包含在布局中。"],
  ["No card on this plan matched that layout.", "此计划没有与该布局匹配的卡片。"],
  ["This precise recipe requires a higher unit casing tier.", "此精密配方需要更高等级的单元机械方块。"],
  ["Machine casing voltage is too low for this recipe. Select a higher machine casing; UHV casings remove the limit.", "机械方块的电压等级不足以运行此配方。请选择更高等级的机械方块；UHV 机械方块可解除此限制。"],
  ["Fusion startup metadata is unavailable for this recipe.", "此配方缺少聚变启动能量数据。"],
  ["This recipe requires a Mk-3 fusion reactor or higher.", "此配方需要 Mk-3 或更高等级的聚变反应堆。"],
  ["Laser source tier too low: UEV permits recipes up to one tier above it. Select a higher-tier laser source and matching glass.", "激光源等级过低：UEV 激光源只能运行高出自身至多一级的配方。请选择更高等级的激光源及配套玻璃。"],
  ["Needs LuV glass or better.", "需要 LuV 或更高等级的玻璃。"],
  ["Needs exactly 94 Sv from the radio hatch (it has 47).", "辐射仓须提供恰好 94 Sv，当前为 47 Sv。"],
  ["Needs at least 12.5 Sv from the radio hatch (it has 0).", "辐射仓须提供至少 12.5 Sv，当前为 0 Sv。"],
  ["The scaled output does not fit in the output hatch at this fill: void protection holds the vat.", "当前装液量下，增产后的流体无法全部装入输出仓；防溢出保护使细菌培养缸停止运行。"],
])("translates only the known diagnostic while preserving its runtime values: %s", (source, expected) => {
  expect(tr(source)).toBe(expected);
  setLocale("en-US");
  expect(tr(source)).toBe(source);
});

it("keeps the original reason and power state in a real casing-gated report", () => {
  const recipe: Recipe = { id: "precise", name: "Test", machineType: "Precise Assembler",
    minimumTier: "LV", durationTicks: 20, eut: 30, inputs: [], outputs: [] };
  const report = getNodePowerReport(recipe, { overclockTier: "LV", machineConfigTiers: { prassMachineCasing: "ulv" } });
  const source = "Machine casing voltage is too low for this recipe. Select a higher machine casing; UHV casings remove the limit.";
  expect(report.state).toBe("over-tier");
  expect(report.recipeGateReason).toBe(source);
  expect(tr(report.recipeGateReason!)).toContain("电压等级不足");
  expect(report.recipeGateReason).toBe(source);
});

it("leaves unknown diagnostics and player content untouched", () => {
  const unknown = "Needs player-chosen settings, which are not a known diagnostic.";
  expect(diagnosticMessage(unknown)).toBeUndefined();
  expect(tr(unknown)).toBe(unknown);
  for (const name of ["__proto__", "constructor", "toString"]) {
    expect(diagnosticMessage(name)).toBeUndefined();
    expect(tr(name)).toBe(name);
  }
});
