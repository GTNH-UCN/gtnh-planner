import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { PNG } from "pngjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  datasetEntries,
  readDatasetJson,
  rewriteDatasetJson,
  writeAtomic,
} from "../dataset-pipeline/scripts/dataset-json-stream.mjs";
import { writeDatasetJson } from "../dataset-pipeline/scripts/dataset-json-writer.mjs";
import { computeDatasetChecksum } from "../dataset-pipeline/scripts/dataset-checksum.mjs";
import { reformatDataset } from "./reformat-dataset.mjs";
import { buildDataset } from "./build-dataset.mjs";
import { repairDatasetIcons, walkObjects } from "./dataset-artifacts.mjs";
import { validateDatasetVersion } from "./validate-dataset.mjs";
import { packDataset } from "./pack-dataset.mjs";
import { clearAssetHints } from "./clear-asset-hints.mjs";

let folder;
let built;
let fixture;
let ordinal = 0;
const version = "local-fixture";
const execute = promisify(execFile);
const runtimeCalculation = {
  status: "computed",
  oracleEligible: true,
  strict: true,
  variants: [{ durationTicks: 7, eut: 13, outputs: [{ kind: "fluid", id: "oxygen", amount: 23 }] }],
};

beforeAll(async () => {
  folder = await fs.mkdtemp(path.join(os.tmpdir(), "dataset-tools-"));
  const rendered = path.join(folder, "rendered");
  await fs.mkdir(rendered);
  for (const [name, alpha] of [
    ["oxygen", 17],
    ["plate", 255],
  ]) {
    const png = new PNG({ width: 4, height: 4 });
    for (const index of [5, 6, 9, 10]) png.data.set([0, 31, 40, alpha], index * 4);
    await fs.writeFile(path.join(rendered, `${name}-111111111111.png`), PNG.sync.write(png));
  }
  const oxygen = {
    kind: "fluid",
    id: "oxygen",
    displayName: "氧气",
    iconPath: `/datasets/gtnh/${version}/textures/rendered/oxygen-111111111111.png`,
  };
  const plate = {
    kind: "item",
    id: "plate",
    displayName: "钢板",
    iconPath: `/datasets/gtnh/${version}/textures/rendered/plate-111111111111.png`,
  };
  fixture = {
    schemaVersion: 1,
    datasetVersionId: version,
    gtnhVersion: "test",
    generatedAt: "2026-12-03T00:00:00.000Z",
    sourceInfo: { sourceId: "test", notes: '中文😀\\"' },
    resources: [plate, oxygen],
    recipes: [
      {
        id: "recipe-1",
        kind: "machine",
        name: "钢板与氧气",
        machineType: "Chemical Reactor",
        minimumTier: "LV",
        durationTicks: 20,
        eut: 30,
        inputs: [{ ...plate, amount: 1 }],
        outputs: [{ ...oxygen, amount: 1 }],
        runtimeCalculation,
      },
    ],
    oreDictionary: Object.fromEntries(
      Array.from({ length: 33 }, (_, index) => [`key${index}`, ["plate"]]),
    ),
    recipeMaps: ["Chemical Reactor"],
    recipeMapIcons: [{ recipeMap: "Chemical Reactor", resource: plate }],
    machineHandlerIcons: [
      { familyId: "handler", resource: plate, tiers: [{ tier: "LV", resource: oxygen }] },
    ],
    unknownFutureField: { nested: ["不丢失", { runtimeCalculation: { keep: true } }] },
  };
  const source = path.join(folder, "source.json");
  await fs.writeFile(source, JSON.stringify(fixture), "utf8");
  built = path.join(folder, "built");
  await buildDataset({
    dataset: source,
    "rendered-icons": rendered,
    "output-root": built,
    version,
    label: "test",
  });
}, 30_000);

afterAll(async () => {
  if (folder) await fs.rm(folder, { recursive: true, force: true });
});

async function copyBuilt() {
  const root = path.join(folder, `copy-${ordinal++}`);
  await fs.cp(built, root, { recursive: true });
  return { root, dir: path.join(root, version) };
}

describe("lossless streaming JSON", () => {
  it("preserves Chinese across UTF-8 chunk boundaries, runtime data, 33 keys and unknown fields", async () => {
    const source = path.join(folder, "boundaries.json");
    const target = path.join(folder, "boundaries.out.json.gz");
    await fs.writeFile(source, `\uFEFF${JSON.stringify(fixture, null, 2)}`, "utf8");
    await reformatDataset(source, target, { highWaterMark: 1 });
    expect(await readDatasetJson(target)).toEqual(fixture);
  });

  it("preserves Chinese split at the old 1MiB buffer boundary", async () => {
    const source = path.join(folder, "one-mib.json");
    const target = path.join(folder, "one-mib.out.json");
    const prefix = '{"name":"';
    const name = "a".repeat((1 << 20) - prefix.length - 1) + "钢板";
    await fs.writeFile(source, prefix + name + '"}', "utf8");
    await reformatDataset(source, target, { highWaterMark: 1 << 20 });
    expect((await readDatasetJson(target)).name).toBe(name);
  });

  it("keeps the old formatter CLI lossless", async () => {
    const source = path.join(folder, "source.json");
    const output = path.join(folder, "legacy.json");
    execFileSync(process.execPath, ["tools/local/reformat-strip.mjs", source, output]);
    expect(await readDatasetJson(output)).toEqual(fixture);
  });

  it.each(['{"a":[1,]}', '{"a":1} trailing', '{"a":"unterminated}'])(
    "fails on malformed JSON without replacing output: %s",
    async (invalid) => {
      const source = path.join(folder, `invalid-${ordinal++}.json`);
      const target = source + ".out";
      await fs.writeFile(source, invalid, "utf8");
      await fs.writeFile(target, "original", "utf8");
      await expect(reformatDataset(source, target)).rejects.toThrow();
      expect(await fs.readFile(target, "utf8")).toBe("original");
      expect(
        (await fs.readdir(folder)).some((name) => name.startsWith(`.${path.basename(target)}.`)),
      ).toBe(false);
    },
  );

  it("propagates gzip and output failures while keeping the original", async () => {
    const source = path.join(folder, "broken.json.gz");
    const target = path.join(folder, "existing.json");
    await fs.writeFile(source, gzipSync('{"a":1}').subarray(0, 12));
    await fs.writeFile(target, "original", "utf8");
    await expect(reformatDataset(source, target)).rejects.toThrow();
    await expect(
      writeAtomic(
        target,
        (async function* () {
          yield "part";
          throw new Error("writer failed");
        })(),
      ),
    ).rejects.toThrow("writer failed");
    expect(await fs.readFile(target, "utf8")).toBe("original");
    await expect(
      writeAtomic(path.join(folder, "missing-parent", "out.json"), ["{}"]),
    ).rejects.toThrow();
  });

  it("rejects invalid UTF-8 instead of replacing resource names", async () => {
    const source = path.join(folder, "invalid-utf8.json");
    const output = path.join(folder, "invalid-utf8.out.json");
    await fs.writeFile(
      source,
      Buffer.concat([Buffer.from('{"name":"'), Buffer.from([0xff]), Buffer.from('"}')]),
    );
    await fs.writeFile(output, "original", "utf8");
    await expect(reformatDataset(source, output)).rejects.toThrow();
    expect(await fs.readFile(output, "utf8")).toBe("original");
  });

  it("splits oversized nested containers while parsing ordinary records natively", async () => {
    const source = path.join(folder, "oversized-domain.json");
    const fixture = {
      domains: [
        {
          id: "gregtech",
          recipes: Array.from({ length: 700 }, (_, index) => ({
            id: index,
            name: "钢板".repeat(4000),
          })),
        },
      ],
    };
    await fs.writeFile(source, JSON.stringify(fixture), "utf8");
    expect(await readDatasetJson(source)).toEqual(fixture);
  });
});

describe("isolated dataset build and repair", () => {
  it.each([".json", ".json.gz"])(
    "finalizes streamed nested icons, missing references and atlas colors (%s)",
    async (extension) => {
      const dir = path.join(folder, `finalize-${ordinal++}`);
      const rendered = path.join(dir, "textures/rendered");
      await fs.mkdir(rendered, { recursive: true });
      const original = await fs.readFile(path.join(folder, "rendered/plate-111111111111.png"));
      await fs.writeFile(path.join(rendered, "plate-111111111111.png"), original);
      const { datasetVersionId, ...rest } = structuredClone(fixture);
      // 版本放在末尾，确保第一遍完整消费后才创建最终 URL。
      const dataset = { ...rest, datasetVersionId };
      dataset.resources.push({
        kind: "item",
        id: "atlas-only",
        iconPath: "/independent.png",
        iconAtlas: { dominantColor: "#123456" },
      });
      dataset.recipes[0].runtimeCalculation.variants[0].outputs.push({
        ...dataset.resources[0],
        amount: 3,
      });
      const canonical = path.join(dir, `recipes${extension}`);
      await writeDatasetJson(canonical, dataset);
      await execute(process.execPath, [
        "tools/dataset-pipeline/scripts/finalize-rendered-icons.mjs",
        canonical,
        dir,
      ]);
      const cleaned = await readDatasetJson(canonical);
      const plate = cleaned.resources[0];
      expect(plate.iconPath).toMatch(
        new RegExp(`^/datasets/gtnh/${version}/textures/icons/icon-[a-f0-9]{16}\\.png$`),
      );
      expect(
        await fs.readFile(path.join(dir, "textures/icons", path.basename(plate.iconPath))),
      ).toEqual(original);
      expect(cleaned.recipeMapIcons[0].resource.iconPath).toBe(plate.iconPath);
      expect(cleaned.machineHandlerIcons[0].resource.iconPath).toBe(plate.iconPath);
      expect(cleaned.recipes[0].runtimeCalculation.variants[0].outputs[1]).toMatchObject({
        iconPath: plate.iconPath,
        amount: 3,
      });
      expect(cleaned.resources[1]).not.toHaveProperty("iconPath");
      expect(cleaned.machineHandlerIcons[0].tiers[0].resource).not.toHaveProperty("iconPath");
      expect(cleaned.resources[2]).toEqual({
        kind: "item",
        id: "atlas-only",
        iconPath: "/independent.png",
        dominantColor: "#123456",
      });
      expect(cleaned.recipes[0].runtimeCalculation.variants[0].durationTicks).toBe(7);
      expect(cleaned.unknownFutureField).toEqual(fixture.unknownFutureField);
      expect(cleaned.oreDictionary).toEqual(fixture.oreDictionary);
      await expect(fs.lstat(rendered)).rejects.toMatchObject({ code: "ENOENT" });
    },
  );

  it("validates canonical JSON before deleting existing standalone or rendered icons", async () => {
    const dir = path.join(folder, `invalid-finalize-${ordinal++}`);
    await fs.mkdir(path.join(dir, "textures/rendered"), { recursive: true });
    await fs.mkdir(path.join(dir, "textures/icons"));
    const rendered = path.join(dir, "textures/rendered/keep.png");
    const standalone = path.join(dir, "textures/icons/keep.png");
    await fs.writeFile(rendered, "rendered original", "utf8");
    await fs.writeFile(standalone, "standalone original", "utf8");
    const canonical = path.join(dir, "recipes.json");
    await fs.writeFile(canonical, '{"resources":[],"recipes":[}', "utf8");
    await expect(
      execute(process.execPath, [
        "tools/dataset-pipeline/scripts/finalize-rendered-icons.mjs",
        canonical,
        dir,
      ]),
    ).rejects.toThrow(/SyntaxError/);
    expect(await fs.readFile(rendered, "utf8")).toBe("rendered original");
    expect(await fs.readFile(standalone, "utf8")).toBe("standalone original");
    expect(await fs.readFile(canonical, "utf8")).toBe('{"resources":[],"recipes":[}');
  });

  it("removes an unused rendered directory without rewriting canonical data or existing icons", async () => {
    const dir = path.join(folder, `unused-finalize-${ordinal++}`);
    const rendered = path.join(dir, "textures/rendered");
    await fs.mkdir(rendered, { recursive: true });
    await fs.mkdir(path.join(dir, "textures/icons"));
    await fs.writeFile(path.join(rendered, "unused.png"), "unused", "utf8");
    const standalone = path.join(dir, "textures/icons/keep.png");
    await fs.writeFile(standalone, "standalone original", "utf8");
    const canonical = path.join(dir, "recipes.json");
    const source = JSON.stringify({
      datasetVersionId: version,
      resources: [],
      recipes: [],
      unknown: "保留原文",
    });
    await fs.writeFile(canonical, source, "utf8");
    await execute(process.execPath, [
      "tools/dataset-pipeline/scripts/finalize-rendered-icons.mjs",
      canonical,
      dir,
    ]);
    expect(await fs.readFile(canonical, "utf8")).toBe(source);
    expect(await fs.readFile(standalone, "utf8")).toBe("standalone original");
    await expect(fs.lstat(rendered)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it.each([".json", ".json.gz"])(
    "prunes blank icons and every nested reference with streaming output (%s)",
    async (extension) => {
      const dir = path.join(folder, `prune-${ordinal++}`);
      const rendered = path.join(dir, "rendered");
      await fs.mkdir(rendered, { recursive: true });
      await fs.writeFile(
        path.join(rendered, "blank.png"),
        PNG.sync.write(new PNG({ width: 4, height: 4 })),
      );
      await fs.copyFile(
        path.join(folder, "rendered/plate-111111111111.png"),
        path.join(rendered, "plate.png"),
      );
      const blank = { kind: "item", id: "blank", iconPath: "/textures/rendered/blank.png" };
      const visible = { kind: "item", id: "plate", iconPath: "/textures/rendered/plate.png" };
      const dataset = {
        resources: [blank, visible],
        recipes: [
          {
            id: "recipe",
            outputs: [blank],
            runtimeCalculation: { variants: [{ outputs: [blank] }] },
          },
        ],
        machineHandlerIcons: [{ tiers: [{ resource: blank }] }],
        future: { nested: [blank], notes: "保留未知字段" },
      };
      const canonical = path.join(dir, `recipes${extension}`);
      await writeDatasetJson(canonical, dataset);
      const summary = JSON.parse(
        execFileSync(
          process.execPath,
          ["tools/dataset-pipeline/scripts/prune-blank-rendered-icons.mjs", canonical, rendered],
          { encoding: "utf8", stdio: "pipe" },
        ),
      );
      expect(summary).toEqual({
        scanned: 2,
        removedBlankIcons: 1,
        removedAtlasLikeIcons: 0,
        removedMissingTextureIcons: 0,
        clearedIconPaths: 5,
      });
      const expected = JSON.parse(JSON.stringify(dataset));
      walkObjects(expected, (resource) => {
        if (resource.iconPath === blank.iconPath) delete resource.iconPath;
      });
      expect(await readDatasetJson(canonical)).toEqual(expected);
      expect(await fs.readdir(rendered)).toEqual(["plate.png"]);
    },
  );

  it("rejects malformed dataset JSON before removing any blank icons", async () => {
    const dir = path.join(folder, `invalid-prune-${ordinal++}`);
    const rendered = path.join(dir, "rendered");
    await fs.mkdir(rendered, { recursive: true });
    const blank = PNG.sync.write(new PNG({ width: 4, height: 4 }));
    await fs.writeFile(path.join(rendered, "blank.png"), blank);
    const canonical = path.join(dir, "recipes.json");
    await fs.writeFile(canonical, '{"recipes":[}', "utf8");
    expect(() =>
      execFileSync(
        process.execPath,
        ["tools/dataset-pipeline/scripts/prune-blank-rendered-icons.mjs", canonical, rendered],
        { stdio: "pipe" },
      ),
    ).toThrow(/SyntaxError/);
    expect(await fs.readFile(canonical, "utf8")).toBe('{"recipes":[}');
    expect(await fs.readFile(path.join(rendered, "blank.png"))).toEqual(blank);
  });

  it("builds synchronized artifacts, repairs faint fluid before finalizing, and preserves every field", async () => {
    const dir = path.join(built, version);
    expect(await validateDatasetVersion(dir)).toEqual({ recipes: 1, icons: 2 });
    const dataset = await readDatasetJson(path.join(dir, "recipes.json.gz"));
    expect(dataset.recipes[0].runtimeCalculation).toEqual(runtimeCalculation);
    expect(dataset.oreDictionary).toEqual(fixture.oreDictionary);
    expect(dataset.unknownFutureField).toEqual(fixture.unknownFutureField);
    const tierIcon = dataset.machineHandlerIcons[0].tiers[0].resource.iconPath;
    expect(tierIcon).toContain("/textures/icons/");
    const png = PNG.sync.read(
      await fs.readFile(path.join(dir, "textures/icons", path.posix.basename(tierIcon))),
    );
    expect(png.data[5 * 4 + 3]).toBe(255);
    const manifest = JSON.parse(
      await fs.readFile(path.join(built, "datasets.manifest.json"), "utf8"),
    );
    expect(manifest.versions[0].checksumSha256).toBe(await computeDatasetChecksum(dir));
    expect(await fs.readFile(path.join(folder, "source.json"), "utf8")).toBe(
      JSON.stringify(fixture),
    );
  });

  it("refuses an existing output without touching it", async () => {
    await expect(
      buildDataset({
        dataset: path.join(folder, "source.json"),
        "rendered-icons": path.join(folder, "rendered"),
        "output-root": built,
        version,
        label: "test",
      }),
    ).rejects.toThrow("must not exist");
    expect(await validateDatasetVersion(path.join(built, version))).toMatchObject({ recipes: 1 });
  });

  it("repairs multiline recipe bodies, maps and tier icons in every artifact and refreshes the manifest", async () => {
    const { root, dir } = await copyBuilt();
    for (const name of [
      "recipes.json.gz",
      "resource-index.json.gz",
      "recipes-shards/shard-0000.json.gz",
    ]) {
      const file = path.join(dir, name);
      const data = await readDatasetJson(file);
      for (const value of [data.recipes, data.recipeMapIcons, data.machineHandlerIcons])
        walkObjects(value, (node) => {
          if (node.iconPath) node.iconPath = `/datasets/gtnh/${version}/textures/rendered/old.png`;
        });
      await fs.writeFile(file, gzipSync(JSON.stringify(data, null, 2)));
    }
    const staleChecksum = await computeDatasetChecksum(dir);
    const result = await repairDatasetIcons(dir);
    expect(result.fixed).toBeGreaterThan(0);
    expect(result.dropped).toBe(0);
    expect(await validateDatasetVersion(dir)).toMatchObject({ recipes: 1 });
    const manifest = JSON.parse(
      await fs.readFile(path.join(root, "datasets.manifest.json"), "utf8"),
    );
    expect(manifest.versions[0].checksumSha256).toBe(await computeDatasetChecksum(dir));
    expect(manifest.versions[0].checksumSha256).not.toBe(staleChecksum);
    expect(
      (await readDatasetJson(path.join(dir, "resource-index.json.gz"))).machineHandlerIcons[0]
        .tiers[0].resource.iconPath,
    ).toContain("/textures/icons/");
  });

  it("detects malformed artifacts before rewriting any file", async () => {
    const { dir } = await copyBuilt();
    const canonical = path.join(dir, "recipes.json.gz");
    const before = await fs.readFile(canonical);
    await fs.writeFile(path.join(dir, "recipe-lookup-index.json.gz"), gzipSync('{"broken":'));
    await expect(repairDatasetIcons(dir)).rejects.toThrow();
    expect(await fs.readFile(canonical)).toEqual(before);
  });

  it("detects stale gzip/shards rather than reporting success", async () => {
    const { dir } = await copyBuilt();
    const canonical = path.join(dir, "recipes.json.gz");
    await rewriteDatasetJson(canonical, canonical, (value, entry) => {
      if (entry.key === "recipes") value.eut += 1;
      return value;
    });
    await expect(validateDatasetVersion(dir)).rejects.toThrow("differs from shard");
  });

  it("refuses noncontiguous shard ranges and mismatched shard metadata", async () => {
    const { dir } = await copyBuilt();
    const indexFile = path.join(dir, "recipe-index.json.gz");
    const lookupFile = path.join(dir, "recipe-lookup-index.json.gz");
    for (const file of [indexFile, lookupFile]) {
      const data = await readDatasetJson(file);
      data.shards[0].start = 123;
      data.shards[0].end = 456;
      await writeDatasetJson(file, data);
    }
    await expect(validateDatasetVersion(dir)).rejects.toThrow("contiguous");
    for (const file of [indexFile, lookupFile]) {
      const data = await readDatasetJson(file);
      data.shards[0].start = 0;
      data.shards[0].end = 1;
      await writeDatasetJson(file, data);
    }
    const shardFile = path.join(dir, "recipes-shards/shard-0000.json.gz");
    const shard = await readDatasetJson(shardFile);
    shard.shardIndex = 12;
    await writeDatasetJson(shardFile, shard);
    await expect(validateDatasetVersion(dir)).rejects.toThrow("metadata");
  });

  it("validates atlas files and clears only unresolved asset hints explicitly", async () => {
    const { dir } = await copyBuilt();
    const catalogFile = path.join(dir, "resource-index.json.gz");
    const catalog = await readDatasetJson(catalogFile);
    catalog.resources[0].iconAtlas = { imagePath: `/datasets/gtnh/${version}/missing.png` };
    await writeDatasetJson(catalogFile, catalog);
    await expect(validateDatasetVersion(dir)).rejects.toThrow();
    const source = path.join(folder, "asset-hints.json");
    const value = {
      resources: [
        { kind: "item", id: "aspect", iconPath: "asset:thaumcraft:textures/aspects/aer.png" },
        { kind: "item", id: "plate", iconPath: "valid-url" },
      ],
      recipes: [
        {
          outputs: [
            { kind: "item", id: "aspect", iconPath: "asset:thaumcraft:textures/aspects/aer.png" },
          ],
          runtimeCalculation,
        },
      ],
    };
    await fs.writeFile(source, JSON.stringify(value), "utf8");
    expect(await clearAssetHints(source)).toEqual({
      clearedAssetIconReferences: 2,
      unresolvedAssets: ["asset:thaumcraft:textures/aspects/aer.png"],
    });
    const cleaned = await readDatasetJson(source);
    expect(cleaned.resources[0]).toEqual({ kind: "item", id: "aspect" });
    expect(cleaned.resources[1].iconPath).toBe("valid-url");
    expect(cleaned.recipes[0].runtimeCalculation).toEqual(runtimeCalculation);
  });

  it("accepts shipped /nei/ assets independently of the caller's working directory", async () => {
    const { dir } = await copyBuilt();
    const catalogFile = path.join(dir, "resource-index.json.gz");
    const catalog = await readDatasetJson(catalogFile);
    catalog.resources[0].iconPath = "/nei/thaumcraft/aspects/aer.png";
    await writeDatasetJson(catalogFile, catalog);
    expect(await validateDatasetVersion(dir)).toEqual({ recipes: 1, icons: 3 });
    await execute(
      process.execPath,
      [fileURLToPath(new URL("./validate-dataset.mjs", import.meta.url)), dir],
      { cwd: folder },
    );
  });

  it("repairs stale rendered references from validated shipped /nei/ catalog icons", async () => {
    const { dir } = await copyBuilt();
    const icon = "/nei/thaumcraft/aspects/aer.png";
    const catalogFile = path.join(dir, "resource-index.json.gz");
    const catalog = await readDatasetJson(catalogFile);
    catalog.resources[0].iconPath = icon;
    await writeDatasetJson(catalogFile, catalog);
    for (const name of [
      "recipes.json.gz",
      "recipe-index.json.gz",
      "recipes-shards/shard-0000.json.gz",
    ]) {
      const file = path.join(dir, name);
      await rewriteDatasetJson(file, file, (value) => {
        walkObjects(value, (node) => {
          if (node.kind === "item" && node.id === "plate")
            node.iconPath = `/datasets/gtnh/${version}/textures/rendered/old.png`;
        });
        return value;
      });
    }
    expect((await repairDatasetIcons(dir)).fixed).toBeGreaterThan(0);
    const repaired = await readDatasetJson(path.join(dir, "recipes.json.gz"));
    expect(repaired.recipes[0].inputs[0].iconPath).toBe(icon);
    expect(repaired.recipeMapIcons[0].resource.iconPath).toBe(icon);
    expect(repaired.machineHandlerIcons[0].resource.iconPath).toBe(icon);
    const shard = await readDatasetJson(path.join(dir, "recipes-shards/shard-0000.json.gz"));
    expect(shard.recipes[0]).toEqual(repaired.recipes[0]);
    expect(await validateDatasetVersion(dir)).toMatchObject({ recipes: 1 });
  });

  it("rejects escaping static catalog icons before rewriting any repair artifacts", async () => {
    const { dir } = await copyBuilt();
    const canonical = path.join(dir, "recipes.json.gz");
    const original = await fs.readFile(canonical);
    const catalogFile = path.join(dir, "resource-index.json.gz");
    const catalog = await readDatasetJson(catalogFile);
    catalog.resources[0].iconPath = "/nei/../../package.json";
    await writeDatasetJson(catalogFile, catalog);
    const catalogBefore = await fs.readFile(catalogFile);
    await expect(repairDatasetIcons(dir)).rejects.toThrow("Static icon escapes /nei/");
    expect(await fs.readFile(canonical)).toEqual(original);
    expect(await fs.readFile(catalogFile)).toEqual(catalogBefore);
  });

  it.each([
    "/nei/thaumcraft/aspects/__missing__.png",
    "/nei/../../package.json",
    "/nei/../favicon.ico",
    "/nei/thaumcraft/aspects",
    "https://example.com/nei/thaumcraft/aspects/aer.png",
  ])("rejects missing, escaping or external static icon paths: %s", async (icon) => {
    const { dir } = await copyBuilt();
    const catalogFile = path.join(dir, "resource-index.json.gz");
    const catalog = await readDatasetJson(catalogFile);
    catalog.resources[0].iconPath = icon;
    await writeDatasetJson(catalogFile, catalog);
    await expect(validateDatasetVersion(dir)).rejects.toThrow();
  });

  it("does not treat a missing source as an empty valid dataset", async () => {
    await expect(
      (async () => {
        for await (const entry of datasetEntries(path.join(folder, "absent.json.gz"))) void entry;
      })(),
    ).rejects.toThrow();
  });
});

describe("validated packaging", () => {
  it.skipIf(process.platform === "win32")("rejects a parent-directory alias into the dataset before validation or writes", async () => {
    const root = path.join(folder, `alias-root-${ordinal++}`);
    const version = path.join(root, "version");
    await fs.mkdir(version, { recursive: true });
    const source = path.join(version, "recipes.json.gz");
    await fs.writeFile(source, "original source", "utf8");
    const alias = path.join(folder, `archive-alias-${ordinal++}`);
    await fs.symlink(version, alias, "dir");
    await expect(packDataset(root, path.join(alias, "recipes.json.gz")))
      .rejects.toThrow("Archive must be outside the dataset root.");
    expect(await fs.readFile(source, "utf8")).toBe("original source");
    expect(await fs.readdir(version)).toEqual(["recipes.json.gz"]);
  });

  it.skipIf(process.platform === "win32").each([0, 17])(
    "drains archive listings beyond 1 MiB and checks tar exit status (%s)",
    async (status) => {
      const { root } = await copyBuilt();
      const bin = path.join(folder, `tar-bin-${ordinal++}`);
      await fs.mkdir(bin);
      await fs.writeFile(
        path.join(bin, "tar"),
        `#!${process.execPath}\n` +
          `
const fs = require("node:fs");
if (process.argv[2] === "-cf") fs.writeFileSync(process.argv[3], "new archive");
else {
  fs.writeSync(2, "listing status ${status}");
  process.stdout.end("x".repeat(2 * 1024 * 1024), () => { process.exitCode = ${status}; });
}
`,
        { mode: 0o755 },
      );
      const archive = path.join(folder, `large-list-${ordinal++}.tar`);
      await fs.writeFile(archive, "old archive", "utf8");
      const previousPath = process.env.PATH;
      process.env.PATH = `${bin}${path.delimiter}${previousPath ?? ""}`;
      try {
        if (status === 0)
          await expect(packDataset(root, archive)).resolves.toMatchObject({ archive, versions: 1 });
        else await expect(packDataset(root, archive)).rejects.toThrow("listing status 17");
        expect(await fs.readFile(archive, "utf8")).toBe(
          status === 0 ? "new archive" : "old archive",
        );
        expect(
          (await fs.readdir(folder)).some((name) => name.startsWith(`.${path.basename(archive)}.`)),
        ).toBe(false);
      } finally {
        if (previousPath === undefined) delete process.env.PATH;
        else process.env.PATH = previousPath;
      }
    },
  );

  it("packages a validated dataset and preserves an old archive when validation fails", async () => {
    const { root, dir } = await copyBuilt();
    const archive = path.join(folder, "dataset.tar");
    await packDataset(root, archive);
    const archiveBefore = await fs.readFile(archive);
    const catalog = await readDatasetJson(path.join(dir, "resource-index.json.gz"));
    catalog.generatedAt = "changed";
    await writeDatasetJson(path.join(dir, "resource-index.json.gz"), catalog);
    await expect(packDataset(root, archive)).rejects.toThrow("Stale manifest checksum");
    expect(await fs.readFile(archive)).toEqual(archiveBefore);
  });
});
