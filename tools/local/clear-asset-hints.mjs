import { pathToFileURL } from "node:url";
import { rewriteDatasetJson } from "../dataset-pipeline/scripts/dataset-json-stream.mjs";
import { walkObjects } from "./dataset-artifacts.mjs";

// asset: 是导出器的纹理提示；最终产物只能使用可访问的 URL，未解析提示交回 UI 的资源回退。
export async function clearAssetHints(filePath) {
  let references = 0;
  const assets = new Set();
  await rewriteDatasetJson(filePath, filePath, (value) => {
    walkObjects(value, (node) => {
      if (typeof node.iconPath !== "string" || !node.iconPath.startsWith("asset:")) return;
      assets.add(node.iconPath);
      references++;
      delete node.iconPath;
    });
    return value;
  });
  return { clearedAssetIconReferences: references, unresolvedAssets: [...assets].sort() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2])
    throw new Error("Usage: clear-asset-hints.mjs <canonical-recipes.json[.gz]>");
  console.log(JSON.stringify(await clearAssetHints(process.argv[2])));
}
