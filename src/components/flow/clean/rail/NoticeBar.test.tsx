// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { useFactoryStore } from "@/store/factory-store";
import { mockUnneeded } from "@/lib/solver/plan/__fixtures__/mock-extras";
import { openAsPlan } from "@/lib/solver/plan/to-plan";
import { flashNotice, NoticeRow, useBoardNotices } from "./NoticeBar";
import { planNoticeText } from "./plan-notice-text";

function Notices() {
  return useBoardNotices().map((notice) => <NoticeRow key={notice.id} notice={notice} onShow={() => undefined} />);
}

beforeEach(() => {
  vi.useFakeTimers();
  setLocale("zh-CN");
  useFactoryStore.setState({ planNotice: null, lastResult: undefined });
});
afterEach(() => {
  act(() => vi.advanceTimersByTime(7001));
  cleanup();
  vi.useRealTimers();
  setLocale("zh-CN");
});

describe("通知展示", () => {
  it.each([
    ["Copied the plan link.", "已复制计划链接。"],
    ["Couldn't copy the plan code.", "无法复制计划代码。"],
    ["Sent to the game. Open it there.", "已发送到游戏，请在游戏中打开。"],
    ["Pictures can't go on a plan board. Sticky notes hold text.", "计划画布不支持图片，便签只保存文字。"],
    ["That file is not a plan. Drop a .json plan file.", "此文件不是计划，请拖入 .json 计划文件。"],
    ["unknown detail: 原始内容", "unknown detail: 原始内容"],
    ["__proto__", "__proto__"],
    ["constructor", "constructor"],
  ])("已存储通知随语言切换，保留求解状态：%s", (source, chinese) => {
    const view = render(<Notices />);
    const before = useFactoryStore.getState();
    act(() => flashNotice("info", source));
    expect(view.container.textContent).toBe(chinese);
    act(() => setLocale("en-US"));
    expect(view.container.textContent).toBe(source);
    act(() => setLocale("zh-CN"));
    expect(view.container.textContent).toBe(chinese);
    expect(useFactoryStore.getState()).toBe(before);
  });

  it("真实旧计划转换报告在展示时翻译，原始报告不变", () => {
    const opened = openAsPlan({ ...mockUnneeded.project, planMode: false, solveMode: true });
    expect(opened.notice).toBeDefined();
    useFactoryStore.setState({ project: opened.project, planNotice: opened.notice! });
    const raw = structuredClone(opened.notice);
    const view = render(<Notices />);
    expect(view.container.textContent).toContain("已从求解计划转换。");
    act(() => setLocale("en-US"));
    expect(view.container.textContent).toContain(opened.notice!.text);
    act(() => setLocale("zh-CN"));
    expect(view.container.textContent).toContain("已从求解计划转换。");
    expect(useFactoryStore.getState().planNotice).toEqual(raw);
  });

  it.each([
    ["1 card set to up to its count.", "1 张卡片已将数量设为上限。"],
    ["12 cards set to up to their counts.", "12 张卡片已将数量设为上限。"],
    ["1 rate set from a target.", "已将 1 个目标设为速率。"],
    ["12 rates set from targets.", "已将 12 个目标设为速率。"],
    ["1 drawer rate set to Ignore.", "已将 1 个抽屉速率设为忽略。"],
    ["12 drawer rates set to Ignore.", "已将 12 个抽屉速率设为忽略。"],
    ["Dropped: 1 ratio buffer, 2 targets no card makes.", "已移除：1 个比例缓冲抽屉、2 个没有卡片产出的目标。"],
    ["1 cell wire now goes through a fluid tank.", "1 条流体单元连线已改为经过流体储罐。"],
    ["12 cell wires now go through fluid tanks.", "12 条流体单元连线已改为经过流体储罐。"],
  ])("转换数量句式支持单复数并保留数字：%s", (source, chinese) => {
    expect(planNoticeText(source)).toBe(chinese);
    setLocale("en-US");
    expect(planNoticeText(source)).toBe(source);
  });
});
