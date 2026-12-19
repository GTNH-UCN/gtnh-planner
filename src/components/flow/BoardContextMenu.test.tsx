// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";

// 交互用例从英文界面开始。
beforeEach(() => setLocale("en-US"));
afterEach(() => setLocale("zh-CN"));
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useFactoryStore } from "@/store/factory-store";
import { readBoardViewSnapshot } from "./board-view";
import { BoardContextMenu } from "./BoardContextMenu";

afterEach(() => cleanup());

const target = { kind: "pane" as const, x: 10, y: 10, flow: { x: 300, y: 200 } };

describe("the empty-board menu", () => {
  it("切换语言后仍将空白处的右键菜单读作画布菜单", () => {
    render(<BoardContextMenu target={target} onClose={vi.fn()} />);
    const menu = screen.getByRole("menu", { name: "Board menu" });
    act(() => setLocale("zh-CN"));
    expect(screen.getByRole("menu", { name: "画布菜单" })).toBe(menu);
    fireEvent.click(screen.getByText("背景"));
    expect(screen.getByRole("menu", { name: "背景菜单" })).toBeTruthy();
  });

  it("offers the annotations and the background, and adds a box where it was opened", () => {
    useFactoryStore.setState((s) => ({
      project: { ...s.project, planMode: true, annotations: [] },
    }));
    const onClose = vi.fn();
    render(<BoardContextMenu target={target} onClose={onClose} />);
    for (const label of ["Add sticky note", "Add box", "Add arrow", "Background"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    fireEvent.click(screen.getByText("Add box"));
    const box = useFactoryStore.getState().project.annotations?.at(-1);
    expect(box).toMatchObject({ kind: "box", position: { x: 300, y: 200 } });
    expect(onClose).toHaveBeenCalled();
  });

  it("Background lists the papers and the patterns and sets the board's view", () => {
    render(<BoardContextMenu target={target} onClose={() => {}} />);
    fireEvent.click(screen.getByText("Background"));
    fireEvent.click(screen.getByText("Blueprint"));
    expect(readBoardViewSnapshot().canvasTheme).toBe("blueprint");
  });
});
