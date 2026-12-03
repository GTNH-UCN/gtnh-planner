import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { forEachResource } from "./icon-utils.mjs";
import { datasetEntries, rewriteDatasetJson } from "./dataset-json-stream.mjs";

const datasetPath = process.argv[2];
const renderedDir = process.argv[3];

if (!datasetPath || !renderedDir) {
  throw new Error(
    "Usage: prune-blank-rendered-icons.mjs <recipes.json|recipes.json.gz> <rendered-dir>",
  );
}

const pruneAtlasLikeIcons = process.env.PRUNE_ATLAS_LIKE_ICONS === "true";
const startedAt = performance.now();

const blankFiles = new Set();
let scanned = 0;
let removedAtlasLikeIcons = 0;
let removedMissingTextureIcons = 0;

reportProgress("validate-start");
// 保持先验证数据再删除图标的顺序；只消费记录，不保留整份对象。
for await (const entry of datasetEntries(datasetPath)) void entry;
reportProgress("validate-complete");
reportProgress("scan-start");
for (const entry of await fs.readdir(renderedDir, { withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".png")) {
    continue;
  }

  scanned += 1;
  const filePath = path.join(renderedDir, entry.name);
  const png = await fs.readFile(filePath);
  const analysis = analyzePngVisibility(png);
  const isAtlasLike = pruneAtlasLikeIcons && analysis.visibleCorners === 4;
  const isMissingTexture = analysis.missingTextureRatio > 0.5;
  if (!analysis.hasVisiblePixel || isAtlasLike || isMissingTexture) {
    blankFiles.add(entry.name);
    await fs.rm(filePath, { force: true });
    if (isAtlasLike) {
      removedAtlasLikeIcons += 1;
    }
    if (isMissingTexture) {
      removedMissingTextureIcons += 1;
    }
  }
  if (scanned % 10_000 === 0) reportProgress("scan");
}
reportProgress("scan-complete");

let clearedIconPaths = 0;
reportProgress("rewrite-start");
// 配方逐项改写，避免同时保留整份数据集及其重复的物料和运行时元数据。
await rewriteDatasetJson(datasetPath, datasetPath, (value) => {
  forEachResource(value, (resource) => {
    if (clearBlankIconPath(resource, blankFiles)) clearedIconPaths += 1;
  });
  return value;
});
reportProgress("rewrite-complete");

console.log(
  JSON.stringify({
    scanned,
    removedBlankIcons: blankFiles.size,
    removedAtlasLikeIcons,
    removedMissingTextureIcons,
    clearedIconPaths,
  }),
);

function reportProgress(phase) {
  console.error(
    JSON.stringify({
      phase,
      scanned,
      removedBlankIcons: blankFiles.size,
      elapsedMs: Math.round(performance.now() - startedAt),
      rssMB: Math.round(process.memoryUsage().rss / 1024 ** 2),
    }),
  );
}

function clearBlankIconPath(resource, blankFiles) {
  if (!resource?.iconPath || !String(resource.iconPath).includes("/textures/rendered/")) {
    return false;
  }

  const fileName = path.basename(String(resource.iconPath));
  if (!blankFiles.has(fileName)) {
    return false;
  }

  delete resource.iconPath;
  return true;
}

function analyzePngVisibility(buffer) {
  const png = parsePng(buffer);
  if (!png || png.bitDepth !== 8 || ![2, 6].includes(png.colorType)) {
    return { hasVisiblePixel: true, visibleCorners: 0, missingTextureRatio: 0 };
  }

  const bytesPerPixel = png.colorType === 6 ? 4 : 3;
  const inflated = zlib.inflateSync(Buffer.concat(png.idatChunks));
  const stride = png.width * bytesPerPixel;
  let previous = Buffer.alloc(stride);
  let offset = 0;
  let hasVisiblePixel = false;
  let visibleCorners = 0;
  let visiblePixels = 0;
  let missingTexturePixels = 0;

  for (let y = 0; y < png.height; y++) {
    const filter = inflated[offset];
    offset += 1;
    const current = Buffer.from(inflated.subarray(offset, offset + stride));
    offset += stride;
    unfilterScanline(current, previous, filter, bytesPerPixel);

    for (let x = 0; x < png.width; x++) {
      const index = x * bytesPerPixel;
      const alpha = png.colorType === 6 ? current[index + 3] : 255;
      if (alpha > 0 && (current[index] > 0 || current[index + 1] > 0 || current[index + 2] > 0)) {
        hasVisiblePixel = true;
        visiblePixels += 1;
        if (isMissingTexturePixel(current[index], current[index + 1], current[index + 2])) {
          missingTexturePixels += 1;
        }
      }
      if (
        alpha > 0 &&
        ((x === 0 && y === 0) ||
          (x === png.width - 1 && y === 0) ||
          (x === 0 && y === png.height - 1) ||
          (x === png.width - 1 && y === png.height - 1))
      ) {
        visibleCorners += 1;
      }
    }

    previous = current;
  }

  return {
    hasVisiblePixel,
    visibleCorners,
    missingTextureRatio: visiblePixels > 0 ? missingTexturePixels / visiblePixels : 0,
  };
}

function isMissingTexturePixel(red, green, blue) {
  return red >= 220 && green <= 40 && blue >= 220;
}

function parsePng(buffer) {
  if (!buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return undefined;
  }

  let offset = 8;
  const idatChunks = [];
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;

    if (type === "IHDR") {
      width = buffer.readUInt32BE(dataStart);
      height = buffer.readUInt32BE(dataStart + 4);
      bitDepth = buffer[dataStart + 8];
      colorType = buffer[dataStart + 9];
    } else if (type === "IDAT") {
      idatChunks.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      break;
    }

    offset = dataEnd + 4;
  }

  return { width, height, bitDepth, colorType, idatChunks };
}

function unfilterScanline(current, previous, filter, bytesPerPixel) {
  for (let i = 0; i < current.length; i++) {
    const left = i >= bytesPerPixel ? current[i - bytesPerPixel] : 0;
    const up = previous[i] ?? 0;
    const upLeft = i >= bytesPerPixel ? (previous[i - bytesPerPixel] ?? 0) : 0;

    if (filter === 1) {
      current[i] = (current[i] + left) & 255;
    } else if (filter === 2) {
      current[i] = (current[i] + up) & 255;
    } else if (filter === 3) {
      current[i] = (current[i] + Math.floor((left + up) / 2)) & 255;
    } else if (filter === 4) {
      current[i] = (current[i] + paethPredictor(left, up, upLeft)) & 255;
    } else if (filter !== 0) {
      throw new Error(`Unsupported PNG filter ${filter}.`);
    }
  }
}

function paethPredictor(left, up, upLeft) {
  const p = left + up - upLeft;
  const pa = Math.abs(p - left);
  const pb = Math.abs(p - up);
  const pc = Math.abs(p - upLeft);
  if (pa <= pb && pa <= pc) {
    return left;
  }
  return pb <= pc ? up : upLeft;
}
