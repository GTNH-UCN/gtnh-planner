import type { DatasetVersion } from "@/lib/datasets/types";

// 浏览器图标和服务器端分享卡片必须使用相同的数据集匹配、文件名校验和旧图纸映射。
const ORIGINAL_PNG = /^icon-[a-f0-9]{16}\.png$/u;
const MODERN_PNG = /^item-[a-f0-9]{64}\.png$/u;
const VERSION = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/u;
const CHECKSUM = /^[a-f0-9]{64}$/u;

export type Manifest = {
  schemaVersion: 1;
  baselineId: string;
  baselineChecksum: string;
  legacyId: string;
  revision: string;
};
type Art = { basename: string; color: string | null };
export interface LegacyTexturePack {
  baselineId: string;
  legacyId: string;
  lookup(basename: string, kind: string, id: string, nbtKey: string): readonly Art[];
  lookupByIdentity(basename: string, kind: string, id: string): readonly Art[];
}

export function decodeManifest(raw: unknown): Manifest {
  const value = raw as Partial<Manifest> | null;
  if (
    value?.schemaVersion !== 1 ||
    typeof value.baselineId !== "string" ||
    !VERSION.test(value.baselineId) ||
    typeof value.legacyId !== "string" ||
    !VERSION.test(value.legacyId) ||
    value.legacyId === value.baselineId ||
    typeof value.baselineChecksum !== "string" ||
    !CHECKSUM.test(value.baselineChecksum) ||
    typeof value.revision !== "string" ||
    !CHECKSUM.test(value.revision)
  ) {
    throw new Error("Invalid texture pack manifest.");
  }
  return value as Manifest;
}

export function matchesBaseline(
  manifest: Manifest,
  version?: Pick<DatasetVersion, "id" | "checksumSha256">,
): boolean {
  return (
    version?.id === manifest.baselineId && version.checksumSha256 === manifest.baselineChecksum
  );
}

export function decodeForward(raw: unknown): ReadonlyMap<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error("Invalid texture map.");
  const entries = Object.entries(raw);
  if (entries.length > 200000) throw new Error("Texture map has too many entries.");
  const result = new Map<string, string>();
  for (const [from, to] of entries) {
    if (!ORIGINAL_PNG.test(from) || typeof to !== "string" || !MODERN_PNG.test(to)) {
      throw new Error("Invalid texture map entry.");
    }
    result.set(from, to);
  }
  return result;
}

export function modernIconPath(
  path: string,
  manifest: Manifest,
  forward: ReadonlyMap<string, string>,
): string | undefined {
  const prefix = `/datasets/gtnh/${manifest.baselineId}/textures/icons/`;
  if (!path.startsWith(prefix)) return undefined;
  const name = forward.get(path.slice(prefix.length));
  return name ? `/datasets/gtnh/texture-packs/${manifest.revision}/images/${name}` : undefined;
}

export function decodeLegacy(raw: unknown, manifest: Manifest): LegacyTexturePack {
  if (!Array.isArray(raw) || raw.length > 400000) throw new Error("Invalid legacy texture map.");
  const exact = new Map<string, Art[]>();
  const identities = new Map<string, Art[]>();
  function append(map: Map<string, Art[]>, key: string, art: Art) {
    const list = map.get(key);
    if (!list) map.set(key, [art]);
    else if (!list.some((entry) => entry.basename === art.basename && entry.color === art.color))
      list.push(art);
  }
  for (const row of raw) {
    if (!Array.isArray(row) || row.length !== 6) throw new Error("Invalid legacy texture entry.");
    const [from, kind, id, nbt, basename, color] = row;
    if (
      typeof from !== "string" ||
      (!ORIGINAL_PNG.test(from) && !MODERN_PNG.test(from)) ||
      !["", "item", "fluid", "aspect"].includes(kind) ||
      typeof id !== "string" ||
      typeof nbt !== "string" ||
      typeof basename !== "string" ||
      !ORIGINAL_PNG.test(basename) ||
      (color !== null && (typeof color !== "string" || !/^#[a-f0-9]{6}$/iu.test(color)))
    ) {
      throw new Error("Invalid legacy texture entry.");
    }
    const art = { basename, color };
    append(exact, JSON.stringify([from, kind, id, nbt]), art);
    append(identities, JSON.stringify([from, kind, id]), art);
  }
  return {
    baselineId: manifest.baselineId,
    legacyId: manifest.legacyId,
    lookup: (basename, kind, id, nbtKey) =>
      exact.get(JSON.stringify([basename, kind, id, nbtKey])) ?? [],
    lookupByIdentity: (basename, kind, id) =>
      identities.get(JSON.stringify([basename, kind, id])) ?? [],
  };
}
