import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { gzipSync, gunzipSync } from "node:zlib";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { PNG } from "pngjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { computeDatasetChecksum } from "../dataset-pipeline/scripts/dataset-checksum.mjs";
import { buildTexturePack } from "../local/build-texture-pack.mjs";
import { optionsFromArgs, packageRelease } from "./package-release.mjs";

let temporary;
let ordinal = 0;
const execute = promisify(execFile);
beforeAll(async () => {
  temporary = await fs.mkdtemp(path.join(os.tmpdir(), "docker-release-"));
});
afterAll(async () => {
  await fs.rm(temporary, { recursive: true, force: true });
});

async function fixture({ withPack = false } = {}) {
  const folder = path.join(temporary, String(ordinal++));
  const root = path.join(folder, "gtnh");
  const version = "local-fixture";
  const dir = path.join(root, version);
  await fs.mkdir(path.join(dir, "recipes-shards"), { recursive: true });
  await fs.mkdir(path.join(dir, "textures"));
  const recipe = {
    id: "steel",
    name: "钢板",
    outputs: [
      {
        kind: "item",
        id: "test:steel",
        localizedNames: { "en-US": "Steel Plate", "zh-CN": "钢板" },
      },
    ],
  };
  const originalName = "icon-1100110011001100.png";
  const art = (red) =>
    PNG.sync.write({ width: 1, height: 1, data: Buffer.from([red, 70, 40, 255]) });
  if (withPack) {
    await fs.mkdir(path.join(dir, "textures/icons"));
    await fs.writeFile(path.join(dir, "textures/icons", originalName), art(40));
    recipe.outputs[0].iconPath = `/datasets/gtnh/${version}/textures/icons/${originalName}`;
  }
  const shards = [
    { start: 0, end: 1, path: `/datasets/gtnh/${version}/recipes-shards/0000.json.gz` },
  ];
  const data = {
    "recipes.json.gz": { datasetVersionId: version, recipes: [recipe] },
    "resource-index.json.gz": { datasetVersionId: version, recipeCount: 1, resources: [] },
    "recipe-index.json.gz": {
      datasetVersionId: version,
      recipeCount: 1,
      shards,
      recipes: [{ id: recipe.id }],
    },
    "recipe-lookup-index.json.gz": {
      datasetVersionId: version,
      recipeCount: 1,
      shards,
      recipeIds: [recipe.id],
    },
    "recipes-shards/0000.json.gz": {
      datasetVersionId: version,
      shardIndex: 0,
      start: 0,
      end: 1,
      recipes: [recipe],
    },
  };
  for (const [name, value] of Object.entries(data))
    await fs.writeFile(path.join(dir, name), gzipSync(JSON.stringify(value)));
  const prefix = `/datasets/gtnh/${version}`;
  const manifest = {
    schemaVersion: 1,
    versions: [
      {
        id: version,
        checksumSha256: await computeDatasetChecksum(dir),
        manifestPath: "/datasets/gtnh/datasets.manifest.json",
        recipeDatasetPath: `${prefix}/recipes.json.gz`,
        resourceIndexPath: `${prefix}/resource-index.json.gz`,
        recipeIndexPath: `${prefix}/recipe-index.json.gz`,
        recipeLookupIndexPath: `${prefix}/recipe-lookup-index.json.gz`,
      },
    ],
  };
  await fs.writeFile(path.join(root, "datasets.manifest.json"), JSON.stringify(manifest), "utf8");
  await fs.writeFile(path.join(root, ".env"), "never copy this", "utf8");
  await fs.mkdir(path.join(dir, "oracle"));
  await fs.writeFile(path.join(dir, "oracle/raw.json"), "raw export", "utf8");
  const texturePack =
    withPack &&
    (await (async () => {
      const personalId = "fixture-personal-v1";
      const personal = path.join(folder, "variant", personalId);
      await fs.mkdir(path.join(personal, "textures/icons"), { recursive: true });
      const bytes = art(190);
      const replacement = `item-${createHash("sha256").update(bytes).digest("hex")}.png`;
      await fs.writeFile(path.join(personal, "textures/icons", replacement), bytes);
      for (const [name, value] of Object.entries(data)) {
        if (name.includes("/")) continue;
        const body = JSON.stringify(value)
          .replaceAll(version, personalId)
          .replaceAll(originalName, replacement);
        await fs.writeFile(path.join(personal, name), gzipSync(body));
      }
      await fs.writeFile(
        path.join(folder, "variant", "datasets.manifest.json"),
        JSON.stringify({
          versions: [{ id: personalId, checksumSha256: await computeDatasetChecksum(personal) }],
        }),
        "utf8",
      );
      return buildTexturePack({
        baselineDir: dir,
        variantDir: personal,
        outputRoot: path.join(folder, "texture-pack"),
      });
    })());
  return {
    root,
    dir,
    manifest,
    texturePack,
    options: {
      "dataset-root": root,
      output: path.join(folder, "release"),
      image: "gtnh-planner:fixture",
      ...(texturePack ? { "texture-pack": texturePack.directory } : {}),
    },
  };
}

describe("offline Docker release", () => {
  it("names the verified Modernity pack in release metadata and bundles only one dataset", async () => {
    const { options, texturePack } = await fixture({ withPack: true });
    const docker = async (args, runOptions = {}) => {
      if (args.includes("--build-context")) {
        const context = args[args.indexOf("--build-context") + 1].slice("dataset=".length);
        expect((await fs.readdir(context)).sort()).toEqual([
          "datasets.manifest.json",
          "local-fixture",
          "texture-packs",
        ]);
        const artDir = path.join(context, "texture-packs", texturePack.revision, "images");
        expect(await fs.readdir(artDir)).toHaveLength(1);
      }
      if (args[0] === "image") return `sha256:${"a".repeat(64)} linux/amd64\n`;
      if (runOptions.gzipOutput)
        await fs.writeFile(runOptions.gzipOutput, gzipSync("docker image fixture"));
    };
    const release = await packageRelease(options, { docker });
    expect(release.datasets).toHaveLength(1);
    expect(release.texturePack).toMatchObject({
      baselineId: "local-fixture",
      revision: texturePack.revision,
      replacements: 1,
      images: 1,
    });
  });

  it("packages a validated snapshot, bilingual bodies, fixed image and offline deployment scripts", async () => {
    const { options } = await fixture();
    const calls = [];
    const docker = async (args, runOptions = {}) => {
      calls.push(args);
      if (args.includes("--build-context")) {
        const context = args[args.indexOf("--build-context") + 1].slice("dataset=".length);
        expect(await fs.readdir(context)).toEqual(["datasets.manifest.json", "local-fixture"]);
        expect(await fs.readdir(path.join(context, "local-fixture"))).not.toContain("oracle");
        const body = JSON.parse(
          gunzipSync(
            await fs.readFile(path.join(context, "local-fixture/recipes.json.gz")),
          ).toString("utf8"),
        );
        expect(body.recipes[0].outputs[0].localizedNames["en-US"]).toBe("Steel Plate");
      }
      if (args[0] === "image") return `sha256:${"a".repeat(64)} linux/amd64\n`;
      if (runOptions.gzipOutput)
        await fs.writeFile(runOptions.gzipOutput, gzipSync("docker image fixture"));
    };
    const result = await packageRelease(options, { docker });
    expect(calls.map((args) => args[0])).toEqual(["build", "build", "image", "save"]);
    expect(calls[1]).toContain("APPLICATION_IMAGE=gtnh-planner:fixture-application");
    expect(calls[3]).toEqual(["save", "gtnh-planner:fixture"]);
    expect(result).toMatchObject({
      image: options.image,
      platform: "linux/amd64",
      datasets: [{ id: "local-fixture", recipes: 1 }],
    });
    expect(result.sourceRevision).toMatch(/^[a-f0-9]{40}$/u);
    expect(result.sourceChangesSha256).toMatch(/^[a-f0-9]{64}$/u);
    const files = await fs.readdir(options.output);
    expect(files.sort()).toEqual([
      "README.md",
      "compose.yaml",
      "deploy.ps1",
      "deploy.sh",
      "image-reference.txt",
      "image.tar.gz",
      "release.json",
    ]);
    const compose = await fs.readFile(path.join(options.output, "compose.yaml"), "utf8");
    expect(compose).toContain('image: "gtnh-planner:fixture"');
    expect(compose).toContain("pull_policy: never");
    expect(compose).toContain("--max-old-space-size=2048");
    expect(compose).not.toMatch(/volumes:|build:|container_name:|SUPABASE|LOCAL_DB/u);
    expect(await fs.readFile(path.join(options.output, "deploy.sh"), "utf8")).toContain(
      "--pull never",
    );
  });

  it("refuses stale manifest checksums before any Docker operation", async () => {
    const { root, manifest, options } = await fixture();
    manifest.versions[0].checksumSha256 = "stale";
    await fs.writeFile(path.join(root, "datasets.manifest.json"), JSON.stringify(manifest), "utf8");
    let invoked = false;
    try {
      await packageRelease(options, {
        docker: async () => {
          invoked = true;
        },
      });
      expect.fail("expected validation failure");
    } catch (error) {
      expect(error.cause.message).toContain("Stale manifest checksum");
      expect(error.message).toContain("staging retained");
    }
    expect(invoked).toBe(false);
    await expect(fs.lstat(options.output)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("retains staging and reports build failure without publishing a partial directory", async () => {
    const { options } = await fixture();
    const failed = new Error("Docker unavailable");
    let operations = 0;
    await expect(
      packageRelease(options, {
        docker: async () => {
          operations++;
          throw failed;
        },
      }),
    ).rejects.toMatchObject({ cause: failed });
    expect(operations).toBe(1);
    await expect(fs.lstat(options.output)).rejects.toMatchObject({ code: "ENOENT" });
    expect(
      (await fs.readdir(path.dirname(options.output))).some((name) =>
        name.startsWith(".release.staging-"),
      ),
    ).toBe(true);
  });

  it.each(["revision", "dirty-content"])(
    "rejects changed source %s during packaging before finalizing",
    async (change) => {
      const { options } = await fixture();
      const initial = {
        sourceRevision: "a".repeat(40),
        sourceDirty: true,
        sourceStatus: " M src/example.ts\0",
        sourceChangesSha256: "before",
      };
      let state = { ...initial };
      let snapshots = 0;
      const sourceState = async () => {
        snapshots++;
        return { ...state };
      };
      const docker = async (args, runOptions = {}) => {
        expect(snapshots).toBe(1);
        if (args[0] === "image") return `sha256:${"a".repeat(64)} linux/amd64\n`;
        if (runOptions.gzipOutput) {
          await fs.writeFile(runOptions.gzipOutput, gzipSync("docker image fixture"));
          state =
            change === "revision"
              ? { ...state, sourceRevision: "b".repeat(40), sourceDirty: false, sourceStatus: "" }
              : { ...state, sourceChangesSha256: "after" };
        }
      };
      try {
        await packageRelease(options, { docker, sourceState });
        expect.fail("expected changed source failure");
      } catch (error) {
        expect(error.cause.message).toContain("Source changed during Docker packaging");
        expect(error.message).toContain("staging retained");
      }
      expect(snapshots).toBe(2);
      await expect(fs.lstat(options.output)).rejects.toMatchObject({ code: "ENOENT" });
    },
  );

  it.each([false, true])(
    "records unchanged sourceDirty=%s from before the build",
    async (dirty) => {
      const { options } = await fixture();
      const source = {
        sourceRevision: "c".repeat(40),
        sourceDirty: dirty,
        sourceStatus: dirty ? " M source.ts\0" : "",
        sourceChangesSha256: "d".repeat(64),
      };
      const docker = async (args, runOptions = {}) => {
        if (args[0] === "image") return `sha256:${"a".repeat(64)} linux/amd64\n`;
        if (runOptions.gzipOutput)
          await fs.writeFile(runOptions.gzipOutput, gzipSync("docker image fixture"));
      };
      const result = await packageRelease(options, {
        docker,
        sourceState: async () => ({ ...source }),
      });
      expect(result).toMatchObject({
        sourceRevision: source.sourceRevision,
        sourceDirty: dirty,
        sourceChangesSha256: source.sourceChangesSha256,
      });
    },
  );

  it("protects existing output and refuses output inside the input data", async () => {
    const { root, options } = await fixture();
    await fs.mkdir(options.output);
    await fs.writeFile(path.join(options.output, "keep"), "existing", "utf8");
    await expect(packageRelease(options)).rejects.toThrow("Output must not exist");
    expect(await fs.readFile(path.join(options.output, "keep"), "utf8")).toBe("existing");
    await expect(
      packageRelease({ ...options, output: path.join(root, "nested/deeper") }),
    ).rejects.toThrow("outside the dataset root");
    await expect(fs.lstat(path.join(root, "nested"))).rejects.toMatchObject({ code: "ENOENT" });
    const alias = path.join(path.dirname(root), "alias");
    await fs.symlink(root, alias, "dir");
    await expect(
      packageRelease({ ...options, output: path.join(alias, "nested/deeper") }),
    ).rejects.toThrow("outside the dataset root");
  });

  it("refuses symlinks and unrelated files in copied artifact directories", async () => {
    const { dir, options } = await fixture();
    await fs.writeFile(path.join(dir, "textures/.env"), "secret", "utf8");
    try {
      await packageRelease(options);
      expect.fail("expected artifact failure");
    } catch (error) {
      expect(error.cause.message).toContain("Unexpected dataset artifact");
    }
    await fs.rm(path.join(dir, "textures/.env"));
    await fs.symlink(path.join(dir, "recipes.json.gz"), path.join(dir, "textures/outside.png"));
    try {
      await packageRelease(options);
      expect.fail("expected symlink failure");
    } catch (error) {
      expect(error.cause.message).toContain("Expected a regular file");
    }
  });

  it("requires an explicit local image tag and rejects ambiguous CLI arguments", async () => {
    const { options } = await fixture();
    for (const image of [
      "gtnh-planner",
      "UPPER:tag",
      "registry.example:5000/name:tag",
      "registry.example/name:tag",
      "x:tag\nRUN evil",
      "x:",
    ])
      await expect(packageRelease({ ...options, image })).rejects.toThrow("explicit tag");
    expect(() => optionsFromArgs(["--output", "a", "--output", "b"])).toThrow("Usage");
    expect(() => optionsFromArgs(["--output"])).toThrow("Usage");
  });

  it.skipIf(process.platform === "win32")(
    "loads the package and verifies image identity before starting Compose",
    async () => {
      const directory = path.join(temporary, `deploy-${ordinal++}`);
      const bin = path.join(directory, "bin");
      await fs.mkdir(bin, { recursive: true });
      const imageId = `sha256:${"b".repeat(64)}`;
      const log = path.join(directory, "docker.log");
      await fs.copyFile(
        fileURLToPath(new URL("./deploy.sh", import.meta.url)),
        path.join(directory, "deploy.sh"),
      );
      await fs.writeFile(
        path.join(directory, "image-reference.txt"),
        `gtnh-planner:fixture ${imageId}\n`,
        "utf8",
      );
      await fs.writeFile(
        path.join(bin, "docker"),
        `#!/bin/sh
printf '%s\\n' "$*" >> "$DOCKER_LOG"
if [ "$1" = load ]; then exit "\${LOAD_EXIT:-0}"; fi
if [ "$1" = image ]; then printf '%s\\n' "$IMAGE_ID"; fi
`,
        { encoding: "utf8", mode: 0o755 },
      );
      const env = {
        ...process.env,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        DOCKER_LOG: log,
        IMAGE_ID: imageId,
      };
      await execute("sh", [path.join(directory, "deploy.sh")], { env });
      const successful = await fs.readFile(log, "utf8");
      expect(successful.indexOf("load --input")).toBeLessThan(successful.indexOf("image inspect"));
      expect(successful).toContain("up -d --pull never --wait --wait-timeout 600");
      await fs.writeFile(log, "", "utf8");
      await expect(
        execute("sh", [path.join(directory, "deploy.sh")], {
          env: { ...env, IMAGE_ID: "wrong-id" },
        }),
      ).rejects.toThrow();
      expect(await fs.readFile(log, "utf8")).not.toContain("up -d");
      await fs.writeFile(log, "", "utf8");
      await expect(
        execute("sh", [path.join(directory, "deploy.sh")], { env: { ...env, LOAD_EXIT: "23" } }),
      ).rejects.toThrow();
      expect(await fs.readFile(log, "utf8")).not.toContain("image inspect");
    },
  );
});
