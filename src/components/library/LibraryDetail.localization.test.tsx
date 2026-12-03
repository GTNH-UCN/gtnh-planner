// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { LibraryDetail } from "./LibraryDetail";

afterEach(() => { cleanup(); setLocale("zh-CN"); });

it("编辑按钮随语言切换，打开表单时保留玩家填写的名称", () => {
  const onEdit = vi.fn();
  setLocale("zh-CN");
  const { container } = render(<LibraryDetail entry={{
    name: "Supply", creator: "Request", when: "", primary: { label: "打开", onClick: vi.fn() }, onEdit,
  }} onClose={vi.fn()} />);
  const edit = () => [...container.querySelectorAll("button")].find(button => ["编辑", "Edit"].includes(button.textContent ?? ""))!;
  expect(edit().textContent).toBe("编辑");
  expect(container.textContent).toContain("Supply");
  expect(container.textContent).toContain("Request");
  act(() => setLocale("en-US"));
  expect(edit().textContent).toBe("Edit");
  fireEvent.click(edit());
  expect(container.querySelector<HTMLInputElement>('input[aria-label="Name"]')?.value).toBe("Supply");
  expect(onEdit).not.toHaveBeenCalled();
});
