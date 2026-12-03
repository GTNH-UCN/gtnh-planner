// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { setLocale, tr } from "@/lib/i18n";
import { agoText, inColumnText, TASK_PRIORITY_LABEL, TASK_STATUS_LABEL } from "@/lib/tasks/task-board";
import type { PlanTask } from "@/lib/model/types";
import { taskAgoText, taskColumnShort, taskColumnText } from "./task-copy";

afterEach(() => setLocale("zh-CN"));

it("任务展示翻译状态、优先级及时间，不改领域枚举、未知时间和玩家文字", () => {
  const now = Date.parse("2026-12-03T12:00:00Z");
  const task: PlanTask = { id: "t", title: "My task 待办", status: "doing", order: "a", movedAt: "2026-12-01T12:00:00Z" };
  setLocale("zh-CN");
  expect(taskColumnText(task, now)).toBe("处于进行中状态已2 天");
  expect(taskColumnShort(task, now)).toBe("进行中已2 天");
  expect(tr(TASK_PRIORITY_LABEL.high)).toBe("高");
  expect(taskAgoText(undefined, now)).toBe("");
  expect(taskAgoText("invalid", now)).toBe("");
  expect(taskAgoText("2026-12-03T12:00:00Z", now)).toBe("刚刚");
  expect(taskAgoText("2026-12-03T11:55:00Z", now)).toBe("5 分钟前");
  expect(taskAgoText("2026-12-03T09:00:00Z", now)).toBe("3 小时前");
  expect(taskAgoText("2026-12-01T12:00:00Z", now)).toBe("2 天前");
  expect(taskAgoText("2026-10-04T12:00:00Z", now)).toBe("2 个月前");
  expect(taskColumnText({ ...task, movedAt: undefined }, now)).toBe("处于进行中状态已不足一天");
  expect(taskColumnShort({ ...task, movedAt: "2026-12-02T12:00:00Z" }, now)).toBe("进行中已一天");
  setLocale("en-US");
  expect(taskColumnText(task, now)).toBe("In Doing for 2 days");
  expect(taskAgoText("2026-12-03T11:55:00Z", now)).toBe("5m ago");
  expect(TASK_STATUS_LABEL.doing).toBe("Doing");
  expect(inColumnText(task, now)).toBe("In Doing for 2 days");
  expect(agoText("2026-12-03T11:55:00Z", now)).toBe("5m ago");
  expect(task.title).toBe("My task 待办");
});
