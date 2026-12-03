// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setLocale, trf } from "@/lib/i18n";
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

it("已打开的删除确认随语言切换，保留玩家计划名且不触发删除", () => {
  const onDelete = vi.fn();
  setLocale("en-US");
  const { container } = render(<LibraryDetail entry={{
    name: "Supply", when: "", primary: { label: "Open", onClick: vi.fn() },
    keys: [{ label: "Delete this design", icon: "delete", onClick: onDelete,
      confirm: () => trf`Delete "${"Supply"}" from Plans? This cannot be undone.`,
    }],
  }} onClose={vi.fn()} />);
  fireEvent.click(container.querySelector('button[aria-label="Delete this design"]')!);
  expect(container.textContent).toContain('Delete "Supply" from Plans? This cannot be undone.');
  act(() => setLocale("zh-CN"));
  expect(container.textContent).toContain('从计划库中删除“Supply”？此操作无法撤销。');
  act(() => setLocale("en-US"));
  expect(container.textContent).toContain('Delete "Supply" from Plans? This cannot be undone.');
  expect(onDelete).not.toHaveBeenCalled();
});
