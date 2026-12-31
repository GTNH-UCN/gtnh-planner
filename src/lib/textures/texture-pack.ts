"use client";

import { BASE_PATH, textureUrl } from "@/lib/base-path";
import { useCallback, useSyncExternalStore } from "react";
import {
  decodeForward,
  decodeLegacy,
  decodeManifest,
  matchesBaseline,
  modernIconPath,
  type LegacyTexturePack,
  type Manifest,
} from "./texture-index";
import { pendingAppearance } from "./portal-appearance";
import type { DatasetVersion } from "@/lib/datasets/types";
import {
  LEGACY_TEXTURE_DATASET_ID,
  legacyTextureBasename,
  resolveLegacyTextureIcon,
} from "@/lib/import-export/legacy-plan-icons";

export type { LegacyTexturePack } from "./texture-index";

const ROOT = `${BASE_PATH}/datasets/gtnh/texture-packs`;
const IMAGE_CACHE_LIMIT = 4096;
const IMAGE_TIMEOUT_MS = 8000;

type Phase = "checking" | "unavailable" | "original" | "loading" | "modernity" | "failed";
type Snapshot = { phase: Phase; revision: string; epoch: number };
const initial: Snapshot = { phase: "checking", revision: "original", epoch: 0 };
let snapshot = initial;
let dataset: Pick<DatasetVersion, "id" | "checksumSha256"> | undefined;
let powerIconPaths: Readonly<Record<string, string | null>> | undefined;
let activeManifest: Manifest | undefined;
let forward: ReadonlyMap<string, string> | undefined;
let activeLoad: Promise<void> | undefined;
let discovery: Promise<Manifest | undefined> | undefined;
let legacyLoad: { revision: string; promise: Promise<LegacyTexturePack> } | undefined;
let generation = 0;
let choice = false;
const listeners = new Set<() => void>();
const skipSubscription = () => () => {};

function publish(phase: Phase, revision = "original") {
  if (phase === snapshot.phase && revision === snapshot.revision) return;
  advanceSnapshot(phase, revision);
}

function advanceSnapshot(phase: Phase, revision: string) {
  snapshot = { phase, revision, epoch: snapshot.epoch + 1 };
  for (const listener of listeners) listener();
}

async function readJson(url: string, optional = false): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (optional && response.status === 404) return undefined;
  if (!response.ok) throw new Error(`Texture pack request failed (${response.status}).`);
  return response.json();
}

function discover() {
  discovery ??= readJson(`${ROOT}/manifest.json`, true)
    .then((raw) => (raw === undefined ? undefined : decodeManifest(raw)))
    .catch((error: unknown) => {
      discovery = undefined;
      throw error;
    });
  return discovery;
}

let forwardLoad: { revision: string; promise: Promise<ReadonlyMap<string, string>> } | undefined;

function readForward(manifest: Manifest) {
  if (forwardLoad?.revision === manifest.revision) return forwardLoad.promise;
  const promise = readJson(`${ROOT}/${manifest.revision}/forward.json`)
    .then(decodeForward)
    .catch((error: unknown) => {
      if (forwardLoad?.promise === promise) forwardLoad = undefined;
      throw error;
    });
  forwardLoad = { revision: manifest.revision, promise };
  return promise;
}

function update() {
  const current = ++generation;
  activeManifest = undefined;
  forward = undefined;
  // 目录更新或加载失败都要立即刷新电力图标，即使上次的增量包仍在加载。
  if (!dataset || !choice) {
    activeLoad = undefined;
    // 原版不需要探测增量图包。旧图纸仅在命中历史路径时加载兼容索引。
    advanceSnapshot(dataset ? "original" : "checking", "original");
    return;
  }
  advanceSnapshot("loading", `loading:${current}`);
  activeLoad = (async () => {
    try {
      const manifest = await discover();
      if (current !== generation) return;
      if (!manifest || !matchesBaseline(manifest, dataset)) {
        publish("unavailable");
        return;
      }
      activeManifest = manifest;
      const result = await readForward(manifest);
      if (current !== generation) return;
      forward = result;
      publish("modernity", manifest.revision);
    } catch (error) {
      if (current !== generation) return;
      console.warn("Could not load the texture pack.", error);
      publish("failed");
    }
  })();
}

/** 只有活动主包与图包来源相同才启用材质。切换代次会废弃迟到结果。 */
export function setTextureDataset(version: typeof dataset, paths?: typeof powerIconPaths): void {
  if (
    dataset?.id === version?.id &&
    dataset?.checksumSha256 === version?.checksumSha256 &&
    powerIconPaths === paths
  )
    return;
  dataset = version;
  powerIconPaths = paths;
  update();
  notifyLegacyImages();
}

/** 已核实的账号偏好只控制内存中的显示，不进入设备设置或图纸。 */
export function applyPortalTexture(texture: "vanilla" | "modernity"): void {
  const modernity = texture === "modernity";
  if (modernity === choice && snapshot.phase !== "failed") return;
  choice = modernity;
  update();
}

export function subscribeTextureRevision(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTexturePackStatus(): Phase {
  return useSyncExternalStore(
    subscribeTextureRevision,
    () => snapshot.phase,
    () => initial.phase,
  );
}

/** 选择及映射的代次用于使截图与 Canvas 缓存失效。 */
export function getTextureRevision(): string {
  return `${snapshot.epoch}:${snapshot.revision}`;
}

export function useTextureRevision(): string {
  return useSyncExternalStore(subscribeTextureRevision, getTextureRevision, () => "0:original");
}

function originalPath(path: string): string | undefined {
  if (!path.includes("/textures/rendered/")) return path;
  const mapped = powerIconPaths?.[path];
  return mapped === null ? undefined : mapped ?? path;
}

/** Canvas 首次绘制和材质回退均使用当前数据集的原图。 */
export function originalTextureUrl(path: string): string | undefined {
  const source = originalPath(path);
  return source && textureUrl(source);
}

function modernPath(path: string | undefined): string | undefined {
  if (!path || !forward || !activeManifest) return undefined;
  const replacement = modernIconPath(path, activeManifest, forward);
  return replacement && textureUrl(replacement);
}

type ImageState = {
  ready: boolean;
  pending: Promise<void>;
  listeners: Set<() => void>;
  settled: boolean;
};
const images = new Map<string, ImageState>();
const idleImages = new Set<string>();

function trimIdleImages() {
  for (const url of idleImages) {
    if (images.size <= IMAGE_CACHE_LIMIT) break;
    images.delete(url);
    idleImages.delete(url);
  }
}

function rememberIdleImage(url: string, entry: ImageState) {
  if (!entry.settled || entry.listeners.size > 0) return;
  idleImages.add(url);
  trimIdleImages();
}

function loadImage(url: string): ImageState {
  const cached = images.get(url);
  if (cached) return cached;
  const entry: ImageState = {
    ready: false,
    settled: false,
    listeners: new Set(),
    pending: Promise.resolve(),
  };
  images.set(url, entry);
  trimIdleImages();
  entry.pending = new Promise<void>((resolve) => {
    const image = new Image();
    const timeout = setTimeout(() => settle(false), IMAGE_TIMEOUT_MS);
    function settle(ready: boolean) {
      if (entry.settled) return;
      clearTimeout(timeout);
      image.onload = null;
      image.onerror = null;
      entry.settled = true;
      entry.ready = ready;
      resolve();
      for (const listener of entry.listeners) listener();
      rememberIdleImage(url, entry);
    }
    image.onload = () => settle(image.naturalWidth > 0);
    image.onerror = () => settle(false);
    image.src = url;
  });
  return entry;
}

/** 请求期间及单张材质图失败时继续使用原图，适用于 IMG、CSS 和 Canvas。 */
export function useTextureIconPath(
  path?: string,
  item = true,
  identity?: Parameters<typeof resolveLegacyTextureIcon>[2],
): string | undefined {
  const canUsePack = (item && path?.startsWith("/datasets/gtnh/")) || path?.includes("/textures/rendered/");
  useSyncExternalStore(
    canUsePack ? subscribeTextureRevision : skipSubscription,
    getTextureRevision,
    () => "0:original",
  );
  const legacy = Boolean(legacyTextureBasename(path));
  const subscribeLegacy = useCallback(
    (listener: () => void) => {
      if (!legacy) return () => {};
      legacyImageListeners.add(listener);
      void ensureLegacyImages();
      return () => legacyImageListeners.delete(listener);
    },
    [legacy],
  );
  const pack = useSyncExternalStore(subscribeLegacy, getLoadedLegacyTexturePack, () => undefined);
  // 仍在独立旧个人版运行，或者旧图纸缺少可核实的身份时，已有路径照常显示。
  const canonical =
    legacy && pack ? (resolveLegacyTextureIcon(path, pack, identity)?.path ?? path) : path && originalPath(path);
  const target = item ? modernPath(canonical) : undefined;
  const subscribeImage = useCallback(
    (listener: () => void) => {
      if (!target) return () => {};
      const entry = loadImage(target);
      entry.listeners.add(listener);
      idleImages.delete(target);
      return () => {
        entry.listeners.delete(listener);
        rememberIdleImage(target, entry);
      };
    },
    [target],
  );
  const ready = useSyncExternalStore(
    subscribeImage,
    () => Boolean(target && images.get(target)?.ready),
    () => false,
  );
  return ready ? target : canonical && textureUrl(canonical);
}

export async function loadTextureIconPath(path: string): Promise<string | undefined> {
  const source = originalPath(path);
  if (!source) return undefined;
  const target = modernPath(source);
  if (!target) return textureUrl(source);
  const entry = loadImage(target);
  await entry.pending;
  return entry.ready && modernPath(originalPath(path)) === target ? target : originalTextureUrl(path);
}

export function markTextureImageFailed(path: string): void {
  const entry = images.get(path);
  if (!entry?.ready) return;
  entry.ready = false;
  for (const listener of entry.listeners) listener();
  if (snapshot.phase === "modernity" && path.startsWith(`${ROOT}/${snapshot.revision}/images/`)) {
    // 预载成功后仍可能加载失败，正在进行的截图应等原图回退后重拍。
    advanceSnapshot(snapshot.phase, snapshot.revision);
  }
}

/** 截图只等待本次实际显示的材质图，失败或超时会使用原图。 */
export async function prepareTextureCapture(root: ParentNode): Promise<string> {
  await pendingAppearance();
  await activeLoad;
  const legacyPrefix = `/datasets/gtnh/${LEGACY_TEXTURE_DATASET_ID}/textures/icons/`;
  const hasLegacy = root.querySelector(
    `[data-texture-source^="${legacyPrefix}"], img[src^="${textureUrl(legacyPrefix)}"]`,
  );
  if (hasLegacy) {
    await ensureLegacyImages();
    await waitForTexturePaint();
  }
  const revision = getTextureRevision();
  if (snapshot.phase === "modernity") {
    const paths = new Set(
      Array.from(
        root.querySelectorAll<HTMLElement>("[data-texture-source]"),
        (element) => element.dataset.textureSource,
      ).filter((path): path is string => Boolean(path)),
    );
    await Promise.all([...paths].map(loadTextureIconPath));
    await waitForTexturePaint();
  }
  const pending = new Set(
    [
      ...root.querySelectorAll<HTMLImageElement>(
        `img[data-texture-source], img[src^="${BASE_PATH}/datasets/gtnh/"]`,
      ),
    ].filter((img) => !img.complete),
  );
  if (pending.size > 0) {
    // 原版回退也可能尚未载入。等待元素解除占位后再复制它的可见样式。
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(finish, IMAGE_TIMEOUT_MS);
      function remove(img: HTMLImageElement) {
        img.removeEventListener("load", settle);
        img.removeEventListener("error", settle);
        pending.delete(img);
      }
      function finish() {
        clearTimeout(timeout);
        for (const img of pending) remove(img);
        resolve();
      }
      function settle(event: Event) {
        remove(event.currentTarget as HTMLImageElement);
        if (pending.size === 0) finish();
      }
      for (const img of pending) {
        img.addEventListener("load", settle);
        img.addEventListener("error", settle);
      }
    });
    await waitForTexturePaint();
  }
  return revision;
}

function waitForTexturePaint(): Promise<void> {
  // 后台页签可能暂停绘制，等待上限仍然有效。
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 250);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        clearTimeout(timer);
        resolve();
      }),
    );
  });
}

let loadedLegacy: { manifest: Manifest; pack: LegacyTexturePack } | undefined;
let legacyImageLoad: Promise<unknown> | undefined;
const legacyImageListeners = new Set<() => void>();

function notifyLegacyImages() {
  for (const listener of legacyImageListeners) listener();
}

function ensureLegacyImages(): Promise<unknown> {
  if (getLoadedLegacyTexturePack()) return Promise.resolve();
  legacyImageLoad ??= getLegacyTexturePack()
    .catch((error: unknown) => console.warn("Could not look up legacy texture images.", error))
    .finally(() => {
      legacyImageLoad = undefined;
    });
  return legacyImageLoad;
}

export function getLoadedLegacyTexturePack(): LegacyTexturePack | undefined {
  if (loadedLegacy && (!dataset || matchesBaseline(loadedLegacy.manifest, dataset)))
    return loadedLegacy.pack;
  return undefined;
}

/** 旧图纸可能先于 catalog 打开；此时独立核对主数据清单，避免等待整个 catalog。 */
export async function getLegacyTexturePack(): Promise<LegacyTexturePack | undefined> {
  if (typeof window === "undefined") return undefined;
  const manifest = await discover();
  if (!manifest) return undefined;
  if (dataset) {
    if (!matchesBaseline(manifest, dataset)) return undefined;
  } else {
    const url =
      process.env.NEXT_PUBLIC_GTNH_DATASET_MANIFEST_URL ?? `${BASE_PATH}/datasets/gtnh/datasets.manifest.json`;
    const data = (await readJson(url, true)) as
      | { versions?: Array<Pick<DatasetVersion, "id" | "checksumSha256">> }
      | undefined;
    if (
      !Array.isArray(data?.versions) ||
      !data.versions.some((version) => matchesBaseline(manifest, version))
    )
      return undefined;
  }
  if (legacyLoad?.revision !== manifest.revision) {
    const promise = readJson(`${ROOT}/${manifest.revision}/legacy.json`)
      .then((raw) => {
        const pack = decodeLegacy(raw, manifest);
        loadedLegacy = { manifest, pack };
        advanceSnapshot(snapshot.phase, snapshot.revision);
        notifyLegacyImages();
        return pack;
      })
      .catch((error: unknown) => {
        if (legacyLoad?.promise === promise) legacyLoad = undefined;
        throw error;
      });
    legacyLoad = { revision: manifest.revision, promise };
  }
  const pack = await legacyLoad.promise;
  return !dataset || matchesBaseline(manifest, dataset) ? pack : undefined;
}
