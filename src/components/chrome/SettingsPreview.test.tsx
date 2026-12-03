// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";
import { SettingsPreview } from "./SettingsPreview";

afterEach(() => { cleanup(); setLocale("zh-CN"); });

it("鼠标操作预览随语言切换", () => {
  setLocale("zh-CN");
  const { container } = render(<SettingsPreview section="Controls" names sizeIndex={2} soundIndex={2} />);
  expect(container.textContent).toContain("选择、拖动和连线");
  expect(container.textContent).toContain("菜单、退回上一个选项");
  expect(container.textContent).toContain("平移；指向速率时清除速率");
  act(() => setLocale("en-US"));
  expect(container.textContent).toContain("Select, drag, wire");
  expect(container.textContent).toContain("Menus, go back a choice");
  expect(container.textContent).toContain("Pan; over a rate, clear it");
});
