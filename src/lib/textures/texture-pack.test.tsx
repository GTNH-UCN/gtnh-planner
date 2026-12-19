// @vitest-environment jsdom

import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { getPowerMachineIcon, pendingPowerMachineIcons } from "@/lib/power/planner-data";
import {
  getTextureRevision,
  loadTextureIconPath,
  markTextureImageFailed,
  originalTextureUrl,
  prepareTextureCapture,
  selectItemTextures,
  setTextureDataset,
  useTextureIconPath,
} from "./texture-pack";

it("恢复图纸时仅等待电力机器的目录映射，目录加载失败后可恢复原图", async () => {
  const turbine = getPowerMachineIcon("steam-turbine")!.iconPath!;
  const current = "/datasets/gtnh/local-2.9.2/textures/icons/icon-0123456789abcdef.png";
  const custom = "/datasets/gtnh/custom/textures/rendered/turbine.png";
  setTextureDataset(undefined, pendingPowerMachineIcons);
  const { result, unmount } = renderHook(() => [
    useTextureIconPath(turbine),
    useTextureIconPath(turbine, false),
    useTextureIconPath(current),
    useTextureIconPath(custom),
  ]);
  try {
    expect(result.current).toEqual([undefined, undefined, current, custom]);
    expect(originalTextureUrl(turbine)).toBeUndefined();
    expect(await loadTextureIconPath(turbine)).toBeUndefined();
    act(() => setTextureDataset(undefined));
    expect(result.current).toEqual([turbine, turbine, current, custom]);
  } finally {
    unmount();
    setTextureDataset(undefined);
  }
});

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
  let serveLegacy!: (response: Response) => void;
  const delayedLegacy = new Promise<Response>((resolve) => {
    serveLegacy = resolve;
  });
  const extraEntries = Array.from(
    { length: 4100 },
    (_, index) =>
      [
        `icon-${(index + 10).toString(16).padStart(16, "0")}.png`,
        `item-${(index + 10).toString(16).padStart(64, "0")}.png`,
      ] as const,
  );
  const imageRequests = vi.fn();
  const fetch = vi.fn((url: string) =>
    url.endsWith("manifest.json")
      ? Promise.resolve(Response.json(manifest))
      : url.endsWith("legacy.json")
        ? delayedLegacy
        : delayedMap,
  );
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal(
    "Image",
    class {
      onload?: () => void;
      onerror?: () => void;
      naturalWidth = 256;
      set src(url: string) {
        imageRequests(url);
        queueMicrotask(() => (url.endsWith(broken) ? this.onerror?.() : this.onload?.()));
      }
    },
  );

  const { result, unmount } = renderHook(() => useTextureIconPath(originalPath(original)));
  const powerPath = getPowerMachineIcon("steam-turbine")!.iconPath!;
  act(() => setTextureDataset(undefined, pendingPowerMachineIcons));
  const power = renderHook(() => useTextureIconPath(powerPath));
  try {
    expect(power.result.current).toBeUndefined();
    act(() => setTextureDataset(
      { id: baselineId, checksumSha256: baselineChecksum },
      { [powerPath]: originalPath(original) },
    ));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(power.result.current).toBe(originalPath(original)));
    expect(await loadTextureIconPath(powerPath)).toBe(originalPath(original));
    act(() => selectItemTextures("modernity"));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(result.current).toBe(originalPath(original));
    act(() => selectItemTextures("original"));
    await act(async () =>
      serveMap(
        Response.json({
          [original]: replacement,
          [failed]: broken,
          ...Object.fromEntries(extraEntries),
        }),
      ),
    );
    expect(result.current).toBe(originalPath(original));

    act(() => selectItemTextures("modernity"));
    await waitFor(() =>
      expect(result.current).toBe(`/datasets/gtnh/texture-packs/${revision}/images/${replacement}`),
    );
    expect(power.result.current).toBe(result.current);
    expect(await loadTextureIconPath(powerPath)).toBe(result.current);
    const firstActivation = getTextureRevision();
    act(() => selectItemTextures("original"));
    act(() => selectItemTextures("modernity"));
    await waitFor(() => expect(result.current?.endsWith(replacement)).toBe(true));
    expect(getTextureRevision()).not.toBe(firstActivation);
    const beforeImageFailure = getTextureRevision();
    act(() => markTextureImageFailed(result.current!));
    expect(result.current).toBe(originalPath(original));
    expect(power.result.current).toBe(originalPath(original));
    expect(getTextureRevision()).not.toBe(beforeImageFailure);
    expect(await loadTextureIconPath(originalPath(failed))).toBe(originalPath(failed));
    expect(await loadTextureIconPath(originalPath("icon-0000000000000000.png"))).toBe(
      originalPath("icon-0000000000000000.png"),
    );

    // 一次截图可能同时挂载超过缓存上限的候选，完成后淘汰最早的无订阅图片。
    await Promise.all(extraEntries.map(([from]) => loadTextureIconPath(originalPath(from))));
    imageRequests.mockClear();
    await loadTextureIconPath(originalPath(extraEntries.at(-1)![0]));
    expect(imageRequests).not.toHaveBeenCalled();
    await loadTextureIconPath(originalPath(extraEntries[0][0]));
    expect(imageRequests).toHaveBeenCalledTimes(1);

    const oldStandalonePath = `/datasets/gtnh/${manifest.legacyId}/textures/icons/${replacement}`;
    act(() => selectItemTextures("original"));
    const oldBoard = document.createElement("div");
    const oldImage = document.createElement("img");
    // 旧液体封面的图片只有 src，不带 Modernity 的物品标记。
    oldImage.setAttribute("src", oldStandalonePath);
    Object.defineProperty(oldImage, "complete", { value: false });
    const observeImage = vi.spyOn(oldImage, "addEventListener");
    oldBoard.append(oldImage);
    const beforeLegacy = getTextureRevision();
    const capture = prepareTextureCapture(oldBoard);
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(expect.stringContaining("legacy.json"), expect.anything()),
    );
    await act(async () =>
      serveLegacy(Response.json([[replacement, "item", "test:ingot", "", original, null]])),
    );
    await waitFor(() => expect(observeImage).toHaveBeenCalledWith("load", expect.any(Function)));
    oldImage.dispatchEvent(new Event("load"));
    expect(await capture).not.toBe(beforeLegacy);

    act(() => setTextureDataset({ id: baselineId, checksumSha256: "0".repeat(64) }));
    expect(result.current).toBe(originalPath(original));
    expect(power.result.current).toBe(powerPath);
    act(() => setTextureDataset({ id: manifest.legacyId, checksumSha256: "0".repeat(64) }));
    const old = renderHook(() => useTextureIconPath(oldStandalonePath));
    expect(old.result.current).toBe(oldStandalonePath);
    old.unmount();
  } finally {
    unmount();
    power.unmount();
    selectItemTextures("original");
    setTextureDataset(undefined);
    vi.unstubAllGlobals();
  }
});
