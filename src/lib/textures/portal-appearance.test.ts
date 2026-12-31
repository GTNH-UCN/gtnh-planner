// @vitest-environment jsdom

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { pendingAppearance, watchPortalAppearance } from "./portal-appearance";
import { prepareTextureCapture } from "./texture-pack";

const mode = vi.hoisted(() => ({ portal: true }));
vi.mock("@/lib/base-path", async (original) => ({
  ...(await original<typeof import("@/lib/base-path")>()),
  get PORTAL_MODE() {
    return mode.portal;
  },
}));

const account = "00000000-0000-0000-0000-000000000001:2";
const other = "00000000-0000-0000-0000-000000000002:1";
function appearance(texturePack: string, revision: string, identity = account) {
  return Response.json({ texturePack, revision }, { headers: { "X-Portal-Identity": identity } });
}

const fetch = vi.fn<typeof window.fetch>();
const show = vi.fn();
const close = vi.fn();
let signal: (data: string) => void;
let stop: (() => void) | undefined;
beforeEach(() => {
  mode.portal = true;
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal(
    "BroadcastChannel",
    class {
      onmessage?: (event: { data: string }) => void;
      close = close;
      constructor(name: string) {
        expect(name).toBe("gtnh-platform-session");
        signal = (data) => this.onmessage?.({ data });
      }
    },
  );
});
afterEach(() => {
  stop?.();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("独立版不请求门户，也不从旧设备设置恢复材质", () => {
  mode.portal = false;
  stop = watchPortalAppearance(show);
  expect(fetch).not.toHaveBeenCalled();
  expect(show).not.toHaveBeenCalled();
});

it("截图等待初始同步，只按同一登录代次比较版本，换号和退出时立即清除", async () => {
  const initial = Promise.withResolvers<Response>();
  fetch
    .mockReturnValueOnce(initial.promise)
    .mockResolvedValueOnce(appearance("vanilla", "9007199254740992"))
    .mockResolvedValueOnce(appearance("vanilla", "0", other))
    .mockResolvedValueOnce(appearance("modernity", "1", other));
  stop = watchPortalAppearance(show);
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/me/appearance",
    expect.objectContaining({ cache: "no-store", credentials: "same-origin", redirect: "error" }),
  );
  const captured = vi.fn();
  const capture = prepareTextureCapture(document).then(captured);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(captured).not.toHaveBeenCalled();
  initial.resolve(appearance("modernity", "9007199254740993"));
  await capture;
  expect(show).toHaveBeenCalledWith("modernity");
  signal("appearance-changed");
  await pendingAppearance();
  expect(show).toHaveBeenCalledTimes(1);
  signal("changed");
  expect(show).toHaveBeenLastCalledWith("vanilla");
  await pendingAppearance();
  expect(show).toHaveBeenCalledTimes(3);
  window.dispatchEvent(new Event("online"));
  await pendingAppearance();
  expect(show).toHaveBeenLastCalledWith("modernity");
  signal("signed-out");
  expect(show).toHaveBeenLastCalledWith("vanilla");
  expect(fetch).toHaveBeenCalledTimes(4);
});

it("换号后丢弃迟到的旧结果，身份或偏好异常时清除选择，回到前台再核实", async () => {
  const delayed = Promise.withResolvers<Response>();
  fetch
    .mockReturnValueOnce(delayed.promise)
    .mockResolvedValueOnce(appearance("vanilla", "1", other))
    .mockResolvedValueOnce(appearance("modernity", "2", "invalid"))
    .mockResolvedValueOnce(appearance("other", "3", other))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(appearance("modernity", "4", other));
  stop = watchPortalAppearance(show);
  signal("changed");
  expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
  await pendingAppearance();
  delayed.resolve(appearance("modernity", "9"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(show).not.toHaveBeenCalledWith("modernity");
  for (let i = 0; i < 3; i++) {
    signal("appearance-changed");
    await pendingAppearance();
    expect(show).toHaveBeenLastCalledWith(undefined);
  }
  window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  window.dispatchEvent(new Event("focus"));
  await pendingAppearance();
  expect(show).toHaveBeenLastCalledWith("modernity");
  stop();
  stop = undefined;
  expect(close).toHaveBeenCalledOnce();
  window.dispatchEvent(new Event("online"));
  expect(fetch).toHaveBeenCalledTimes(6);
});
