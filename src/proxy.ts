import { NextResponse, type NextRequest } from "next/server";
import { PORTAL_MODE } from "@/lib/base-path";
import { portalAccountId } from "@/lib/server/session";

export const config = {
  matcher: [
    "/api/community/:path*",
    "/api/blueprints/:path*",
    "/api/library/:path*",
    "/api/accounts/:path*",
    "/api/feedback/:path*",
  ],
};

/** 门户只开放原版社区和蓝图。旧标签页、直接 API 请求也不能启动云同步。 */
export function proxy(request: NextRequest) {
  if (!PORTAL_MODE) return;
  const { pathname } = request.nextUrl;
  if (!portalAccountId(request.headers)) {
    return NextResponse.json({ error: "Portal identity required." }, { status: 401 });
  }
  if (
    pathname !== "/api/community/auth/me" &&
    !pathname.startsWith("/api/community/plans/") &&
    pathname !== "/api/community/plans" &&
    !pathname.startsWith("/api/blueprints/") &&
    pathname !== "/api/blueprints"
  ) {
    return NextResponse.json({ error: "Not available in this deployment." }, { status: 404 });
  }
  const response = NextResponse.next();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
