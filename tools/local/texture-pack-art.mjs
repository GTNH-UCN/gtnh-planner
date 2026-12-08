import { PNG } from "pngjs";

/** 拒绝无效或过大的 PNG，识别全透明图与紫黑缺失材质。 */
export function readTextureArt(bytes, source) {
  if (
    bytes.length < 33 ||
    !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    bytes.readUInt32BE(16) > 4096 ||
    bytes.readUInt32BE(20) > 4096
  )
    throw new Error(`Invalid or oversized personal PNG: ${source}`);
  const png = PNG.sync.read(bytes);
  let visible = 0;
  let colored = 0;
  let missingTexture = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    if (png.data[i + 3] === 0) continue;
    visible++;
    if (png.data[i] || png.data[i + 1] || png.data[i + 2]) colored++;
    if (png.data[i] >= 220 && png.data[i + 1] <= 40 && png.data[i + 2] >= 220) missingTexture++;
  }
  // 黑格不稀释紫色占位判定，合法的不透明纯黑图仍保留。
  return visible && !(missingTexture / colored > 0.5) ? png : undefined;
}
