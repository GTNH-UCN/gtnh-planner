import { readFile } from "node:fs/promises";
import path from "node:path";
import type { EntryIcon } from "@/lib/community/types";
import type { DatasetManifest } from "@/lib/datasets/types";
import {
  legacyTextureBasename,
  resolveLegacyTextureIcon,
} from "@/lib/import-export/legacy-plan-icons";
import {
  decodeForward,
  decodeLegacy,
  decodeManifest,
  matchesBaseline,
  modernIconPath,
  type LegacyTexturePack,
  type Manifest,
} from "@/lib/textures/texture-index";

const packs = "public/datasets/gtnh/texture-packs";

// 只共享当前图包的只读映射。查看者的偏好、图纸与图片均不存入缓存。
interface Index {
  manifest: Manifest;
  forward?: Promise<ReadonlyMap<string, string>>;
  legacy?: Promise<LegacyTexturePack>;
}
let current: Index | undefined;

async function loadIndex(datasetId: string): Promise<Index | undefined> {
  const [source, datasets] = await Promise.all([
    readFile(path.join(packs, "manifest.json"), "utf8"),
    readFile("public/datasets/gtnh/datasets.manifest.json", "utf8"),
  ]);
  const manifest = decodeManifest(JSON.parse(source));
  if (datasetId !== manifest.baselineId && datasetId !== manifest.legacyId) return;
  const catalog = JSON.parse(datasets) as DatasetManifest;
  if (!catalog.versions.some((version) => matchesBaseline(manifest, version))) return;
  if (!current || current.manifest.revision !== manifest.revision) current = { manifest };
  return current;
}

/** 静态预览不经过这里。动态封面先尝试所选物品图，坏图再试同一数据集的原图。 */
export async function cardIconPaths(
  icon: EntryIcon,
  datasetId: string,
  modernity: boolean,
): Promise<{ paths: string[]; unavailable?: boolean }> {
  let original = icon.iconPath;
  if (!original) return { paths: [] };
  const legacy = legacyTextureBasename(original);
  const replace = modernity && icon.kind === "item" && !icon.iconAtlas;
  if (!legacy && (!replace || !original.includes("/textures/icons/"))) return { paths: [original] };
  try {
    const index = await loadIndex(datasetId);
    if (!index) return { paths: [original], unavailable: replace };
    const { manifest } = index;
    const directory = path.join(packs, manifest.revision);
    if (legacy) {
      index.legacy ??= readFile(path.join(directory, "legacy.json"), "utf8")
        .then((data) => decodeLegacy(JSON.parse(data), manifest))
        .catch((error) => {
          index.legacy = undefined;
          throw error;
        });
      original =
        resolveLegacyTextureIcon(original, await index.legacy, {
          kind: icon.kind,
          id: icon.resourceId,
        })?.path ?? original;
    }
    if (replace) {
      index.forward ??= readFile(path.join(directory, "forward.json"), "utf8")
        .then((data) => decodeForward(JSON.parse(data)))
        .catch((error) => {
          index.forward = undefined;
          throw error;
        });
      const replacement = modernIconPath(original, manifest, await index.forward);
      if (replacement) return { paths: [replacement, original] };
    }
  } catch (error) {
    // 增量包可选。未安装或内容无效时仍可用原图生成封面。
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.warn("Could not load card textures.", error);
    }
    return { paths: [original], unavailable: replace };
  }
  return { paths: [original] };
}
