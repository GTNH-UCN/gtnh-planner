import { expect, it } from "vitest";
import { targetStatus } from "./target-status";
import type { FactoryStorage, StorageThroughputResult } from "@/lib/model/types";
const storage: FactoryStorage = { id: "goal", kind: "item", resourceId: "ore", position: { x: 0, y: 0 }, targetPerSecond: 10 };
const result: StorageThroughputResult = { storageId: "goal", kind: "item", resourceId: "ore", producedPerSecond: 10, consumedPerSecond: 0, storedAmount: 0, capacity: 0, netPerSecond: 10, status: "filling" };
it("separates allowed overproduction from a failed exact target", () => {
  const excess = { ...result, producedPerSecond: 12 };
  expect(targetStatus(storage, "product", excess)).toMatchObject({ label: "超过目标速率", tone: "met" });
  expect(targetStatus({ ...storage, targetMode: "exact" }, "product", { ...excess, targetUnreachable: true })).toMatchObject({ label: "超过速率上限", explain: true });
});
it("uses consumption for negative input goals", () => {
  expect(targetStatus({ ...storage, targetPerSecond: -10 }, "product", { ...result, consumedPerSecond: 3, targetUnreachable: true })).toMatchObject({ label: "低于目标速率", explain: true });
});
it("does not mistake unused capacity for an unmet maximum", () => {
  expect(targetStatus({ ...storage, targetMode: "at-most" }, "product", { ...result, producedPerSecond: 0 }).label).toBe("在速率上限以内");
});
it("distinguishes unset, ignored and zero targets", () => {
  expect(targetStatus({ ...storage, targetPerSecond: undefined }, "product", result).label).toBe("未设置速率");
  expect(targetStatus({ ...storage, targetMode: "ignore" }, "product", { ...result, targetUnreachable: true }).label).toBe("未强制执行速率");
  expect(targetStatus({ ...storage, targetPerSecond: 0, targetMode: "exact" }, "product", { ...result, producedPerSecond: 0 }).label).toBe("已达到目标速率");
});
it("does not present stale results as a current verdict", () => {
  expect(targetStatus(storage, "product", result, true).label).toBe("计算中…");
  expect(targetStatus(storage, "product", undefined).tone).toBe("muted");
});
it("does not label numerical noise as excess production", () => {
  expect(targetStatus(storage, "product", { ...result, producedPerSecond: 10.000001 }).label).toBe("已达到目标速率");
});
