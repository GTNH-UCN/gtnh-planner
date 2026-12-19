import { expect, it, vi } from "vitest";
import { loadBiodieselDemoProject } from "@/examples";
import { createDesign, toDesignSummary } from "./design-library";
import { readDesign, writeDesignIfUnchanged, writeDesignSummary } from "./design-storage";

function successfulRequest<T>(result: T) {
  const request: { result: T; onsuccess?: () => void } = { result };
  queueMicrotask(() => request.onsuccess?.());
  return request;
}

it("旧标签页不能用带版本的保存或摘要更新复活已删除的设计", async () => {
  const original = createDesign(loadBiodieselDemoProject(), "柴油线");
  const put = vi.fn();
  const transaction = () => ({
    objectStore: () => ({ get: () => successfulRequest(undefined), put }),
    set oncomplete(done: () => void) { queueMicrotask(done); },
  });
  const indexedDB = { open: () => successfulRequest({ transaction, close: vi.fn() }) };
  vi.stubGlobal("window", { indexedDB });
  vi.stubGlobal("indexedDB", indexedDB);
  try {
    expect(await writeDesignIfUnchanged(original, original.updatedAt)).toBe("conflict");
    await writeDesignSummary(toDesignSummary(original));
    expect(put).not.toHaveBeenCalled();
    expect(await writeDesignIfUnchanged(original, undefined)).toBe("written");
    expect(put).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("非当前设计只改摘要名称后，重新打开和复制计划都读取新名称，保留正文和同步标记", async () => {
  const original = createDesign(loadBiodieselDemoProject(), "旧柴油线", "2026-10-01T00:00:00.000Z");
  const summary = {
    ...toDesignSummary(original),
    name: "新柴油线",
    remoteUpdatedAt: original.updatedAt,
    metaUpdatedAt: "2026-10-02T00:00:00.000Z",
  };
  const plan = { id: original.id, project: original.project };
  const transaction = vi.fn(() => ({
    objectStore: (name: string) => ({
      get: (id: string) => {
        expect(id).toBe(original.id);
        return successfulRequest(name === "design-meta" ? summary : plan);
      },
    }),
  }));
  const indexedDB = { open: () => successfulRequest({ transaction, close: vi.fn() }) };
  vi.stubGlobal("window", { indexedDB });
  vi.stubGlobal("indexedDB", indexedDB);
  try {
    expect(await readDesign(original.id)).toEqual({
      ...summary,
      project: { ...original.project, name: summary.name },
    });
    expect(transaction).toHaveBeenCalledWith(["design-meta", "design-plans"], "readonly");
    expect(plan.project.name).toBe("旧柴油线");
  } finally {
    vi.unstubAllGlobals();
  }
});
