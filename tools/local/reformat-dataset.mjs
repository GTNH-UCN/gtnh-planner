import { pathToFileURL } from "node:url";
import { rewriteDatasetJson } from "../dataset-pipeline/scripts/dataset-json-stream.mjs";

export async function reformatDataset(input, output, options) {
  await rewriteDatasetJson(input, output, (value) => value, options);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output)
    throw new Error("Usage: reformat-dataset.mjs <input.json[.gz]> <output.json[.gz]>");
  await reformatDataset(input, output);
}
