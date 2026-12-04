import path from "node:path";
import { readSoundPack } from "@/lib/sound/pack-source.mjs";

export const runtime = "nodejs";
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  const version = process.env.NEXT_PUBLIC_SOUND_PACK_VERSION;
  if (!version) throw new Error("Sound pack version must be supplied by next.config.");
  return [{ version }];
}

/** 只有与源文件内容相符的版本才能永久缓存。 */
export async function GET(_request: Request, { params }: { params: Promise<{ version: string }> }) {
  const { version } = await params;
  if (!version || version !== process.env.NEXT_PUBLIC_SOUND_PACK_VERSION) {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const pack = readSoundPack(path.join(process.cwd(), "public", "sounds"));
  if (pack.version !== version) {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json(pack, { headers: {
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  } });
}
