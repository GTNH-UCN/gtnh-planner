import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { readSoundPack } from "@/lib/sound/pack-source.mjs";
import { GET, generateStaticParams } from "./route";

afterEach(() => vi.unstubAllEnvs());
it("只对真实内容版本返回不可变 JSON 与 nosniff", async () => {
  const pack = readSoundPack(path.join(process.cwd(), "public/sounds"));
  vi.stubEnv("NEXT_PUBLIC_SOUND_PACK_VERSION", pack.version);
  expect(generateStaticParams()).toEqual([{ version: pack.version }]);
  const response = await GET(new Request("http://localhost"), { params: Promise.resolve({ version: pack.version }) });
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("application/json");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  expect(await response.json()).toEqual(pack);
});
it("错误版本和与源文件不符的版本不得永久缓存", async () => {
  vi.stubEnv("NEXT_PUBLIC_SOUND_PACK_VERSION", "a".repeat(64));
  for (const version of ["bad", "a".repeat(64)]) {
    const response = await GET(new Request("http://localhost"), { params: Promise.resolve({ version }) });
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
  }
});
