import { NextResponse } from "next/server";
import { PORTAL_MODE } from "@/lib/base-path";
import { BOARD_IMAGE_MAX_BYTES, PREVIEW_MAX_HEIGHT, PREVIEW_MAX_WIDTH } from "@/lib/community/types";
import { portalAccountId } from "@/lib/server/session";
import { PLAN_PREVIEW_BUCKET, PNG_DATA_PREFIX, getPlanPreviewPng } from "@/lib/server/plan-preview";
import {
  getCommunityDb,
  getSessionUser,
  isCommunityConfigured,
} from "@/lib/server/community";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The standalone site stores each photograph in its own public
 * bucket AT the plan's id — no schema column, no URL to validate: the card
 * route derives the object name from the id it already has, and re-sharing
 * overwrites in place.
 *
 * Owner-only, unlike board-image uploads: this picture becomes the plan's
 * public face in every chat the link is pasted into, so only the person who
 * owns the post gets to stamp it.
 */

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10];

let bucketReady = false;

async function ensureBucket(): Promise<void> {
  if (bucketReady) {
    return;
  }
  const db = getCommunityDb();
  const { data } = await db.storage.getBucket(PLAN_PREVIEW_BUCKET);
  if (!data) {
    const { error } = await db.storage.createBucket(PLAN_PREVIEW_BUCKET, {
      public: true,
      fileSizeLimit: BOARD_IMAGE_MAX_BYTES,
    });
    if (error && !/already exists/i.test(error.message)) {
      throw new Error(`Preview storage bucket could not be created: ${error.message}`);
    }
  }
  bucketReady = true;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ planId: string }> },
) {
  if (!isCommunityConfigured()) {
    return NextResponse.json({ error: "Community hub is not configured." }, { status: 503 });
  }

  try {
    const { planId } = await params;
    const sessionUser = await getSessionUser(request);
    if (!sessionUser) {
      return NextResponse.json({ error: "Sign in to update your post." }, { status: 401 });
    }

    const db = getCommunityDb();
    const { data: existing, error: lookupError } = await db
      .from("community_plans")
      .select("id,user_id")
      .eq("id", planId)
      .maybeSingle<{ id: string; user_id: string | null }>();

    if (lookupError) return NextResponse.json({ error: "Preview lookup failed." }, { status: 503 });
    if (!existing) {
      return NextResponse.json({ error: "Plan not found." }, { status: 404 });
    }
    if (existing.user_id !== sessionUser.id && !sessionUser.is_admin) {
      return NextResponse.json({ error: "You don't own this post." }, { status: 403 });
    }

    const form = await request.formData();
    const file = form.get("image");
    if (!(file instanceof Blob)) {
      return NextResponse.json({ error: "No image in the upload." }, { status: 400 });
    }
    if (file.size > BOARD_IMAGE_MAX_BYTES) {
      return NextResponse.json(
        { error: "That preview is too big: the limit is 4 MB." },
        { status: 413 },
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.length < 8 || !PNG_MAGIC.every((byte, index) => bytes[index] === byte)) {
      return NextResponse.json({ error: "The preview must be a PNG." }, { status: 415 });
    }

    if (PORTAL_MODE) {
      // 读取 IHDR，避免卡片渲染器按不受限的图片尺寸分配内存。
      if (bytes.length < 33 || bytes.readUInt32BE(8) !== 13 || bytes.toString("latin1", 12, 16) !== "IHDR") {
        return NextResponse.json({ error: "The preview must be a PNG." }, { status: 415 });
      }
      const width = bytes.readUInt32BE(16);
      const height = bytes.readUInt32BE(20);
      if (!width || !height || width > PREVIEW_MAX_WIDTH || height > PREVIEW_MAX_HEIGHT) {
        return NextResponse.json({ error: "Invalid preview size." }, { status: 400 });
      }
      // 自动截图随图纸一起备份、删除。列表的摘要字段不包含图片。
      const { data, error } = await db.from("community_plans")
        .update({ thumbnail_data_url: PNG_DATA_PREFIX + bytes.toString("base64") })
        .eq("id", planId)
        .eq("user_id", sessionUser.id)
        .select("id")
        .maybeSingle();
      if (error) return NextResponse.json({ error: "Preview upload failed." }, { status: 500 });
      if (!data) return NextResponse.json({ error: "Plan not found." }, { status: 404 });
      return NextResponse.json({ ok: true });
    }

    await ensureBucket();
    // Short cache: the same object name is overwritten on every re-share, so
    // a hot CDN copy must age out quickly enough for updates to show.
    const { error } = await db.storage
      .from(PLAN_PREVIEW_BUCKET)
      .upload(`${existing.id}.png`, bytes, {
        contentType: "image/png",
        cacheControl: "300",
        upsert: true,
      });
    if (error) {
      return NextResponse.json(
        { error: `Preview upload failed: ${error.message}` },
        { status: 500 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Preview upload failed." },
      { status: 500 },
    );
  }
}

/** 门户版允许作者查看未发布图纸的预览。 */
export async function GET(request: Request, context: { params: Promise<{ planId: string }> }) {
  const { planId } = await context.params;
  const png = await getPlanPreviewPng(planId, PORTAL_MODE ? portalAccountId(request.headers) : undefined);
  if (!png) {
    return NextResponse.json({ error: "No preview." }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      // Re-sharing overwrites in place, so a short cache keeps it honest.
      "Cache-Control": PORTAL_MODE ? "private, no-store" : "public, max-age=300",
    },
  });
}
