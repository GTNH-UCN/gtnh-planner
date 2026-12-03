import { describe, expect, it } from "vitest";
import { mergeRefreshedRecipe } from "./recipe-refresh";
import type { MachineHandler, Recipe } from "./types";

const marker = "gtnhplanner:gameOnlyMachineHandlerIds";
function handler(id: string): MachineHandler {
  return { id, label: id, machineType: id, minimumTier: "LV" };
}
function recipe(handlers: MachineHandler[], extras: string[]): Recipe {
  return { id: "dataset", name: "Dataset", machineType: "Test", minimumTier: "LV",
    durationTicks: 20, eut: 8, inputs: [], outputs: [], machineHandlers: handlers,
    metadata: { [marker]: extras } };
}

describe("recipe refresh provenance", () => {
  it("unions distinct marked incoming and stored machines while replacing ordinary stale machines", () => {
    const stored = recipe([handler("stored-only"), handler("shared-extra"), handler("stale")],
      ["stored-only", "shared-extra", "missing"]);
    const shared = { ...handler("shared-extra"), label: "Incoming definition" };
    const incoming = { ...recipe([shared, handler("incoming-only"), handler("canonical")],
      ["shared-extra", "incoming-only", "missing"]), metadata: {
        [marker]: ["shared-extra", "incoming-only", "missing"], upstream: "incoming",
      } };
    const result = mergeRefreshedRecipe(incoming, stored);
    expect(result.machineHandlers?.map((entry) => entry.id))
      .toEqual(["stored-only", "shared-extra", "incoming-only", "canonical"]);
    expect(result.machineHandlers?.find((entry) => entry.id === shared.id)?.label).toBe(shared.label);
    expect(result.metadata).toEqual({ upstream: "incoming",
      [marker]: ["stored-only", "shared-extra", "incoming-only"] });
    expect(incoming.metadata[marker]).toEqual(["shared-extra", "incoming-only", "missing"]);
    expect(stored.machineHandlers?.map((entry) => entry.id)).toEqual(["stored-only", "shared-extra", "stale"]);
  });

  it("lets an unmarked canonical machine supersede marked incoming and stored legacy choices", () => {
    const stored = recipe([handler("stored-old")], ["stored-old"]);
    const canonical = { ...handler("machine:canonical"), legacyIds: ["stored-old", "incoming-old"] };
    const incoming = recipe([handler("incoming-old"), canonical], ["incoming-old"]);
    const result = mergeRefreshedRecipe(incoming, stored);
    expect(result.machineHandlers).toEqual([canonical]);
    expect(result.metadata?.[marker]).toBeUndefined();
  });
});
