import { CHANGELOG } from "@/lib/changelog";
import { CHANGELOG_RECENT } from "./changelog-recent";
import { CHANGELOG_MIDDLE } from "./changelog-middle";
import { CHANGELOG_LEGACY } from "./changelog-legacy";

export const CHANGELOG_TRANSLATIONS = { ...CHANGELOG_RECENT, ...CHANGELOG_MIDDLE, ...CHANGELOG_LEGACY };

/** 保留原始英文历史，以版本和段落顺序对应中文显示文案。 */
export const CHANGELOG_MESSAGES: Record<string, string> = Object.fromEntries(
  CHANGELOG.flatMap((entry) => {
    const translated = CHANGELOG_TRANSLATIONS[entry.version];
    if (!translated) return [];
    const pairs = [[entry.headline, translated.headline],
      ...entry.notes.map((note, index) => [note, translated.notes[index]])];
    if (entry.warning && translated.warning) pairs.push([entry.warning, translated.warning]);
    entry.actions?.forEach((action, index) => {
      const label = translated.actions?.[index];
      if (label) pairs.push([action.label, label]);
    });
    return pairs;
  }),
);
