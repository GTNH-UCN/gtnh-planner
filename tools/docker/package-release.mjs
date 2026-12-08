import { createReadStream, createWriteStream } from "node:fs";
import { createHash } from "node:crypto";
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readlink,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { regularPath } from "../local/dataset-artifacts.mjs";
import { validateDatasetVersion } from "../local/validate-dataset.mjs";
import { computeDatasetChecksum } from "../dataset-pipeline/scripts/dataset-checksum.mjs";
import { validateTexturePack } from "../local/build-texture-pack.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const execute = promisify(execFile);
const artifacts = [
  "recipes.json.gz",
  "resource-index.json.gz",
  "recipe-index.json.gz",
  "recipe-lookup-index.json.gz",
];

async function captureSourceState(excludedDirectory) {
  const git = async (args) =>
    (await execute("git", args, { cwd: repo, maxBuffer: 32 * 1024 * 1024 })).stdout;
  const pathspec = ["."];
  if (within(repo, excludedDirectory))
    pathspec.push(
      `:(top,exclude,literal)${path.relative(repo, excludedDirectory).split(path.sep).join("/")}`,
    );
  const revision = (await git(["rev-parse", "HEAD"])).trim();
  const status = await git(["status", "--porcelain", "-z", "--", ...pathspec]);
  // 状态字母不反映同名脏文件再次修改；连同差异和未跟踪源码内容记录构建前状态。
  const changes = createHash("sha256").update(await git(["diff", "--binary", "HEAD", "--"]));
  const untracked = (
    await git(["ls-files", "--others", "--exclude-standard", "-z", "--", ...pathspec])
  )
    .split("\0")
    .filter(Boolean)
    .sort();
  for (const name of untracked) {
    const file = path.join(repo, name);
    const stat = await lstat(file);
    changes.update(name).update("\0");
    if (stat.isSymbolicLink()) changes.update(await readlink(file));
    else if (stat.isFile()) {
      changes.update(String(stat.mode));
      for await (const chunk of createReadStream(file)) changes.update(chunk);
    } else throw new Error(`Unsupported untracked source entry: ${name}`);
    changes.update("\0");
  }
  return {
    sourceRevision: revision,
    sourceDirty: Boolean(status),
    sourceStatus: status,
    sourceChangesSha256: changes.digest("hex"),
  };
}

export function optionsFromArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index].slice(2);
    if (
      !args[index].startsWith("--") ||
      !["dataset-root", "texture-pack", "output", "image"].includes(key) ||
      !args[index + 1] ||
      Object.hasOwn(options, key)
    )
      throw new Error(
        "Usage: package-release.mjs --dataset-root <gtnh directory> [--texture-pack <pack directory>] --output <new directory> --image <local-name:tag>",
      );
    options[key] = args[index + 1];
  }
  return options;
}

async function absent(target) {
  try {
    await lstat(target);
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  throw new Error(`Output must not exist: ${target}`);
}

function within(parent, target) {
  const relative = path.relative(parent, target);
  return (
    relative === "" ||
    (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`))
  );
}

async function resolveMissing(target) {
  try {
    return await realpath(target);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const parent = path.dirname(target);
    if (parent === target) throw error;
    return path.join(await resolveMissing(parent), path.basename(target));
  }
}

// 只复制消费成品；oracle 原始记录、日志、凭据和未引用的顶层文件不会进入构建上下文。
async function copyTree(source, target, extension) {
  await regularPath(source, true);
  await mkdir(target);
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const input = path.join(source, entry.name);
    const output = path.join(target, entry.name);
    if (entry.isDirectory()) await copyTree(input, output, extension);
    else {
      await regularPath(input);
      if (!extension.test(entry.name)) throw new Error(`Unexpected dataset artifact: ${input}`);
      await copyFile(input, output);
    }
  }
}

export async function runDocker(args, { gzipOutput, capture = false } = {}) {
  const child = spawn("docker", args, {
    cwd: repo,
    stdio: ["ignore", gzipOutput || capture ? "pipe" : "inherit", "inherit"],
  });
  let stdout = "";
  if (capture) {
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout = (stdout + chunk).slice(0, 65536);
    });
  }
  const completed = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code, signal) =>
      code === 0
        ? resolve(stdout)
        : reject(new Error(`docker ${args[0]} failed (${signal ?? code}).`)),
    );
  });
  if (gzipOutput) {
    const compressed = pipeline(
      child.stdout,
      createGzip(),
      createWriteStream(gzipOutput, { flags: "wx" }),
    );
    try {
      await Promise.all([completed, compressed]);
    } catch (error) {
      child.kill();
      await Promise.allSettled([completed, compressed]);
      throw error;
    }
  } else return await completed;
}

function compose(image) {
  return `services:
  planner:
    image: ${JSON.stringify(image)}
    pull_policy: never
    restart: unless-stopped
    ports:
      - "\${PLANNER_BIND_ADDRESS:-0.0.0.0}:\${PLANNER_PORT:-3330}:3000"
    environment:
      NODE_ENV: production
      NODE_OPTIONS: --max-old-space-size=2048
      GTNH_PREWARM_ON_STARTUP: "1"
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/api/version').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 15s
      timeout: 10s
      start_period: 120s
      retries: 20
`;
}

/** 将校验通过的数据封入显式标签的本地镜像，再输出可离线部署的新发布目录。 */
export async function packageRelease(
  options,
  { docker = runDocker, sourceState = captureSourceState } = {},
) {
  if (!options["dataset-root"] || !options.output || !options.image)
    throw new Error("Required options: --dataset-root, --output, --image.");
  // 仅接受本地仓库名称与显式标签，不接受隐式 latest、远端 registry 或摘要。
  if (
    !/^[a-z0-9]+(?:[._-][a-z0-9]+)*(?:\/[a-z0-9]+(?:[._-][a-z0-9]+)*)*:[A-Za-z0-9_][A-Za-z0-9_.-]{0,111}$/u.test(
      options.image,
    )
  )
    throw new Error(
      "Image must be a local repository name with an explicit tag (up to 112 tag characters).",
    );
  const namespace = options.image.split("/")[0];
  if (
    options.image.includes("/") &&
    (namespace.includes(".") || namespace.includes(":") || namespace === "localhost")
  )
    throw new Error(
      "Image must be a local repository name with an explicit tag, without a registry host.",
    );
  const source = await realpath(await regularPath(path.resolve(options["dataset-root"]), true));
  const packSource =
    options["texture-pack"] &&
    (await realpath(await regularPath(path.resolve(options["texture-pack"]), true)));
  const requested = path.resolve(options.output);
  const output = path.join(await resolveMissing(path.dirname(requested)), path.basename(requested));
  if (within(source, output)) throw new Error("Release output must be outside the dataset root.");
  if (packSource && within(packSource, output))
    throw new Error("Release output must be outside the texture pack root.");
  await absent(output);
  const manifestFile = await regularPath(path.join(source, "datasets.manifest.json"));
  const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
  if (
    manifest.schemaVersion !== 1 ||
    !Array.isArray(manifest.versions) ||
    !manifest.versions.length
  )
    throw new Error("Manifest must have schemaVersion 1 and dataset versions.");
  if (packSource && manifest.versions.length !== 1)
    throw new Error("A release with a texture pack requires exactly one baseline dataset.");
  const ids = new Set();
  for (const version of manifest.versions) {
    if (
      typeof version.id !== "string" ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/u.test(version.id) ||
      ids.has(version.id)
    )
      throw new Error("Invalid or duplicate dataset id.");
    ids.add(version.id);
    const prefix = `/datasets/gtnh/${version.id}`;
    for (const [key, expected] of Object.entries({
      manifestPath: "/datasets/gtnh/datasets.manifest.json",
      recipeDatasetPath: `${prefix}/recipes.json.gz`,
      resourceIndexPath: `${prefix}/resource-index.json.gz`,
      recipeIndexPath: `${prefix}/recipe-index.json.gz`,
      recipeLookupIndexPath: `${prefix}/recipe-lookup-index.json.gz`,
    })) {
      if (version[key] !== expected)
        throw new Error(`Manifest ${key} must reference bundled data: ${version.id}`);
    }
  }
  await mkdir(path.dirname(output), { recursive: true });
  const staging = await mkdtemp(
    path.join(path.dirname(output), `.${path.basename(output)}.staging-`),
  );
  try {
    const context = path.join(staging, ".dataset-context");
    await mkdir(context);
    await copyFile(manifestFile, path.join(context, "datasets.manifest.json"));
    const datasets = [];
    for (const version of manifest.versions) {
      console.log(`Snapshot and validate dataset: ${version.id}`);
      const from = await regularPath(path.join(source, version.id), true);
      const to = path.join(context, version.id);
      await mkdir(to);
      for (const artifact of artifacts)
        await copyFile(await regularPath(path.join(from, artifact)), path.join(to, artifact));
      await copyTree(
        path.join(from, "recipes-shards"),
        path.join(to, "recipes-shards"),
        /\.json\.gz$/u,
      );
      await copyTree(
        path.join(from, "textures"),
        path.join(to, "textures"),
        /\.(?:png|gif|webp|jpe?g|svg)$/iu,
      );
      const validation = await validateDatasetVersion(to);
      const checksum = await computeDatasetChecksum(to);
      if (checksum !== version.checksumSha256)
        throw new Error(`Stale manifest checksum: ${version.id}`);
      datasets.push({
        id: version.id,
        checksumSha256: checksum,
        ...validation,
        sourceInfo: version.sourceInfo,
      });
    }
    const texturePack =
      packSource &&
      (await validateTexturePack(
        packSource,
        path.join(context, datasets[0].id),
        datasets[0].checksumSha256,
        { copyTo: path.join(context, "texture-packs") },
      ));
    const sourceBeforeBuild = await sourceState(staging);
    const applicationImage = `${options.image}-application`;
    await docker([
      "build",
      "--file",
      path.join(repo, "Dockerfile"),
      "--tag",
      applicationImage,
      repo,
    ]);
    await docker([
      "build",
      "--file",
      path.join(repo, "Dockerfile.dataset"),
      "--build-arg",
      `APPLICATION_IMAGE=${applicationImage}`,
      "--build-context",
      `dataset=${context}`,
      "--tag",
      options.image,
      repo,
    ]);
    const [imageId, platform] = (
      await docker(
        ["image", "inspect", "--format", "{{.Id}} {{.Os}}/{{.Architecture}}", options.image],
        { capture: true },
      )
    )
      .trim()
      .split(" ");
    if (!/^sha256:[a-f0-9]{64}$/u.test(imageId))
      throw new Error("Docker returned an invalid image id.");
    if (!/^linux\/[a-z0-9_]+$/u.test(platform))
      throw new Error(`Unsupported image platform: ${platform}`);
    await docker(["save", options.image], { gzipOutput: path.join(staging, "image.tar.gz") });
    await writeFile(path.join(staging, "compose.yaml"), compose(options.image), "utf8");
    for (const [from, to] of [
      ["deploy.sh", "deploy.sh"],
      ["deploy.ps1", "deploy.ps1"],
      ["QUICKSTART.md", "README.md"],
    ])
      await copyFile(path.join(repo, "tools/docker", from), path.join(staging, to));
    await chmod(path.join(staging, "deploy.sh"), 0o755);
    const release = {
      image: options.image,
      imageId,
      platform,
      sourceRevision: sourceBeforeBuild.sourceRevision,
      sourceDirty: sourceBeforeBuild.sourceDirty,
      sourceChangesSha256: sourceBeforeBuild.sourceChangesSha256,
      datasets,
      ...(texturePack ? { texturePack } : {}),
    };
    await writeFile(
      path.join(staging, "release.json"),
      `${JSON.stringify(release, null, 2)}\n`,
      "utf8",
    );
    await writeFile(
      path.join(staging, "image-reference.txt"),
      `${options.image} ${imageId}\n`,
      "utf8",
    );
    await absent(output);
    const sourceAfterBuild = await sourceState(staging);
    if (JSON.stringify(sourceAfterBuild) !== JSON.stringify(sourceBeforeBuild))
      throw new Error("Source changed during Docker packaging; refusing to finalize release.");
    await rm(context, { recursive: true });
    await rename(staging, output);
    return { output, ...release };
  } catch (error) {
    throw new Error(`Release packaging failed; staging retained at ${staging}`, { cause: error });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await packageRelease(optionsFromArgs(process.argv.slice(2)))));
