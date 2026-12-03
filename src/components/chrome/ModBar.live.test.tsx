// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { useLiveSession } from "@/store/live-session";
import { useFactoryStore } from "@/store/factory-store";
import { useDesignStore } from "@/store/design-store";
import { ModBar } from "./ModBar";

vi.mock("@/lib/live/live-config", () => ({ isLiveConfigured: () => true, liveSocketAddress: () => undefined }));
vi.mock("@/lib/compact-view", () => ({ isCompactViewport: () => false, useIsCompactViewport: () => false }));

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});
beforeEach(() => {
  setLocale("zh-CN");
  useDesignStore.setState({ designs: [], publicViews: [], activeDesignId: undefined });
  useLiveSession.setState({ status: "off", pending: 0, present: [] });
});
afterEach(() => { cleanup(); setLocale("zh-CN"); });

describe("实时协作提示", () => {
  it.each([
    ["live", 0, "实时协作：每次编辑都会自动保存", "Live: every edit is saved as you make it"],
    ["connecting", 2, "正在连接实时协作计划（2 项编辑待同步）", "Connecting to the live plan (2 edits waiting)"],
    ["offline", 1, "当前离线，修改保存在本机，重新连接后将自动同步（1 项编辑待同步）", "Offline: your edits are kept here and go when the connection is back (1 edit waiting)"],
    ["offline", 12, "当前离线，修改保存在本机，重新连接后将自动同步（12 项编辑待同步）", "Offline: your edits are kept here and go when the connection is back (12 edits waiting)"],
  ] as const)("%s 状态随语言重绘，保留等待数量和求解结果", (status, pending, chinese, english) => {
    useLiveSession.setState({ status, pending });
    const noop = () => undefined;
    const before = useFactoryStore.getState();
    render(<ModBar onShare={noop} onScreenshot={noop} onSettings={noop} onChangelog={noop} onDevMenu={noop} unreadNotes={false} />);
    const title = () => JSON.parse(document.querySelector(".mb-live")!.getAttribute("data-tip")!).title;
    expect(title()).toBe(chinese);
    act(() => setLocale("en-US"));
    expect(title()).toBe(english);
    act(() => setLocale("zh-CN"));
    expect(title()).toBe(chinese);
    expect(useLiveSession.getState().pending).toBe(pending);
    expect(useFactoryStore.getState()).toBe(before);
  });
});
