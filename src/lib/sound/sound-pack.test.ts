import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SFX_NAMES, SFX_TAKES } from "./sfx-catalog";

const version = "a".repeat(64);
const valid = () => ({ format: "gtnh-sound-pack.v1", version, sounds: Object.fromEntries(
  SFX_NAMES.flatMap((name) => Array.from({ length: SFX_TAKES }, (_, i) => [`${name}:${i + 1}`, "T2dnUw=="])),
) });
beforeEach(() => { vi.resetModules(); vi.stubEnv("NEXT_PUBLIC_SOUND_PACK_VERSION", version); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("并发 take 共享一次 JSON 请求，解码保留原始字节", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json(valid()));
  vi.stubGlobal("fetch", fetcher);
  const { soundBytes } = await import("./sound-pack");
  const bytes = await Promise.all([soundBytes("ui.click:1"), soundBytes("wire.fluid:3")]);
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(`/api/sounds/${version}/pack.json`);
  expect(new TextDecoder().decode(bytes[0])).toBe("OggS");
  expect(new TextDecoder().decode(bytes[1])).toBe("OggS");
});

it.each(["format", "version", "missing", "base64", "oversize"])("拒绝畸形声音包 %s，冷却后才允许恢复", async (kind) => {
  const bad = valid();
  if (kind === "format") bad.format = "other";
  if (kind === "version") bad.version = "b".repeat(64);
  if (kind === "missing") delete bad.sounds["ui.click:1"];
  if (kind === "base64") bad.sounds["ui.click:1"] = "!!!!";
  if (kind === "oversize") bad.sounds["ui.click:1"] = "A".repeat(256 * 1024 + 4);
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json(bad)).mockResolvedValueOnce(Response.json(valid()));
  vi.stubGlobal("fetch", fetcher);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  let now = 1000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  const { loadSoundPack } = await import("./sound-pack");
  await expect(loadSoundPack()).rejects.toThrow("Invalid sound pack");
  await expect(loadSoundPack()).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
  now += 30_001;
  await expect(loadSoundPack()).resolves.toEqual(valid().sounds);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("网络故障不会伪装成功，也不会产生请求风暴", async () => {
  const fetcher = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(Response.json(valid()));
  vi.stubGlobal("fetch", fetcher);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  let now = 1000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  const { loadSoundPack } = await import("./sound-pack");
  await Promise.allSettled(Array.from({ length: 20 }, () => loadSoundPack()));
  await expect(loadSoundPack()).rejects.toThrow("offline");
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledTimes(1);
  now += 30_001;
  await expect(loadSoundPack()).resolves.toEqual(valid().sounds);
});

it("同步 fetch 异常不会永久保留 rejected pending", async () => {
  let now = 1000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const fetcher = vi.fn().mockImplementationOnce(() => { throw new Error("sync fetch failure"); })
    .mockResolvedValueOnce(Response.json(valid()));
  vi.stubGlobal("fetch", fetcher);
  const { loadSoundPack } = await import("./sound-pack");
  await expect(loadSoundPack()).rejects.toThrow("sync fetch failure");
  now += 30_001;
  await expect(loadSoundPack()).resolves.toEqual(valid().sounds);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
