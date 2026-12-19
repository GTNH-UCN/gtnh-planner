import { getLocale } from "@/lib/i18n";
import { powerLabel } from "@/lib/i18n/power-label";
import { searchPowerSources, type PowerSearchHit } from "@/lib/power/power-search";
import { POWER_SOURCES } from "@/lib/power/registry";

/** 两种选择器都接受当前显示名，原有英文和燃料匹配仍携带各自的放置设置。 */
export function searchPowerPicker(query: string): PowerSearchHit[] {
  const hits = searchPowerSources(query);
  const needle = query.trim().toLowerCase();
  if (!needle || getLocale() === "en-US") return hits;
  const found = new Set(hits.map((hit) => hit.source));
  const localized = POWER_SOURCES
    .filter((source) => !found.has(source) && powerLabel(source.name).toLowerCase().includes(needle))
    .map((source) => ({ source }));
  return [...localized, ...hits];
}
