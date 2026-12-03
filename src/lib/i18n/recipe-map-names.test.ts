// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { resourceName, setLocale } from "./index";
import { recipeMapDisplayName } from "./recipe-map-names";

afterEach(() => setLocale("zh-CN"));

it.each([
  ["Bending Machine", "卷板机"],
  ["Large Chemical Reactor", "大型化学反应釜"],
  ["gg.recipe.precise_assembler", "精密组装机"],
  ["tst.recipe.MiracleTopRecipeMap.name", "奇迹顶点"],
])(
  "shows the verified map name and retains its canonical English identifier: %s",
  (id, translated) => {
    setLocale("zh-CN");
    expect(recipeMapDisplayName(id)).toBe(translated);
    setLocale("en-US");
    expect(recipeMapDisplayName(id)).toBe(id);
  },
);

it("preserves synthesized names and unknown identifiers without translating item names", () => {
  setLocale("zh-CN");
  expect(recipeMapDisplayName("Auto Workbench")).toBe("自动工作台");
  expect(recipeMapDisplayName("__proto__")).toBe("__proto__");
  expect(recipeMapDisplayName("constructor")).toBe("constructor");
  expect(recipeMapDisplayName("new.recipe.unknown")).toBe("new.recipe.unknown");
  expect(resourceName({ id: "test:item", displayName: "Bending Machine" })).toBe("Bending Machine");
  setLocale("en-US");
  expect(recipeMapDisplayName("Auto Workbench")).toBe("Auto Workbench");
  expect(recipeMapDisplayName("new.recipe.unknown")).toBe("new.recipe.unknown");
});
