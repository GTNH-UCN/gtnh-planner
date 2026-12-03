// 保留旧命令入口；转换格式时不再剥离任何求解字段。
import { reformatDataset } from "./reformat-dataset.mjs";

const [input, output] = process.argv.slice(2);
if (!input || !output)
  throw new Error("Usage: reformat-strip.mjs <input.json[.gz]> <output.json[.gz]>");
await reformatDataset(input, output);
