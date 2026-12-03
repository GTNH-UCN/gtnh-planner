import { describe, expect, it } from "vitest";
import { CHANGELOG } from "@/lib/changelog";
import { CHANGELOG_MESSAGES, CHANGELOG_TRANSLATIONS } from "./changelog-messages";

describe("历史更新记录的中文覆盖", () => {
  it("每个版本保留相同数量和顺序的段落、警告与链接", () => {
    expect(Object.keys(CHANGELOG_TRANSLATIONS).sort()).toEqual(CHANGELOG.map((entry) => entry.version).sort());
    for (const entry of CHANGELOG) {
      const translated = CHANGELOG_TRANSLATIONS[entry.version];
      expect(translated.notes, entry.version).toHaveLength(entry.notes.length);
      expect(Boolean(translated.warning), entry.version).toBe(Boolean(entry.warning));
      expect(translated.actions?.length ?? 0, entry.version).toBe(entry.actions?.length ?? 0);
    }
  });
  it("所有面向玩家的历史文案都有非空中文译文", () => {
    for (const entry of CHANGELOG) {
      const sources = [entry.headline, ...entry.notes, ...(entry.warning ? [entry.warning] : []), ...(entry.actions ?? []).map((action) => action.label)];
      for (const source of sources) {
        expect(CHANGELOG_MESSAGES[source], `${entry.version}: ${source}`).toMatch(/\p{Script=Han}/u);
      }
    }
  });
});
