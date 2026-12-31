"use client";

import { PORTAL_MODE } from "@/lib/base-path";

const SESSION_CHANNEL = "gtnh-platform-session";
const IDENTITY = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}:(?:0|[1-9]\d{0,18})$/iu;
type Pack = "vanilla" | "modernity";
let pending: Promise<void> | undefined;

/** 截图等待同一轮已发起的账号读取，换号或再次保存时改等较新的请求。 */
export async function pendingAppearance(): Promise<void> {
  while (pending) await pending;
}

/** 每个 Planner 标签只订阅一次。通道事件仅通知失效，具体材质由当前会话读回。 */
export function watchPortalAppearance(show: (pack: Pack | undefined) => void): () => void {
  if (!PORTAL_MODE) return () => {};
  let controller: AbortController | undefined;
  let known: { identity: string; revision: bigint } | undefined;
  let lastSync = -Infinity;
  let hidden = document.hidden;

  async function read(request: AbortController) {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]);
    try {
      // 与 Portal 的会话初始化互斥，直接打开 Planner 时也不竞争建立 Cookie。
      const get = () =>
        fetch("/api/v1/me/appearance", {
          credentials: "same-origin",
          cache: "no-store",
          redirect: "error",
          signal,
        });
      const response = await (navigator.locks
        ? navigator.locks.request(SESSION_CHANNEL, { signal }, get)
        : get());
      const identity = response.headers.get("X-Portal-Identity");
      if (!response.ok || !identity || !IDENTITY.test(identity)) {
        throw new Error("Portal appearance unavailable.");
      }
      const value = await response.json();
      if (request.signal.aborted) return;
      if (
        (value?.texturePack !== "vanilla" && value?.texturePack !== "modernity") ||
        typeof value.revision !== "string" ||
        !/^(?:0|[1-9]\d{0,18})$/u.test(value.revision)
      ) {
        throw new Error("Invalid Portal appearance.");
      }
      const revision = BigInt(value.revision);
      if (known?.identity === identity && known.revision > revision) return;
      known = { identity, revision };
      show(value.texturePack);
    } catch {
      if (request.signal.aborted) return;
      // 身份无法核实，不沿用上一个账号的外观，也不把临时原版写回。
      show(undefined);
    }
  }

  function refresh() {
    controller?.abort();
    lastSync = performance.now();
    const request = new AbortController();
    controller = request;
    pending = read(request).finally(() => {
      if (controller === request) {
        controller = undefined;
        pending = undefined;
      }
    });
  }

  function clear() {
    controller?.abort();
    controller = undefined;
    pending = undefined;
    known = undefined;
    lastSync = -Infinity;
    show("vanilla");
  }

  function restore(event: Event) {
    if (document.hidden) {
      hidden = true;
      return;
    }
    const resume = hidden || event.type === "online" || (event as PageTransitionEvent).persisted;
    hidden = false;
    if (!resume && (event.type === "pageshow" || controller || performance.now() - lastSync < 400))
      return;
    refresh();
  }

  const channel =
    typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(SESSION_CHANNEL) : undefined;
  if (channel) {
    channel.onmessage = (event) => {
      if (event.data === "changed" || event.data === "signed-out") clear();
      else if (event.data !== "appearance-changed") return;
      if (event.data !== "signed-out") refresh();
    };
  }
  window.addEventListener("focus", restore);
  window.addEventListener("pageshow", restore);
  window.addEventListener("online", restore);
  document.addEventListener("visibilitychange", restore);
  refresh();
  return () => {
    window.removeEventListener("focus", restore);
    window.removeEventListener("pageshow", restore);
    window.removeEventListener("online", restore);
    document.removeEventListener("visibilitychange", restore);
    channel?.close();
    clear();
  };
}
