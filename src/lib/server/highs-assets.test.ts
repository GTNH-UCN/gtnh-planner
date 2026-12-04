import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET as legacyGet } from "@/app/api/highs/[file]/route";
import { GET as versionedGet, generateStaticParams } from "@/app/api/highs/assets/[version]/[file]/route";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));
let bodies: Record<string, Buffer<ArrayBuffer>>;
let version: string;
const contentVersion = () => {
  const hash = createHash("sha256");
  for (const file of ["highs.js", "highs.wasm"]) hash.update(createHash("sha256").update(bodies[file]).digest());
  return hash.digest("hex");
};
beforeEach(() => {
  bodies = { "highs.js": Buffer.from("glue-v1"), "highs.wasm": Buffer.from([0, 97, 115, 109]) };
  version = contentVersion();
  vi.stubEnv("NEXT_PUBLIC_HIGHS_ASSET_VERSION", version);
  vi.mocked(readFile).mockReset().mockImplementation(async name => {
    const body = bodies[path.basename(String(name))];
    if (!body) throw Object.assign(new Error("Missing package asset"), { code: "ENOENT" });
    return body;
  });
});
afterEach(() => vi.unstubAllEnvs());

const legacy = (file: string, headers?: HeadersInit) => legacyGet(
  new Request(`https://planner.test/api/highs/${encodeURIComponent(file)}`, { headers }),
  { params: Promise.resolve({ file }) },
);
const versioned = (assetVersion: string, file: string) => versionedGet(
  new Request(`https://planner.test/api/highs/assets/${assetVersion}/${encodeURIComponent(file)}`),
  { params: Promise.resolve({ version: assetVersion, file }) },
);

it.each(["highs.js", "highs.wasm"])("%s 的内容版本路径提供原始字节并长期缓存", async file => {
  const response = await versioned(version, file);
  expect(response.status).toBe(200);
  expect(Buffer.from(await response.arrayBuffer())).toEqual(bodies[file]);
  expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  expect(response.headers.get("content-type")).toBe(file.endsWith("wasm") ? "application/wasm" : "text/javascript; charset=utf-8");
  expect(generateStaticParams()).toEqual(["highs.js", "highs.wasm"].map(file => ({ version, file })));
});

it("错误版本不读取文件，也不能永久缓存 404", async () => {
  const response = await versioned("0".repeat(64), "highs.wasm");
  expect(response.status).toBe(404);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(readFile).not.toHaveBeenCalled();
});

it.each(["highs.js", "highs.wasm"])("%s 内容变化后旧版本不能返回新字节", async file => {
  bodies[file] = Buffer.alloc(bodies[file].length, 120);
  expect((await versioned(version, file)).status).toBe(404);
  const nextVersion = contentVersion();
  expect(nextVersion).not.toBe(version);
  vi.stubEnv("NEXT_PUBLIC_HIGHS_ASSET_VERSION", nextVersion);
  expect((await versioned(nextVersion, file)).status).toBe(200);
  expect((await versioned(version, file)).status).toBe(404);
});

it.each(["../package.json", "constructor", "unknown.wasm"])("拒绝未列出的资源 %s", async file => {
  expect((await legacy(file)).status).toBe(404);
  expect((await versioned(version, file)).status).toBe(404);
  expect(readFile).not.toHaveBeenCalled();
});

it.each(["highs.js", "highs.wasm"])("固定 %s URL 按 ETag 验证，内容相同不重传", async file => {
  const first = await legacy(file);
  const etag = first.headers.get("etag")!;
  expect(first.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
  for (const value of [etag, `W/${etag}`, `"unrelated", ${etag}`, "*"]) {
    const cached = await legacy(file, { "If-None-Match": value });
    expect(cached.status).toBe(304);
    expect(await cached.text()).toBe("");
    expect(cached.headers.get("etag")).toBe(etag);
  }
  bodies[file] = Buffer.alloc(bodies[file].length, 121);
  const changed = await legacy(file, { "If-None-Match": etag });
  expect(changed.status).toBe(200);
  expect(changed.headers.get("etag")).not.toBe(etag);
  expect(Buffer.from(await changed.arrayBuffer())).toEqual(bodies[file]);
});

it("缺失包文件时返回不可缓存的 404，其他读取错误不伪装成缺失", async () => {
  delete bodies["highs.wasm"];
  const response = await legacy("highs.wasm");
  expect(response.status).toBe(404);
  expect(response.headers.get("cache-control")).toBe("no-store");
  vi.mocked(readFile).mockRejectedValue(Object.assign(new Error("Permission denied"), { code: "EACCES" }));
  await expect(legacy("highs.js")).rejects.toThrow("Permission denied");
});
