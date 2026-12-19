import { afterEach, expect, it, vi } from "vitest";
import { createNewProject } from "@/examples/empty-project";

/**
 * Manual recalculation is gone and plan boards never showed its switch, so a
 * browser that saved it "off" must lose that value on load, or every plan it
 * opens shows the empty board's books.
 */

const RETIRED_KEY = "gtnh-factory-flow.auto-solve.v1";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("removes the retired manual-recalculation setting when it loads", async () => {
  const store = new Map<string, string>([[RETIRED_KEY, "off"]]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
  vi.resetModules();
  await import("./solve-books");
  expect(store.has(RETIRED_KEY)).toBe(false);
});

it("loads when storage refuses access", async () => {
  vi.stubGlobal("localStorage", {
    removeItem: () => {
      throw new Error("SecurityError");
    },
  });
  vi.resetModules();
  await expect(import("./solve-books")).resolves.toHaveProperty("solveBooks");
});

it("Worker 同步拒绝任务时直接返回主线程结果，不让占位状态覆盖回退结果", async () => {
  vi.stubGlobal("Worker", class {
    postMessage() {
      throw new DOMException("Could not clone the message", "DataCloneError");
    }
  });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const { registerBooksSink, solveBooks } = await import("./solve-books");
    const sink = vi.fn();
    registerBooksSink(sink);
    const result = solveBooks(createNewProject());
    expect(log).toHaveBeenCalledWith(expect.stringContaining("worker failed"), expect.any(DOMException));
    expect(result.stale).not.toBe(true);
    expect(sink).not.toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});

it("排队的最新任务发送失败时仍经回调交付，旧任务结果不写入当前设计", async () => {
  let completeFirst: (() => void) | undefined;
  vi.stubGlobal("Worker", class {
    onmessage!: (event: { data: { key: string; result: object } }) => void;
    postMessage({ key }: { key: string }) {
      if (completeFirst) throw new DOMException("Could not clone the message", "DataCloneError");
      completeFirst = () => this.onmessage({ data: { key, result: { totalEuT: 123 } } });
    }
  });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const { registerBooksSink, solveBooks } = await import("./solve-books");
    const sink = vi.fn();
    registerBooksSink(sink);
    const first = createNewProject();
    expect(solveBooks(first).stale).toBe(true);
    expect(solveBooks({ ...first, id: "next" }).stale).toBe(true);
    completeFirst!();
    expect(log).toHaveBeenCalledOnce();
    expect(sink).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ totalEuT: 0 }));
    expect(sink.mock.calls[0][0].stale).not.toBe(true);
  } finally {
    log.mockRestore();
  }
});
