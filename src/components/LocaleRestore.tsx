"use client";

import { useEffect } from "react";
import { restoreLocale, setResourceNames } from "@/lib/i18n";
import { useFactoryStore } from "@/store/factory-store";

/** 在应用根部恢复设备语言，并同步数据集的只读展示名。 */
export function LocaleRestore() {
  const dataset = useFactoryStore((state) => state.dataset);
  const recipes = useFactoryStore((state) => state.project.recipes);
  useEffect(restoreLocale, []);
  useEffect(() => {
    const ports = recipes.flatMap((recipe) => [...recipe.inputs, ...recipe.outputs]);
    setResourceNames([
      ...(dataset?.resourceIndex ?? []),
      ...(dataset?.resources ?? []),
      ...ports.flatMap((resource) => [resource, ...(resource.alternatives ?? [])]),
    ]);
  }, [dataset, recipes]);
  return null;
}
