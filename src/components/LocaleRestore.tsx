"use client";

import { useEffect } from "react";
import { restoreLocale, setResourceNames } from "@/lib/i18n";
import { useFactoryStore } from "@/store/factory-store";

/** 在应用根部恢复设备语言，并同步数据集的只读展示名。 */
export function LocaleRestore() {
  const dataset = useFactoryStore((state) => state.dataset);
  useEffect(restoreLocale, []);
  useEffect(() => setResourceNames(dataset?.resources ?? []), [dataset]);
  return null;
}
