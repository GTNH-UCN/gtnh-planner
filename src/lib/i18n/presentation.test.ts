// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { displayStorageName, machineName, setLocale, tr } from "./index";
import { powerLabel, powerText } from "./power-label";

afterEach(() => setLocale("zh-CN"));

it("速率上限使用生产约束文案，不与网络限流混淆", () => {
  expect(tr("Rate limit exceeded")).toBe("超过速率上限");
});

it("机器与抽屉只本地化展示名称和固定角色", () => {
  const handler = { machineType: "Bending Machine", label: "卷板机" };
  expect(machineName(handler)).toBe("卷板机");
  expect(displayStorageName({ resourceId: "player:resource" }, "source")).toBe("player:resource（源头）");
  setLocale("en-US");
  expect(machineName(handler)).toBe("Bending Machine");
  expect(displayStorageName({ resourceId: "player:resource" }, "source")).toBe("player:resource (source)");
});

it("电力提示保留数值与单位，并在切回英文后还原原文", () => {
  expect(powerText("Needs 32 EU/t. Supplied 16.")).toBe("需要 32 EU/t，当前提供 16。");
  expect(powerText("2 perfect, 1 imperfect")).toBe("2 次完美超频，1 次普通超频");
  expect(powerText("2 overclocks, 4 parallels")).toBe("2 次超频，4 并行");
  expect(powerLabel("Saw 1x")).toBe("锯 1x");
  setLocale("en-US");
  expect(powerText("2 perfect, 1 imperfect")).toBe("2 perfect, 1 imperfect");
  expect(powerLabel("Saw 1x")).toBe("Saw 1x");
});


it("应用合成机器名有显式译文，导出资源名不参与机器词典", () => {
  expect(machineName({ machineType: "Furnace" })).toBe("熔炉");
  expect(machineName({ machineType: "Electric Furnace" })).toBe("电炉");
  expect(machineName({ machineType: "Auto Workbench" })).toBe("自动工作台");
  expect(machineName({ machineType: "Crafting Table" })).toBe("工作台");
  expect(machineName({ machineType: "Shaped Crafting" })).toBe("有序合成");
  expect(machineName({ machineType: "machine:test", label: "玩家可见的真实导出名" })).toBe("玩家可见的真实导出名");
  setLocale("en-US");
  expect(machineName({ machineType: "Auto Workbench" })).toBe("Auto Workbench");
  expect(machineName({ machineType: "Crafting Table" })).toBe("Crafting Table");
});

it("已知配方添加错误保留插入名称，公式结果保留数值并支持英文回退", () => {
  const incompatible = "No machine runs both Player Recipe and what My Machine already has.";
  expect(tr(incompatible)).toBe("没有机器能同时运行 Player Recipe 和 My Machine 已有的配方。");
  expect(tr("Unknown machine error: Player Recipe")).toBe("Unknown machine error: Player Recipe");
  for (const unknown of ["__proto__", "constructor", "toString"]) expect(tr(unknown)).toBe(unknown);
  expect(powerText("1.8k K over")).toBe("高出 1.8k K");
  expect(powerText("3 (2 perfect)")).toBe("3 次超频（其中 2 次完美超频）");
  setLocale("en-US");
  expect(tr(incompatible)).toBe(incompatible);
  expect(powerText("1.8k K over")).toBe("1.8k K over");
  expect(powerText("3 (2 perfect)")).toBe("3 (2 perfect)");
});
