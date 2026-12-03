import { expect, it } from "vitest";
import type { Recipe } from "@/lib/model/types";
import { contextualizePreviewRecipe } from "./recipe-preview";

it("具体材料替换矿辞槽时沿用真实双语名，不继承另一身份的译名", () => {
  const recipe: Recipe = { id: "r", name: "test", machineType: "test", minimumTier: "LV", eut: 0, durationTicks: 20,
    inputs: [{ kind: "item", id: "oredict:logWood", amount: 1, displayName: "原木", localizedNames: { "en-US": "Any Wood", "zh-CN": "原木" },
      alternatives: [{ kind: "item", id: "spruce", displayName: "云杉" }] }],
    outputs: [{ kind: "item", id: "spruce", amount: 1, displayName: "云杉", localizedNames: { "zh-CN": "云杉" } }], };
  const preview = contextualizePreviewRecipe(recipe, { kind: "item", id: "spruce", displayName: "云杉", localizedNames: { "en-US": "Spruce" } });
  expect(preview.inputs[0].localizedNames).toEqual({ "en-US": "Spruce" });
  expect(preview.outputs[0].localizedNames).toEqual({ "en-US": "Spruce", "zh-CN": "云杉" });
  expect(recipe.inputs[0].localizedNames?.["en-US"]).toBe("Any Wood");
});
