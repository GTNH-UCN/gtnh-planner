// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SFX_NAMES, SFX_TAKES } from "./sfx-catalog";

const version = "a".repeat(64);
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const pack = () => ({ format: "gtnh-sound-pack.v1", version, sounds: Object.fromEntries(
  SFX_NAMES.flatMap((name) => Array.from({ length: SFX_TAKES }, (_, i) => [`${name}:${i + 1}`, "T2dnUw=="])),
) });
let now: number;
let starts: ReturnType<typeof vi.fn>;
let stops: ReturnType<typeof vi.fn>;
let decode: ReturnType<typeof vi.fn>;
let resume: ReturnType<typeof vi.fn>;
let audioState: string;
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SOUND_PACK_VERSION", version);
  localStorage.clear();
  now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  starts = vi.fn();
  stops = vi.fn();
  decode = vi.fn(async () => ({ duration: 0.1 }));
  audioState = "running";
  resume = vi.fn(async () => { audioState = "running"; });
  vi.stubGlobal("OfflineAudioContext", class { decodeAudioData = decode; });
  vi.stubGlobal("AudioContext", class {
    get state() { return audioState; }
    currentTime = 10;
    destination = {};
    resume = resume;
    createConstantSource() { return { connect: vi.fn(), start: vi.fn() }; }
    createGain() { return { gain: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() }; }
    createBufferSource() { return { buffer: null, playbackRate: { value: 1 }, connect: vi.fn(), start: starts, stop: stops }; }
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("安装和空闲不取包，Off 的所有手势也不取包或播放", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const sfx = await import("./sfx");
  const stop = sfx.installSfxUnlock();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetcher).not.toHaveBeenCalled();
  sfx.setSoundLevel(0);
  for (const event of ["pointerdown", "keydown", "touchend"]) window.dispatchEvent(new Event(event));
  sfx.playSfx("board.place");
  await flush();
  expect(fetcher).not.toHaveBeenCalled();
  expect(starts).not.toHaveBeenCalled();
  stop();
  sfx.setSoundLevel(2);
  window.dispatchEvent(new Event("pointerdown"));
  expect(fetcher).not.toHaveBeenCalled();
});

it("手势与多个播放共用一个包，只解码用到的 take", async () => {
  const response = deferred<Response>();
  const fetcher = vi.fn(() => response.promise);
  vi.stubGlobal("fetch", fetcher);
  const sfx = await import("./sfx");
  const stop = sfx.installSfxUnlock();
  window.dispatchEvent(new Event("pointerdown"));
  expect(decode).not.toHaveBeenCalled();
  sfx.playSfx("board.place");
  sfx.playSfx("wire.fluid");
  response.resolve(Response.json(pack()));
  await flush();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(decode).toHaveBeenCalledTimes(2);
  expect(starts).toHaveBeenCalledTimes(2);
  stop();
});

it.each(["off", "off-on", "hidden", "late", "quiet", "hurried"])("下载中变更 %s 后不补播旧声音", async (change) => {
  const response = deferred<Response>();
  vi.stubGlobal("fetch", vi.fn(() => response.promise));
  const sfx = await import("./sfx");
  sfx.playSfx("board.place");
  if (change.startsWith("off")) sfx.setSoundLevel(0);
  if (change === "off-on") sfx.setSoundLevel(2);
  if (change === "hidden") vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  if (change === "late") now += 251;
  if (change === "quiet") sfx.quietSfxFor(1500);
  if (change === "hurried") sfx.setSfxHurried(() => true);
  response.resolve(Response.json(pack()));
  await flush();
  expect(starts).not.toHaveBeenCalled();
});

it("被具体动作取消的待加载 click 不会恢复", async () => {
  const response = deferred<Response>();
  vi.stubGlobal("fetch", vi.fn(() => response.promise));
  const sfx = await import("./sfx");
  sfx.playSfx("ui.click");
  now += 5;
  sfx.playSfx("wire.fluid");
  response.resolve(Response.json(pack()));
  await flush();
  expect(starts).toHaveBeenCalledTimes(1);
});

it("decode 等待期间 Off 后不补播", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(pack())));
  const decoded = deferred<{ duration: number }>();
  decode.mockImplementation(() => decoded.promise);
  const sfx = await import("./sfx");
  sfx.playSfx("board.place");
  await flush();
  expect(decode).toHaveBeenCalledTimes(1);
  sfx.setSoundLevel(0);
  decoded.resolve({ duration: 0.1 });
  await flush();
  expect(starts).not.toHaveBeenCalled();
});

it("resume 等待期间 Off 后不补播，已播放的 source 会停止", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(pack())));
  audioState = "suspended";
  const resumed = deferred<void>();
  resume.mockImplementation(() => resumed.promise);
  const sfx = await import("./sfx");
  sfx.playSfx("board.place");
  await flush();
  expect(resume).toHaveBeenCalledTimes(1);
  sfx.setSoundLevel(0);
  audioState = "running";
  resumed.resolve();
  await flush();
  expect(starts).not.toHaveBeenCalled();
  sfx.setSoundLevel(2);
  now += 500;
  sfx.playSfx("wire.fluid");
  await flush();
  expect(starts).toHaveBeenCalledTimes(1);
  sfx.setSoundLevel(0);
  expect(stops).toHaveBeenCalledTimes(1);
});

it("Gecko 延后启动仍检查静音状态", async () => {
  vi.useFakeTimers();
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Gecko/123 Firefox/123");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(pack())));
  const sfx = await import("./sfx");
  sfx.playSfx("board.place");
  await flush();
  expect(starts).not.toHaveBeenCalled();
  sfx.setSoundLevel(0);
  await vi.runAllTimersAsync();
  expect(starts).not.toHaveBeenCalled();
});
