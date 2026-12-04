import { CHANGELOG_MESSAGES } from "./changelog-messages";
import { messages, type MessageKey } from "./messages";
import { RAW_MESSAGES } from "./raw-messages";
import { FLOW_EXTRA_MESSAGES } from "./flow-extra-messages";
import { FLOW_MESSAGES } from "./flow-messages";
import { POWER_MESSAGES } from "./power-messages";
import { CONTROL_MESSAGES } from "./control-messages";
import { TOUR_MESSAGES } from "./tour-messages";
import { UI_MESSAGES } from "./ui-messages";
import { NOTICE_MESSAGES } from "./notice-messages";
import { translatedError } from "./error-messages";
import { diagnosticMessage } from "./diagnostic-messages";
import { resourceLabel as originalResourceLabel } from "@/lib/model/resources";
import { stripMinecraftFormatting } from "@/lib/minecraft-formatting";

export type Locale = "zh-CN" | "en-US";
export const LOCALE_STORAGE_KEY = "gtnh-planner.locale.v1";
let locale: Locale = "zh-CN";
const serverSnapshot = { locale: "zh-CN" as Locale, revision: 0 };
let snapshot = serverSnapshot;
export function getLocaleSnapshot(): { locale: Locale; revision: number } {
  return typeof window === "undefined" ? serverSnapshot : snapshot;
}
export function getServerLocaleSnapshot(): { locale: Locale; revision: number } { return serverSnapshot; }
function publishLocale(): void {
  snapshot = { locale, revision: snapshot.revision + 1 };
  listeners.forEach((listener) => listener());
}
const listeners = new Set<() => void>();

/** 界面语言仅属于当前设备，不写入工程或求解输入。 */
export function getLocale(): Locale {
  return typeof window === "undefined" ? "zh-CN" : locale;
}

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setLocale(next: Locale): void {
  if (next !== "zh-CN" && next !== "en-US") return;
  locale = next;
  if (typeof document !== "undefined") document.documentElement.lang = next;
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
  } catch {
    // 禁用存储时仍在当前页面应用语言。
  }
  publishLocale();
}

/** 首次 hydration 后恢复偏好，服务端与首次客户端快照均为简体中文。 */
export function restoreLocale(): void {
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === "en-US" || saved === "zh-CN") setLocale(saved);
  } catch {
    // 存储不可用时使用默认语言。
  }
}

interface UiResourceName {
  id: string;
  kind?: string;
  displayName?: string;
  localizedNames?: Partial<Record<Locale, string>>;
}
let resourceNames = new Map<string, UiResourceName>();

/** 只缓存展示元数据，不修改资源身份或工程中的配方。 */
export function setResourceNames(resources: readonly UiResourceName[]): void {
  if (typeof window === "undefined") return;
  resourceNames = new Map();
  for (const resource of resources) {
    const key = `${resource.kind ?? ""}:${resource.id}`;
    const previous = resourceNames.get(key);
    resourceNames.set(key, {
      ...previous,
      ...resource,
      displayName: resource.displayName ?? previous?.displayName,
      localizedNames: { ...previous?.localizedNames, ...resource.localizedNames },
    });
  }
  publishLocale();
}

/** 未知外部错误可能与对象原型属性同名，词库只读取自身的字符串项。 */
function ownMessage(dictionary: Record<string, string>, source: string): string | undefined {
  return Object.hasOwn(dictionary, source) ? dictionary[source] : undefined;
}

/** 翻译应用自己的固定文案；资源、计划名称和玩家输入不得传入此函数。 */
export function tr(source: string): string {
  if (getLocale() === "en-US") return source;
  return ownMessage(messages, source) ?? ownMessage(UI_MESSAGES, source) ?? ownMessage(NOTICE_MESSAGES, source) ?? ownMessage(TOUR_MESSAGES, source) ?? ownMessage(CONTROL_MESSAGES, source) ?? ownMessage(POWER_MESSAGES, source) ?? ownMessage(FLOW_MESSAGES, source) ?? ownMessage(FLOW_EXTRA_MESSAGES, source) ?? ownMessage(RAW_MESSAGES, source) ?? ownMessage(CHANGELOG_MESSAGES, source) ?? diagnosticMessage(source) ?? translatedError(source) ?? source;
}

/** 模板内容是固定文案，插值是不可翻译的玩家内容或数值。 */
export function trf(parts: TemplateStringsArray, ...values: unknown[]): string {
  const key = parts.reduce((out, part, index) => out + part + (index < values.length ? `{${index}}` : ""), "");
  return tr(key).replace(/\{(\d+)\}/g, (_whole, index: string) => String(values[Number(index)]));
}

/** 参数按原样插入，避免将玩家输入误当作文案翻译。 */
export function msg(key: MessageKey, values: Record<string, string | number> = {}): string {
  return tr(key).replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
}

export function resourceName(resource: UiResourceName | (Omit<UiResourceName, "id"> & { resourceId: string }) | undefined): string {
  if (!resource) return "";
  const id = "resourceId" in resource ? resource.resourceId : resource.id;
  const metadata = resourceNames.get(`${resource.kind ?? ""}:${id}`);
  return stripMinecraftFormatting(resource.localizedNames?.[getLocale()] ?? metadata?.localizedNames?.[getLocale()] ?? metadata?.displayName ?? resource.displayName ?? id);
}

/** 仅用于 UI；模型内部的资源匹配继续使用原始名称。 */
export function displayResourceLabel(resource: Parameters<typeof originalResourceLabel>[0] & { kind?: string; localizedNames?: Partial<Record<Locale, string>> }): string {
  return originalResourceLabel({ ...resource, displayName: resourceName(resource) });
}

/** 控件自动导览使用原始文案标识；从不用于改写玩家数据。 */
const sourcePhrases = new Map<string, string[]>();
for (const [source, translated] of Object.entries({ ...UI_MESSAGES, ...NOTICE_MESSAGES, ...TOUR_MESSAGES, ...CONTROL_MESSAGES, ...POWER_MESSAGES, ...FLOW_MESSAGES, ...FLOW_EXTRA_MESSAGES, ...RAW_MESSAGES, ...CHANGELOG_MESSAGES, ...messages })) {
  const sources = sourcePhrases.get(translated) ?? [];
  sources.push(source);
  sourcePhrases.set(translated, sources);
}
export function sourcePhrase(display: string): string {
  return sourcePhrases.get(display)?.[0] ?? display;
}

/** 同义译文可能对应多个固定按钮，导览按原始词匹配所有候选。 */
export function matchesSourcePhrase(display: string, pattern: RegExp): boolean {
  return [display, ...(sourcePhrases.get(display) ?? [])].some((source) => pattern.test(source));
}

// 应用合成的机器/配方图名称；只在机器展示边界使用，绝不翻译导出的物品名。
const SYNTHESIZED_MACHINE_NAMES: Record<string, string> = {
  "Furnace": "熔炉",
  "Electric Furnace": "电炉",
  "Auto Workbench": "自动工作台",
  "Crafting Table": "工作台",
  "Shaped Crafting": "有序合成",
  "Shapeless Crafting": "无序合成",
  "Crop Manager": "作物管理机",
  "Industrial Farm": "工业农场",
  "Magic Apiary": "魔法蜂箱",
  "Alveary": "大型蜂房",
  "Industrial Apiary": "工业蜂箱",
  "Mega Apiary": "巨型蜂箱",
  "Fluid Tank": "流体储罐",
  "Tank": "储罐",
};

export function machineName(recipe: { machineType: string; machineDisplayName?: string; label?: string }): string {
  const name = getLocale() === "zh-CN" || /:/.test(recipe.machineType) || /^[a-z0-9_.-]+$/.test(recipe.machineType)
    ? (recipe.machineDisplayName ?? recipe.label ?? recipe.machineType)
    : recipe.machineType;
  return getLocale() === "zh-CN" && Object.hasOwn(SYNTHESIZED_MACHINE_NAMES, name)
    ? SYNTHESIZED_MACHINE_NAMES[name]
    : name;
}

/** 展示抽屉资源与角色；不改写模型中的资源匹配名。 */
export function displayStorageName(storage: { resourceId: string; kind?: string; displayName?: string }, role: string | undefined): string {
  const name = resourceName(storage);
  if (!role || role === "idle") return name;
  return getLocale() === "en-US" ? `${name} (${role})` : `${name}（${tr(role)}）`;
}
