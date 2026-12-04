import { mkdir, mkdtemp, lstat, rename, cp, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { rewriteDatasetJson } from "../dataset-pipeline/scripts/dataset-json-stream.mjs";
import { metadata, regularPath, refreshManifest } from "./dataset-artifacts.mjs";
import { validateDatasetVersion } from "./validate-dataset.mjs";
import { clearAssetHints } from "./clear-asset-hints.mjs";

const execute = promisify(execFile);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function optionsFromArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 2) {
    if (!args[index].startsWith("--") || !args[index + 1])
      throw new Error("Expected --option value pairs.");
    const key = args[index].slice(2);
    if (
      !new Set([
        "oracle",
        "dataset",
        "rendered-icons",
        "output-root",
        "version",
        "label",
        "english-metadata",
        "english-allowed-mod-differences",
      ]).has(key)
    )
      throw new Error(`Unknown option: ${args[index]}`);
    options[key] = args[index + 1];
  }
  return options;
}

export async function buildDataset(options) {
  if (
    !!options.oracle === !!options.dataset ||
    !options["rendered-icons"] ||
    !options["output-root"] ||
    !options.version ||
    !options.label
  ) {
    throw new Error(
      "Provide exactly one of --oracle / --dataset, plus --rendered-icons, --output-root, --version and --label.",
    );
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/u.test(options.version))
    throw new Error("Invalid dataset version id.");
  if ((options["english-metadata"] || options["english-allowed-mod-differences"]) && !options.oracle)
    throw new Error("English metadata options require --oracle.");
  const input = path.resolve(options.oracle ?? options.dataset);
  await regularPath(input);
  const rendered = path.resolve(options["rendered-icons"]);
  await regularPath(rendered, true);
  const output = path.resolve(options["output-root"]);
  try {
    await lstat(output);
    throw new Error(`Output must not exist: ${output}`);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await mkdir(path.dirname(output), { recursive: true });
  const staging = await mkdtemp(
    path.join(path.dirname(output), `.${path.basename(output)}.staging-`),
  );
  const versionDir = path.join(staging, options.version);
  const canonical = path.join(versionDir, "recipes.json");
  const env = {
    ...process.env,
    NODE_OPTIONS: process.env.NODE_OPTIONS ?? "--max-old-space-size=8192",
    GTNH_DATASET_VERSION_ID: options.version,
    GTNH_DATASET_VERSION_LABEL: options.label,
    GTNH_RENDERED_ICON_DIR: rendered,
    ...(options["english-metadata"]
      ? { GTNH_ENGLISH_METADATA_PATH: path.resolve(options["english-metadata"]) }
      : {}),
    GTNH_ENGLISH_ALLOWED_MOD_DIFFERENCES: options["english-allowed-mod-differences"] ?? "",
  };
  const run = async (name, args) => {
    console.log(`Dataset step: ${name}`);
    const { stdout, stderr } = await execute(
      process.execPath,
      [path.join(repo, "tools/dataset-pipeline/scripts", name), ...args],
      { cwd: repo, env, maxBuffer: 16 * 1024 * 1024 },
    );
    if (stdout) process.stdout.write(stdout);
    if (stderr) process.stderr.write(stderr);
  };
  try {
    if (options.oracle) await run("normalize-oracle-export.mjs", [input, canonical]);
    else {
      await mkdir(versionDir, { recursive: true });
      await rewriteDatasetJson(input, canonical);
      const info = await metadata(canonical);
      if (info.datasetVersionId !== options.version || info.gtnhVersion !== options.label)
        throw new Error("Normalized dataset id/version differs from requested output.");
      await cp(rendered, path.join(versionDir, "textures/rendered"), {
        recursive: true,
        dereference: false,
      });
    }
    await run("prune-blank-rendered-icons.mjs", [
      canonical,
      path.join(versionDir, "textures/rendered"),
    ]);
    await run("build-resource-index.mjs", [canonical]);
    await run("build-recipe-index.mjs", [canonical, versionDir]);
    await rewriteDatasetJson(canonical, path.join(versionDir, "recipes.json.gz"));
    // alpha 同时修补正文和临时索引；finalize 后再从这份正文重建所有消费产物。
    await run("normalize-fluid-icon-alpha.mjs", [versionDir, "--rename"]);
    await run("finalize-rendered-icons.mjs", [canonical, versionDir]);
    console.log(JSON.stringify(await clearAssetHints(canonical)));
    await run("build-resource-index.mjs", [canonical]);
    await run("build-recipe-index.mjs", [canonical, versionDir]);
    await rewriteDatasetJson(canonical, path.join(versionDir, "recipes.json.gz"));
    const validation = await validateDatasetVersion(versionDir);
    await refreshManifest(versionDir);
    // 只移除此构建创建的中间文件，不触碰输入或既有数据集。
    await rm(canonical);
    try {
      await lstat(output);
      throw new Error(`Output appeared during build: ${output}`);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    await rename(staging, output);
    return { directory: output, ...validation };
  } catch (error) {
    throw new Error(`Dataset build failed; staging retained at ${staging}: ${error.message}`, {
      cause: error,
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await buildDataset(optionsFromArgs(process.argv.slice(2)))));
}
