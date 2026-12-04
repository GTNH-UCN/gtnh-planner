import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

export const HIGHS_FILE_NAMES = ["highs.js", "highs.wasm"] as const;
const CONTENT_TYPES = {
  "highs.js": "text/javascript; charset=utf-8",
  "highs.wasm": "application/wasm",
};

/** 只提供包内两项求解器资源；固定 URL 每次验证，已核实的内容版本可长期缓存。 */
export async function serveHighsAsset(request: Request, file: string, version?: string): Promise<Response> {
  if (!Object.hasOwn(CONTENT_TYPES, file)) {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  let body: Buffer;
  try {
    const root = path.join(process.cwd(), "node_modules", "highs", "build");
    if (version) {
      const bodies = await Promise.all(HIGHS_FILE_NAMES.map((name) => readFile(path.join(root, name))));
      const hash = createHash("sha256");
      for (const bytes of bodies) hash.update(createHash("sha256").update(bytes).digest());
      if (hash.digest("hex") !== version) {
        return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
      }
      body = bodies[HIGHS_FILE_NAMES.indexOf(file as typeof HIGHS_FILE_NAMES[number])];
    } else {
      body = await readFile(path.join(root, file));
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const etag = `"${createHash("sha256").update(body).digest("hex")}"`;
  const headers = {
    "Content-Type": CONTENT_TYPES[file as keyof typeof CONTENT_TYPES],
    "Cache-Control": version ? "public, max-age=31536000, immutable" : "public, max-age=0, must-revalidate",
    ETag: etag,
  };
  // 版本化响应在构建时生成；固定 URL 的 GET 按 HTTP 弱比较规则验证缓存。
  if (!version && request.headers.get("if-none-match")?.split(",").some((value) => {
    const candidate = value.trim();
    return candidate === "*" || candidate.replace(/^W\//, "") === etag;
  })) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(new Uint8Array(body), { headers });
}
