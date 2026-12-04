import { afterEach, expect, it, vi } from "vitest";
import { initLpEngine } from "@/lib/solver/lp-engine";

vi.mock("@/lib/solver/lp-engine", () => ({ initLpEngine: vi.fn(async () => true) }));
vi.mock("@/lib/solver", () => ({ calculateThroughput: vi.fn() }));
vi.mock("@/components/flow/clog-lock", () => ({ attachClogLocks: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.resetModules();
});

it("实际求解 worker 使用内容版本 URL，胶水与 WASM 及备用路径成对更新", async () => {
  vi.stubGlobal("self", {});
  for (const version of ["a".repeat(64), "b".repeat(64)]) {
    vi.stubEnv("NEXT_PUBLIC_HIGHS_ASSET_VERSION", version);
    vi.resetModules();
    await import("./solve-books.worker");
    expect(initLpEngine).toHaveBeenLastCalledWith({
      glueUrl: `/api/highs/assets/${version}/highs.js`,
      wasmUrl: `/api/highs/assets/${version}/highs.wasm`,
      fallback: { glueUrl: `/highs.js?v=${version}`, wasmUrl: `/highs.wasm?v=${version}` },
    });
  }
});

it("未通过 Next 配置加载时保留原 API 和 public 备用路径", async () => {
  vi.stubGlobal("self", {});
  vi.stubEnv("NEXT_PUBLIC_HIGHS_ASSET_VERSION", undefined);
  vi.resetModules();
  await import("./solve-books.worker");
  expect(initLpEngine).toHaveBeenCalledWith({
    glueUrl: "/api/highs/highs.js", wasmUrl: "/api/highs/highs.wasm",
    fallback: { glueUrl: "/highs.js", wasmUrl: "/highs.wasm" },
  });
});
