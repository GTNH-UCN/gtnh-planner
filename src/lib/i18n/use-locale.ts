"use client";

import { useSyncExternalStore } from "react";
import { getLocaleSnapshot, getServerLocaleSnapshot, subscribeLocale } from "./index";

/** 订阅界面语言和显示名变化，不触发工程编辑或重新求解。 */
export function useLocale() {
  return useSyncExternalStore(subscribeLocale, getLocaleSnapshot, getServerLocaleSnapshot).locale;
}

/** 用于翻译结果的 memo 依赖，同时响应语言和资源展示元数据变化。 */
export function useLocaleRevision(): number {
  return useSyncExternalStore(subscribeLocale, getLocaleSnapshot, getServerLocaleSnapshot).revision;
}
