import { tr, trf } from "@/lib/i18n";
import type { PlanTask } from "@/lib/model/types";
import { agoText, inColumnDays, TASK_STATUS_LABEL } from "@/lib/tasks/task-board";

/** 任务时间只在展示边界翻译，状态标识与持久化数据保持原样。 */
function daysText(days: number): string {
  return days < 1 ? tr("under a day") : days === 1 ? tr("1 day") : trf`${days} days`;
}

export function taskColumnText(task: PlanTask, now = Date.now()): string {
  return trf`In ${tr(TASK_STATUS_LABEL[task.status])} for ${daysText(inColumnDays(task, now))}`;
}

export function taskColumnShort(task: PlanTask, now = Date.now()): string {
  return trf`In ${tr(TASK_STATUS_LABEL[task.status])} ${daysText(inColumnDays(task, now))}`;
}

export function taskAgoText(iso: string | undefined, now = Date.now()): string {
  const source = agoText(iso, now);
  const match = /^(\d+)(mo|m|h|d) ago$/.exec(source);
  if (!match) return tr(source);
  const n = match[1];
  switch (match[2]) {
    case "m": return trf`${n}m ago`;
    case "h": return trf`${n}h ago`;
    case "d": return trf`${n}d ago`;
    case "mo": return trf`${n}mo ago`;
  }
  return source;
}
