// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { attachTourLayer, leaveTour, startTour } from "./tour-controller";
import { getTour } from "./tour-store";
import { preloadTourResources } from "./resource-targets";
import { enterSandbox, leaveSandbox } from "./sandbox";
import { Director } from "./director";

vi.mock("./resource-targets", () => ({ preloadTourResources: vi.fn() }));
vi.mock("./sandbox", () => ({ enterSandbox: vi.fn(), leaveSandbox: vi.fn() }));
vi.mock("./script", () => ({ STEPS: [{}] }));
vi.mock("./director", () => ({ Director: vi.fn(), tourWarnings: () => [] }));
vi.mock("./cursor", () => ({ Cursor: vi.fn(), draws: async () => {} }));
vi.mock("@/lib/compact-view", () => ({ isCompactViewport: () => false }));

beforeEach(() => {
  vi.clearAllMocks();
  attachTourLayer(document.createElement("div"));
});
afterEach(async () => { await leaveTour(); attachTourLayer(undefined); });

it("预加载期间退出会取消请求，迟到成功不能进入沙盒或启动导览", async () => {
  let resolve!: () => void;
  vi.mocked(preloadTourResources).mockReturnValue(new Promise<void>((done) => { resolve = done; }));
  const work = startTour();
  const signal = vi.mocked(preloadTourResources).mock.calls[0]![0];
  await leaveTour();
  expect(signal.aborted).toBe(true);
  resolve();
  await work;
  expect(getTour().phase).toBe("idle");
  expect(enterSandbox).not.toHaveBeenCalled();
  expect(Director).not.toHaveBeenCalled();
});

it("沙盒创建期间退出会等待创建后恢复，不能在退出后启动或重建导览", async () => {
  vi.mocked(preloadTourResources).mockResolvedValue();
  let resolve!: () => void;
  vi.mocked(enterSandbox).mockReturnValue(new Promise<void>((done) => { resolve = done; }));
  const work = startTour();
  await Promise.resolve();
  expect(enterSandbox).toHaveBeenCalledTimes(1);
  const leaving = leaveTour();
  expect(leaveSandbox).not.toHaveBeenCalled();
  resolve();
  await Promise.all([work, leaving]);
  expect(getTour().phase).toBe("idle");
  expect(leaveSandbox).toHaveBeenCalledTimes(1);
  expect(Director).not.toHaveBeenCalled();
});
