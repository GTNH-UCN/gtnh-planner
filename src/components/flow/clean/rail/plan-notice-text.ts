import { getLocale, tr, trf } from "@/lib/i18n";

/** 转换报告保留原文；仅在展示时识别转换器生成的固定数量句式。 */
export function planNoticeText(source: string): string {
  if (getLocale() === "en-US") return source;
  let match = /^(\d+) cards? set to up to (?:its count|their counts)\.$/.exec(source);
  if (match) return trf`${match[1]} cards set to up to their counts.`;
  match = /^(\d+) rates? set from (?:a target|targets)\.$/.exec(source);
  if (match) return trf`${match[1]} rates set from targets.`;
  match = /^(\d+) drawer rates? set to Ignore\.$/.exec(source);
  if (match) return trf`${match[1]} drawer rates set to Ignore.`;
  match = /^(\d+) cell wires? now go(?:es)? through (?:a fluid tank|fluid tanks)\.$/.exec(source);
  if (match) return trf`${match[1]} cell wires now go through fluid tanks.`;
  if (source.startsWith("Dropped: ") && source.endsWith(".")) {
    const parts = source.slice(9, -1).split(", ").map((part) => {
      const buffer = /^(\d+) ratio buffers?$/.exec(part);
      if (buffer) return trf`${buffer[1]} ratio buffers`;
      const target = /^(\d+) targets? no card makes$/.exec(part);
      return target ? trf`${target[1]} targets no card makes` : part;
    });
    return trf`Dropped: ${parts.join("、")}.`;
  }
  return tr(source);
}
