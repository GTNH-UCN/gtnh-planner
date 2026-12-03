// @vitest-environment jsdom
import { setLocale, setResourceNames } from "@/lib/i18n";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mockForced, mockUnneeded } from "@/lib/solver/plan/__fixtures__/mock-extras";
import type { ThroughputResult } from "@/lib/model/types";
import type { PlanNote, PlanSolveExtras } from "@/lib/solver/plan/types";
import { buildNotices, byUrgency } from "./notices";

const withExtras = (
  mock: typeof mockForced,
  extras: Partial<PlanSolveExtras>,
): ThroughputResult => ({
  ...mock.result,
  plan: { ...mock.result.plan!, ...extras },
});

const note = (message: PlanNote["message"], ...args: PlanNote["args"]): PlanNote => ({
  message,
  args,
});

describe("the notices' sentences", () => {
  it.each([
    [false, "RULE_AT_LEAST", 10, 6, "钢板抽屉要求产出 10 /s，但计划只能产出 6 /s"],
    [false, "RULE_EXACTLY", 10, 6, "钢板抽屉要求恰好产出 10 /s，但计划只能产出 6 /s"],
    [false, "RULE_AT_MOST", 6, 10, "钢板抽屉最多允许 6 /s，但计划产出 10 /s"],
    [true, "RULE_AT_LEAST", 12, 9, "铁锭供给应提供 12 /s，但计划只能消耗 9 /s"],
    [true, "RULE_EXACTLY", 12, 9, "铁锭供给应恰好提供 12 /s，但计划只能消耗 9 /s"],
    [true, "RULE_AT_MOST", 12, 15, "铁锭供给最多允许 12 /s，但计划需要 15 /s"],
  ] as const)("抽屉约束在展示时翻译，保留原始 note：%s/%s", (supply, rule, asked, reached, chinese) => {
    const drawer = mockUnneeded.project.storages!.find((s) => s.id === (supply ? "iron" : "steel"))!;
    const sourceName = drawer.displayName ?? drawer.resourceId;
    setResourceNames([{ id: drawer.resourceId, kind: drawer.kind, localizedNames: { "zh-CN": supply ? "铁锭" : "钢板", "en-US": sourceName } }]);
    const result = withExtras(mockUnneeded, {
      unmetDrawers: [drawer.id],
      notes: [note("DRAWER_UNMET", sourceName, note(rule), asked, reached)],
    });
    const raw = structuredClone(result);
    setLocale("zh-CN");
    expect(buildNotices(mockUnneeded.project, result)[0].text).toBe(chinese);
    setLocale("en-US");
    expect(buildNotices(mockUnneeded.project, result)[0].text).toContain(sourceName);
    expect(buildNotices(mockUnneeded.project, result)[0].text).not.toContain("钢板");
    setLocale("zh-CN");
    expect(buildNotices(mockUnneeded.project, result)[0].text).toBe(chinese);
    expect(result).toEqual(raw);
    setResourceNames([]);
  });

  it("缺口原因使用实际机器展示名及双语资源名，不显示 canonical machineType", () => {
    const project = structuredClone(mockUnneeded.project);
    const node = project.nodes.find((n) => n.id === "comp")!;
    const recipe = project.recipes.find((r) => r.id === node.recipeId)!;
    recipe.machineType = "gregtech:canonical_machine";
    recipe.machineDisplayName = "实际导出的压缩机名";
    const iron = project.storages!.find((s) => s.id === "iron")!;
    const steel = project.storages!.find((s) => s.id === "steel")!;
    setResourceNames([
      { id: iron.resourceId, kind: iron.kind, localizedNames: { "zh-CN": "铁锭", "en-US": "Iron Ingot" } },
      { id: steel.resourceId, kind: steel.kind, localizedNames: { "zh-CN": "钢板", "en-US": "Steel Plate" } },
    ]);
    const result = withExtras(mockUnneeded, {
      shortfalls: [{ drawerId: "steel", rule: "AT_LEAST", target: 10, reachable: 6, limitingCards: ["comp"], limitingDrawers: ["iron"] }],
      upTo: { comp: { capacity: 8, reached: 6, reason: "STARVED" } },
    });
    setLocale("zh-CN");
    const chinese = buildNotices(project, result)[0].text;
    expect(chinese).toContain("钢板抽屉达到 6 /s，目标为 10 /s。");
    expect(chinese).toContain(recipe.machineDisplayName);
    expect(chinese).toContain("铁锭");
    expect(chinese).not.toContain(recipe.machineType);
    setLocale("en-US");
    expect(buildNotices(project, result)[0].text).toContain("Steel Plate");
    setResourceNames([]);
  });

  it("供给抽屉缺口保留供给角色及目标数值", () => {
    const result = withExtras(mockUnneeded, {
      unmetDrawers: ["iron"],
      notes: [note("DRAWER_UNMET", "Iron Ingot", note("RULE_EXACTLY"), 12, 9)],
      shortfalls: [{ drawerId: "iron", rule: "EXACTLY", target: 12, reachable: 9, limitingCards: [], limitingDrawers: [] }],
    });
    setLocale("zh-CN");
    expect(buildNotices(mockUnneeded.project, result)[0].text).toBe("Iron Ingot供给达到 9 /s，目标为 12 /s。");
    setLocale("en-US");
    expect(buildNotices(mockUnneeded.project, result)[0].text).toBe("The Iron Ingot supply gets 9 /s of 12 /s.");
  });

  it.each(["DRAWER_NOT_CONNECTED", "DRAWER_WIRED_IGNORED", "OVERSHOOTS_TARGET"] as const)("%s 只替换实际资源展示元数据", (message) => {
    const drawer = mockUnneeded.project.storages!.find((s) => s.id === "steel")!;
    const rawName = drawer.displayName ?? drawer.resourceId;
    setResourceNames([{ id: drawer.resourceId, kind: drawer.kind, localizedNames: { "zh-CN": "钢板", "en-US": "Steel Plate" } }]);
    const original = message === "OVERSHOOTS_TARGET"
      ? note(message, "玩家给定的配方名", rawName, 10, 6, "comp")
      : note(message, rawName, drawer.id);
    const result = withExtras(mockUnneeded, { notes: [original], unmetDrawers: [] });
    setLocale("zh-CN");
    expect(buildNotices(mockUnneeded.project, result)[0].text).toContain("钢板");
    if (message === "OVERSHOOTS_TARGET") {
      expect(buildNotices(mockUnneeded.project, result)[0].text).toContain("玩家给定的配方名");
    }
    setLocale("en-US");
    expect(buildNotices(mockUnneeded.project, result)[0].text).toContain("Steel Plate");
    expect(result.plan!.notes[0]).toBe(original);
    setResourceNames([]);
  });

  it("says what a drawer asked and what the plan does instead", () => {
    const notices = buildNotices(mockUnneeded.project, mockUnneeded.result);
    expect(notices).toEqual([
      {
        id: "unmet:steel",
        severity: "warn",
        text: "The Steel Plate drawer wants 10 /s, but the plan can only make 6 /s",
        focus: ["steel"],
      },
    ]);
  });

  it("names exactly, and the supply wording for a source", () => {
    const exact = withExtras(mockUnneeded, {
      notes: [note("DRAWER_UNMET", "Steel Plate", note("RULE_EXACTLY"), 10, 6)],
    });
    expect(buildNotices(mockUnneeded.project, exact)[0]!.text).toBe(
      "The Steel Plate drawer wants exactly 10 /s, but the plan can only make 6 /s",
    );
    const over = withExtras(mockUnneeded, {
      notes: [note("DRAWER_UNMET", "Steel Plate", note("RULE_AT_MOST"), 6, 10)],
    });
    expect(buildNotices(mockUnneeded.project, over)[0]!.text).toBe(
      "The Steel Plate drawer allows at most 6 /s, but the plan makes 10 /s",
    );
    const supply = withExtras(mockUnneeded, {
      unmetDrawers: ["iron"],
      notes: [note("DRAWER_UNMET", "Iron Ingot", note("RULE_AT_MOST"), 12, 15)],
    });
    expect(buildNotices(mockUnneeded.project, supply)[0]).toMatchObject({
      text: "The Iron Ingot supply allows at most 12 /s, but the plan needs 15 /s",
      focus: ["iron"],
    });
    const short = withExtras(mockUnneeded, {
      unmetDrawers: ["iron"],
      notes: [note("DRAWER_UNMET", "Iron Ingot", note("RULE_EXACTLY"), 12, 9)],
    });
    expect(buildNotices(mockUnneeded.project, short)[0]!.text).toBe(
      "The Iron Ingot supply should give exactly 12 /s, but the plan can only use 9 /s",
    );
  });

  it("names what holds a short drawer back", () => {
    const machine = mockUnneeded.project.recipes.find(
      (r) => r.id === mockUnneeded.project.nodes.find((n) => n.id === "comp")!.recipeId,
    )!.machineType;
    const full = withExtras(mockUnneeded, {
      shortfalls: [
        {
          drawerId: "steel",
          rule: "AT_LEAST",
          target: 10,
          reachable: 6,
          limitingCards: ["comp"],
          limitingDrawers: [],
        },
      ],
      upTo: { comp: { capacity: 6, reached: 6, reason: "FULL" } },
    });
    expect(buildNotices(mockUnneeded.project, full)[0]).toMatchObject({
      text: `The Steel Plate drawer gets 6 /s of 10 /s. The ${machine} is full.`,
      focus: ["steel", "comp"],
    });
    const starved = withExtras(mockUnneeded, {
      shortfalls: [
        {
          drawerId: "steel",
          rule: "AT_LEAST",
          target: 10,
          reachable: 6,
          limitingCards: ["comp"],
          limitingDrawers: ["iron"],
        },
      ],
      upTo: { comp: { capacity: 8, reached: 6, reason: "STARVED" } },
    });
    expect(buildNotices(mockUnneeded.project, starved)[0]!.text).toBe(
      `The Steel Plate drawer gets 6 /s of 10 /s. The ${machine} is starved. The Iron Ingot drawer's rate holds it back.`,
    );
  });

  it("says a drawer with a rate that does nothing", () => {
    const result = withExtras(mockUnneeded, {
      unmetDrawers: [],
      notes: [
        note("DRAWER_NOT_CONNECTED", "Plank", "planks"),
        note("DRAWER_WIRED_IGNORED", "Log", "logs"),
      ],
    });
    const notices = buildNotices(mockUnneeded.project, result);
    expect(notices.map((n) => n.text)).toEqual([
      "The Plank drawer has a rate, but nothing is wired to it",
      "The Log drawer's rate does nothing: the ports it's on are wired",
    ]);
    expect(notices.map((n) => n.focus)).toEqual([["planks"], ["logs"]]);
  });

  it("reports a made-past-target output with the card to show", () => {
    const result = withExtras(mockForced, {
      notes: [note("OVERSHOOTS_TARGET", "Furnace", "Iron Ingot", 3, 2, "furn")],
    });
    expect(buildNotices(mockForced.project, result)).toEqual([
      {
        id: "overshoot:furn:Iron Ingot",
        severity: "warn",
        text: "The Furnace makes 3 /s of Iron Ingot, more than its 2 /s target, because another of its outputs needs more",
        focus: ["furn"],
      },
    ]);
  });

  it("reports a stored choice that no longer fits", () => {
    const result = withExtras(mockForced, { notes: [note("CHOICE_NO_LONGER_FITS")] });
    expect(buildNotices(mockForced.project, result)[0]).toMatchObject({
      severity: "warn",
      text: "Your saved choice no longer fits this plan, so the planner's own answer is shown",
      focus: [],
    });
  });

  it("turns each failure into what the player can do about it", () => {
    const text = (failure: PlanNote) =>
      buildNotices(mockForced.project, withExtras(mockForced, { failure }))[0]!;
    expect(text(note("NO_PIN"))).toMatchObject({
      severity: "info",
      text: "Nothing to calculate yet: set a rate on a drawer, or pin a machine count",
    });
    expect(
      text(
        note("PIN_CONFLICT", [
          note("PIN_DROPPED", "Macerator", note("PIN_COUNT"), "mac"),
          note("PIN_DROPPED", "Furnace", note("PIN_TARGET"), "furn"),
        ]),
      ),
    ).toEqual({
      id: "pin-conflict",
      severity: "error",
      text: "The pinned counts on Macerator and Furnace can't all be met at once: unpin one",
      focus: ["mac", "furn"],
    });
    expect(text(note("BALANCE_FAILED", note("SOLVER_UNSATISFIABLE", "infeasible")))).toMatchObject({
      severity: "error",
      text: "There's no way to meet all these rates and pinned counts: change a rate or unpin a count",
    });
    expect(text(note("VALIDATION_FAILED", "residual"))).toMatchObject({
      severity: "error",
      text: "The planner couldn't solve this plan: please report it with Feedback in the top bar",
    });
  });

  it("lists the most pressing first: a failed solve, then alarms, then warnings, then the rest", () => {
    const result = withExtras(mockForced, {
      failure: note("BALANCE_FAILED", note("SOLVER_UNSATISFIABLE", "infeasible")),
      notes: [note("OVERSHOOTS_TARGET", "Furnace", "Iron Ingot", 3, 2, "furn")],
      loops: [{ kind: "CLOG_LOCK", cards: ["furn"], portKeys: [], resourceKeys: [] }],
    });
    expect(buildNotices(mockForced.project, result).map((n) => [n.severity, n.tag])).toEqual([
      ["error", undefined],
      ["error", "CLOG LOCK"],
      ["warn", undefined],
    ]);
    const info = { severity: "info" as const, text: "info" };
    const warn = { severity: "warn" as const, text: "warn" };
    const alarm = { severity: "error" as const, tag: "DEAD LOOP", text: "alarm" };
    const failed = { severity: "error" as const, text: "failed" };
    expect(byUrgency([info, warn, alarm, failed, warn])).toEqual([failed, alarm, warn, warn, info]);
  });

  it("says nothing for an empty board, a clean plan or an old-mode result", () => {
    expect(
      buildNotices(
        { ...mockForced.project, nodes: [] },
        withExtras(mockForced, { failure: note("NO_PIN") }),
      ),
    ).toEqual([]);
    expect(
      buildNotices(
        { ...mockForced.project, nodes: [] },
        withExtras(mockForced, { failure: note("EMPTY_GRAPH") }),
      ),
    ).toEqual([]);
    expect(buildNotices(mockForced.project, mockForced.result)).toEqual([]);
    expect(buildNotices(mockForced.project, undefined)).toEqual([]);
    expect(buildNotices(mockForced.project, { ...mockForced.result, plan: undefined })).toEqual([]);
  });
});

// 既有交互测试固定英文；默认简中与切换行为由 i18n 测试单独覆盖。
beforeEach(() => setLocale("en-US"));
afterEach(() => setLocale("zh-CN"));
