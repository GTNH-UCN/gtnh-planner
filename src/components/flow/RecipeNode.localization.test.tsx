// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { CircuitChip } from "./RecipeNode";

// 直接展开提示内容，检查 Pool 和卡片共用控件的展示边界。
vi.mock("@/components/nei/MinecraftTooltip", () => ({
  MinecraftTooltip: ({ content, children }: { content?: ReactNode | (() => ReactNode); children: ReactNode }) =>
    <>{children}{typeof content === "function" ? content() : content}</>,
}));

afterEach(() => { cleanup(); setLocale("zh-CN"); });

it("共用电路提示两种分支随语言切换，不改电路设置或原始标识", () => {
  setLocale("zh-CN");
  const circuit = { setting: "11" };
  const view = render(<><CircuitChip circuit={circuit} /><CircuitChip circuit={{}} /></>);
  expect(screen.getByText("不消耗。")).toBeTruthy();
  expect(screen.getByText("无需配置电路。")).toBeTruthy();
  expect(view.container.querySelector('[data-ui-label="Programmed circuit 11"]')).not.toBeNull();
  act(() => setLocale("en-US"));
  expect(screen.getByText("Not consumed.")).toBeTruthy();
  expect(screen.getByText("No circuit setting required.")).toBeTruthy();
  expect(circuit.setting).toBe("11");
});
