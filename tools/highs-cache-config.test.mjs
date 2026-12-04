import { afterEach, expect, it, vi } from "vitest";
import path from "node:path";

const packageFiles = vi.hoisted(() => new Map());
vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, readFileSync: vi.fn(name => packageFiles.get(path.basename(name)) ?? actual.readFileSync(name)) };
});

afterEach(() => { packageFiles.clear(); vi.resetModules(); });

it("构建版本由两个文件的内容决定，重启不变且同大小更新仍失效", async () => {
  packageFiles.set("highs.js", Buffer.from("glue-v1"));
  packageFiles.set("highs.wasm", Buffer.from("wasm-v1"));
  const version = async () => {
    vi.resetModules();
    return (await import("../next.config.ts")).default.env.NEXT_PUBLIC_HIGHS_ASSET_VERSION;
  };
  const initial = await version();
  expect(initial).toMatch(/^[a-f0-9]{64}$/);
  expect(await version()).toBe(initial);
  packageFiles.set("highs.js", Buffer.from("glue-v2"));
  const newGlue = await version();
  expect(newGlue).not.toBe(initial);
  packageFiles.set("highs.wasm", Buffer.from("wasm-v2"));
  expect(await version()).not.toBe(newGlue);
});
