import fs from "node:fs/promises";
import path from "node:path";
import { readDatasetJson } from "./dataset-json-stream.mjs";
import { writeDatasetJson } from "./dataset-json-writer.mjs";
import { extractEnglishMachineMetadata } from "./machine-identities.mjs";

const [input, output] = process.argv.slice(2);
if (!input || !output || path.resolve(input) === path.resolve(output)) {
  throw new Error("Usage: extract-english-metadata.mjs <English oracle.json> <new metadata.json>");
}
try {
  await fs.lstat(output);
  throw new Error(`Refusing to replace existing metadata: ${path.resolve(output)}`);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
// 此工具只提取用户指定的英文导出，不更改游戏语言或原始数据。
const metadata = extractEnglishMachineMetadata(await readDatasetJson(input));
await fs.mkdir(path.dirname(path.resolve(output)), { recursive: true });
await writeDatasetJson(output, metadata);
console.log(`Wrote ${metadata.resources.length} English resource names and ${metadata.domains[0].recipeMaps.length} machine maps.`);
