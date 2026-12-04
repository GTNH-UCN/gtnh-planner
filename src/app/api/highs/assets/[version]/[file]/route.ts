import { HIGHS_FILE_NAMES, serveHighsAsset } from "@/lib/server/highs-assets";

export const runtime = "nodejs";
export const dynamic = "force-static";
export const dynamicParams = false;

/** next.config 从实际包内容计算版本；无需生成或提交额外源码文件。 */
export function generateStaticParams() {
  const version = process.env.NEXT_PUBLIC_HIGHS_ASSET_VERSION;
  if (!version) throw new Error("HiGHS asset version must be supplied by next.config.");
  return HIGHS_FILE_NAMES.map((file) => ({ version, file }));
}

/** 旧版本或伪造版本不得拿到新文件，避免永久缓存错误的内容。 */
export async function GET(request: Request, { params }: { params: Promise<{ version: string; file: string }> }) {
  const { version, file } = await params;
  if (!version || version !== process.env.NEXT_PUBLIC_HIGHS_ASSET_VERSION) {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return serveHighsAsset(request, file, version);
}
