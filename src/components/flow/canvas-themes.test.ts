import { parseURLs } from "html-to-image/lib/embed-resources";
import { expect, it } from "vitest";
import { getCanvasTheme } from "./canvas-themes";

it.each(["charcoal", "parchment"] as const)("截图不会把 %s 纸纹的 SVG 滤镜当作外部图片", (id) => {
  const paper = getCanvasTheme(id);
  expect(parseURLs(paper.texture!)).toEqual([]);
  for (const grain of paper.grain!) {
    expect(decodeURIComponent(grain.uri)).toMatch(/filter='url\(#[nm]\)'/);
  }
});
