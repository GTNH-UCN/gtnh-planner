// @vitest-environment jsdom

import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import {
  loadTextureIconPath,
  selectItemTextures,
  setTextureDataset,
  useTextureIconPath,
} from "./texture-pack";

it("restores original images on failure and ignores a map that arrives after switching back", async () => {
  const baselineChecksum = "a".repeat(64);
  const revision = "b".repeat(64);
  const baselineId = "local-2.9.2";
  const original = "icon-0123456789abcdef.png";
  const failed = "icon-ff23456789abcdef.png";
  const replacement = `item-${"c".repeat(64)}.png`;
  const broken = `item-${"d".repeat(64)}.png`;
  const originalPath = (basename: string) =>
    `/datasets/gtnh/${baselineId}/textures/icons/${basename}`;
  const manifest = {
    schemaVersion: 1,
    baselineId,
    baselineChecksum,
    legacyId: "local-2.9.2-personal-v1",
    revision,
  };
  let serveMap!: (response: Response) => void;
  const delayedMap = new Promise<Response>((resolve) => {
    serveMap = resolve;
  });
  const fetch = vi.fn((url: string) =>
    url.endsWith("manifest.json") ? Promise.resolve(Response.json(manifest)) : delayedMap,
  );
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal(
    "Image",
    class {
      onload?: () => void;
      onerror?: () => void;
      naturalWidth = 256;
      set src(url: string) {
        queueMicrotask(() => (url.endsWith(broken) ? this.onerror?.() : this.onload?.()));
      }
    },
  );

  const { result, unmount } = renderHook(() => useTextureIconPath(originalPath(original)));
  try {
    act(() => setTextureDataset({ id: baselineId, checksumSha256: baselineChecksum }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    act(() => selectItemTextures("modernity"));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(result.current).toBe(originalPath(original));
    act(() => selectItemTextures("original"));
    await act(async () => serveMap(Response.json({ [original]: replacement, [failed]: broken })));
    expect(result.current).toBe(originalPath(original));

    act(() => selectItemTextures("modernity"));
    await waitFor(() =>
      expect(result.current).toBe(`/datasets/gtnh/texture-packs/${revision}/images/${replacement}`),
    );
    expect(await loadTextureIconPath(originalPath(failed))).toBe(originalPath(failed));
    expect(await loadTextureIconPath(originalPath("icon-0000000000000000.png"))).toBe(
      originalPath("icon-0000000000000000.png"),
    );

    act(() => setTextureDataset({ id: baselineId, checksumSha256: "0".repeat(64) }));
    expect(result.current).toBe(originalPath(original));
  } finally {
    unmount();
    selectItemTextures("original");
    setTextureDataset(undefined);
    vi.unstubAllGlobals();
  }
});
