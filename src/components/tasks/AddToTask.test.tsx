// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { AddToTaskMenu, openAddToTask } from "./AddToTask";
import { taskBoardChoices, taskChoices, type TaskBoardChoice } from "@/lib/tasks/make-task";

vi.mock("@/lib/tasks/make-task", () => ({
  taskBoardChoices: vi.fn(), taskChoices: vi.fn(async () => []), addCardsToTask: vi.fn(),
}));

afterEach(() => {
  const menu = document.querySelector('[role="menu"]');
  if (menu) fireEvent.keyDown(menu, { key: "Escape" });
  cleanup();
  vi.clearAllMocks();
  setLocale("zh-CN");
});

it("任务计数随语言重绘，保留玩家名称且不重新查询任务板", async () => {
  const boards: TaskBoardChoice[] = [
    { id: "empty", name: "Supply", tasks: 0 },
    { id: "one", name: "我的机器", tasks: 1 },
    { id: "many", name: "Request", tasks: 3 },
  ];
  vi.mocked(taskBoardChoices).mockResolvedValue(boards);
  setLocale("zh-CN");
  const { container } = render(<AddToTaskMenu />);
  await act(async () => {
    await openAddToTask([{ nodeId: "card", name: "Player machine", count: 2 }], { left: 0, top: 0, bottom: 0 });
  });
  const rows = () => [...document.querySelectorAll('[role="menuitem"]')];
  expect(rows().slice(0, 3).map(row => row.querySelector(".mm-label")?.textContent))
    .toEqual(["Supply", "我的机器", "Request"]);
  expect(rows().slice(0, 3).map(row => row.querySelector(".mm-detail")?.textContent ?? ""))
    .toEqual(["", "1 个任务", "3 个任务"]);
  act(() => setLocale("en-US"));
  expect(rows().slice(0, 3).map(row => row.querySelector(".mm-detail")?.textContent ?? ""))
    .toEqual(["", "1 task", "3 tasks"]);
  expect(taskBoardChoices).toHaveBeenCalledOnce();
  await act(async () => fireEvent.click(rows()[2]!));
  expect(taskChoices).toHaveBeenCalledWith("many");
  expect(container.textContent).toBe("");
});
