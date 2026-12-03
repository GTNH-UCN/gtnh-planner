// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";
import { layoutRatioLabels } from "./ratio-label-layout";

afterEach(() => setLocale("zh-CN"));

it("长短双向连线在两种语言下标明输入输出且不改比例数据", () => {
  const wires = [80, 400].map(length => ({ id: String(length), points: [{ x: 0, y: 0 }, { x: length, y: 0 }], input: "25%", output: "50%" }));
  const before = structuredClone(wires);
  setLocale("zh-CN");
  expect(layoutRatioLabels(wires).get("80")?.map(label => label.text)).toEqual(["输出 50%\n输入 25%"]);
  expect(layoutRatioLabels(wires).get("400")?.map(label => label.text)).toEqual(["输出 50%", "输入 25%"]);
  setLocale("en-US");
  expect(layoutRatioLabels(wires).get("80")?.map(label => label.text)).toEqual(["Out 50%\nIn 25%"]);
  expect(layoutRatioLabels(wires).get("400")?.map(label => label.text)).toEqual(["Out 50%", "In 25%"]);
  expect(wires).toEqual(before);
});
