// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { useLiveSession } from "@/store/live-session";
import { useFactoryStore } from "@/store/factory-store";
import { useDesignStore } from "@/store/design-store";
import { useCommunityAuthStore } from "@/store/community-auth-store";
import { TabConflictNotice } from "../TabConflictNotice";
import { ModBar } from "./ModBar";

vi.mock("@/lib/live/live-config", () => ({ isLiveConfigured: () => true, liveSocketAddress: () => undefined }));
vi.mock("@/lib/compact-view", () => ({ isCompactViewport: () => false, useIsCompactViewport: () => false }));
vi.mock("@/lib/mod-link/mod-link", () => ({ localNetworkPermission: async () => "prompt" }));

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});
beforeEach(() => {
  setLocale("zh-CN");
  useDesignStore.setState({ designs: [], publicViews: [], activeDesignId: undefined, tabConflict: undefined });
  useCommunityAuthStore.setState({ user: undefined, hasHydrated: true });
  useLiveSession.setState({ status: "off", pending: 0, present: [] });
});
afterEach(() => { cleanup(); setLocale("zh-CN"); });

describe("实时协作提示", () => {
  it("共享冲突副本标明保留期限且不可邀请入房，移除副本后撤下提示", async () => {
    const draft = {
      id: "draft", name: "本机稿", createdAt: "2026-10-01", updatedAt: "2026-10-02",
      sharedConflictOf: { ownerId: "owner", ownerName: "Bob", designId: "shared" },
    };
    useCommunityAuthStore.setState({ user: { username: "tester" } });
    useDesignStore.setState({ designs: [draft], activeDesignId: draft.id, tabConflict: { name: "钢厂", copyId: draft.id } });
    const noop = () => undefined;
    render(
      <>
        <ModBar onShare={noop} onScreenshot={noop} onSettings={noop} onChangelog={noop} onDevMenu={noop} unreadNotes={false} />
        <TabConflictNotice />
      </>,
    );
    expect(screen.getByRole("status").textContent).toContain("此副本仅保存在本机，撤销共享后会移除。");
    act(() => setLocale("en-US"));
    await act(async () => { fireEvent.click(document.querySelector('[data-mb="share"]')!); });
    expect(screen.getByText("Invite people...").closest('[role="menuitem"]')?.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("status").textContent).toContain("This copy stays on this device until sharing ends.");
    act(() => useDesignStore.setState({ designs: [], activeDesignId: undefined }));
    expect(screen.queryByRole("status")).toBeNull();
  });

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
