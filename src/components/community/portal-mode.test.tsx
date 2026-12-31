// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadBiodieselDemoProject } from "@/examples";
import { createDesign, toDesignSummary } from "@/lib/designs/design-library";
import { setLocale } from "@/lib/i18n";
import { noteLibraryDeletion, readPendingDeletes } from "@/lib/library/library-deletes";
import { leaveLibrary, openLibrary } from "@/lib/library/library-tab";
import { startLibrarySync, syncLibraryNow, useLibrarySyncStore } from "@/lib/library/library-sync";
import { accountSaveStatus } from "@/lib/library/save-status";
import { isLiveConfigured, liveSocketAddress } from "@/lib/live/live-config";
import { HYDRATE_RETRY_MS, useCommunityAuthStore } from "@/store/community-auth-store";
import { useDesignStore } from "@/store/design-store";
import { useFactoryStore } from "@/store/factory-store";
import { AccountKey } from "../chrome/AccountKey";
import { ModLibrary } from "../chrome/ModLibrary";
import { SharePlanDialog } from "./SharePlanDialog";

vi.hoisted(() => {
  vi.stubEnv("NEXT_PUBLIC_PLANNER_PORTAL", "1");
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/planner");
  vi.stubEnv("NEXT_PUBLIC_LIVE_URL", "wss://example.test");
});

const member = { username: "SteelMaker", isAdmin: false };
const request = vi.fn<typeof fetch>();

beforeEach(() => {
  request.mockReset();
  vi.stubGlobal("fetch", request);
  setLocale("zh-CN");
  useDesignStore.setState({ activeDesignId: "draft" });
  useFactoryStore.setState({ project: loadBiodieselDemoProject() });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  useCommunityAuthStore.setState(useCommunityAuthStore.getInitialState(), true);
  useDesignStore.setState(useDesignStore.getInitialState(), true);
  useFactoryStore.setState(useFactoryStore.getInitialState(), true);
});
afterAll(() => vi.unstubAllEnvs());

it("门户登录、编辑、删除、重新联网及手动同步均不请求个人云端设计库", async () => {
  vi.useFakeTimers();
  request.mockResolvedValueOnce(Response.json({ user: member }));
  const stop = startLibrarySync();
  try {
    await useCommunityAuthStore.getState().hydrate();
    expect(useCommunityAuthStore.getState().user).toEqual(member);
    const draft = createDesign(loadBiodieselDemoProject(), "本地草稿");
    useDesignStore.setState({ designs: [toDesignSummary(draft)] });
    noteLibraryDeletion("design", "old-draft");
    window.dispatchEvent(new Event("online"));
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(180_000);
    await syncLibraryNow();
    expect(request).toHaveBeenCalledExactlyOnceWith("/planner/api/community/auth/me?portal=1");
    expect(readPendingDeletes().designs).not.toContain("old-draft");
    expect(useLibrarySyncStore.getState().state).toBe("off");
    expect(accountSaveStatus(true, { state: "off" })).toEqual({ text: "已保存在此设备", error: false });
    expect(isLiveConfigured()).toBe(false);
    expect(liveSocketAddress()).toBeUndefined();
  } finally {
    stop();
  }
});

it("账号菜单显示本地保存状态，不提供独立退出，也不会把失败显示为已保存", () => {
  useCommunityAuthStore.getState().setUser(member);
  useDesignStore.setState({ saveState: "saved" });
  render(<AccountKey />);
  fireEvent.click(screen.getByRole("button"));
  expect(screen.getByText(member.username)).toBeTruthy();
  expect(screen.getByText("已保存在此设备")).toBeTruthy();
  expect(screen.queryByText("退出登录")).toBeNull();
  act(() => useDesignStore.setState({ saveState: "error" }));
  expect(screen.getByText("保存失败")).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
});

it("桌面社区复用我的帖子筛选，未保留本地设计也可查找本人私有帖子", async () => {
  useCommunityAuthStore.getState().setUser(member);
  request.mockImplementation(async () => Response.json({ plans: [], total: 0, page: 1, pageSize: 24 }));
  openLibrary({ kind: "public" });
  try {
    render(<ModLibrary />);
    const mine = screen.getByRole("checkbox", { name: "我的帖子" });
    expect(String(request.mock.calls.at(-1)?.[0])).not.toContain("mine=1");
    await act(async () => { fireEvent.click(mine); });
    expect(String(request.mock.calls.at(-1)?.[0])).toContain("mine=1");
    await act(async () => { fireEvent.click(mine); });
    expect(String(request.mock.calls.at(-1)?.[0])).not.toContain("mine=1");
  } finally {
    act(() => leaveLibrary());
  }
});

it("门户身份暂时不可用时不提供注册或登录，打开分享框不会重复查询或自动发布", async () => {
  vi.useFakeTimers();
  request.mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ user: member }));
  await useCommunityAuthStore.getState().hydrate();
  render(<><AccountKey /><SharePlanDialog mode="new" onClose={() => undefined} /></>);
  expect(request).toHaveBeenCalledOnce();
  expect(screen.getByRole("alert").textContent).toBe("暂时无法获取门户账号。");
  expect(document.querySelector('input[type="password"],[data-mb="account"]')).toBeNull();
  await act(async () => vi.advanceTimersByTimeAsync(HYDRATE_RETRY_MS));
  expect(screen.getByText("仅本站成员可查看和复制已发布的图纸。")).toBeTruthy();
  expect(screen.getByText(member.username)).toBeTruthy();
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    "/planner/api/community/auth/me?portal=1",
    "/planner/api/community/auth/me?portal=1",
  ]);
});
