import { serveHighsAsset } from "@/lib/server/highs-assets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 兼容旧 worker 的固定 URL；文件改变后通过 ETag 立即失效。 */
export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  return serveHighsAsset(request, file);
}
