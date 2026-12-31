import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { PNG } from "pngjs";
import { proxy } from "@/proxy";
import { fetchWithDbTimeout, getCommunityDb, getSessionUser, isAdminRequest, makeSessionToken } from "@/lib/server/community";
import { openLocalDatabase, type LocalDatabase } from "@/lib/server/local-db/database";
import { useInProcessLocalDb } from "@/lib/server/local-db/client";
import { getPublicPlanRow } from "@/lib/server/plan-preview";
import * as me from "./auth/me/route";
import * as plans from "./plans/route";
import * as post from "./plans/[planId]/route";
import * as download from "./plans/[planId]/download/route";
import * as preview from "./plans/[planId]/preview/route";
import * as comments from "./plans/[planId]/comments/route";
import * as comment from "./plans/[planId]/comments/[commentId]/route";
import * as vote from "./plans/[planId]/vote/route";
import * as blueprints from "../blueprints/route";
import * as blueprint from "../blueprints/[blueprintId]/route";
import * as publishing from "../blueprints/[blueprintId]/publish/route";

vi.mock("@/lib/base-path", async (original) => ({
  ...await original<typeof import("@/lib/base-path")>(),
  PORTAL_MODE: true,
}));

const alice = "11111111-2222-4333-8444-555555555555";
const bob = "22222222-2222-4333-8444-555555555555";
const plan = JSON.parse(readFileSync("examples/biodiesel-demo.json", "utf8"));
const url = "https://portal.test/api/community";
const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) });
function request(id: string, method = "GET", body?: unknown, path = "") {
  return new Request(url + path, {
    method,
    headers: {
      "x-planner-account-id": id,
      ...(id === alice && { "x-planner-player-name": "Alice" }),
    },
    body: body instanceof FormData ? body : JSON.stringify(body),
  });
}

let local: LocalDatabase;
beforeAll(async () => {
  vi.stubEnv("LOCAL_DB", "1");
  vi.stubEnv("COMMUNITY_HASH_SALT", "portal-test-salt");
  vi.stubEnv("COMMUNITY_ADMIN_TOKEN", "standalone-only");
  local = await openLocalDatabase();
  useInProcessLocalDb(local.handle);
}, 60000);

afterAll(async () => {
  useInProcessLocalDb(undefined);
  await local?.close();
  vi.unstubAllEnvs();
});

it("仅开放受网关保护的社区和蓝图，不接受独立版的会话或管理令牌", async () => {
  const headers = { "x-planner-account-id": alice };
  for (const path of ["library", "library/designs/demo", "accounts/search", "community/images",
    "community/auth/login", "community/auth/register", "community/auth/logout", "feedback"]) {
    expect(proxy(new NextRequest("https://portal.test/api/" + path, { headers }))?.status).toBe(404);
  }
  for (const path of ["community/plans", "community/plans/post/preview", "community/auth/me", "blueprints"]) {
    const target = "https://portal.test/api/" + path;
    expect(proxy(new NextRequest(target))?.status).toBe(401);
    expect(proxy(new NextRequest(target, { headers }))?.headers.get("cache-control")).toContain("no-store");
  }
  const forged = new Request(url, { headers: {
    "x-planner-account-id": alice + "," + bob,
    "x-admin-token": "standalone-only",
    cookie: `gtnh_session=${makeSessionToken(alice)}`,
  } });
  expect(await getSessionUser(forged)).toBeUndefined();
  expect(isAdminRequest(forged)).toBe(false);
});

it("内网服务重启时返回可重试的错误，不回传内部地址", async () => {
  const result = await fetchWithDbTimeout("http://planner-rest:3000", {}, 1000, async () => {
    throw new TypeError("Connection refused: planner-rest:3000");
  });
  expect(result.status).toBe(504);
  expect(await result.text()).not.toContain("planner-rest");
});

it("并发首次访问共用一个账号，改名和重名不改变归属，旧版页面不自动登录", async () => {
  expect(await (await me.GET(request(alice))).json()).toEqual({ user: null });
  const login = () => me.GET(request(alice, "GET", undefined, "/auth/me?portal=1"));
  for (const response of await Promise.all([login(), login()])) {
    expect(await response.json()).toEqual({ user: { username: "Alice", isAdmin: false } });
    expect(response.headers.has("set-cookie")).toBe(false);
  }
  const renamed = request(alice);
  renamed.headers.set("x-planner-player-name", "Bob");
  expect(await getSessionUser(renamed)).toEqual({ id: alice, username: "Bob", is_admin: false });
  const other = request(bob);
  other.headers.set("x-planner-player-name", "Bob");
  expect((await getSessionUser(other))?.id).toBe(bob);
  other.headers.set("x-planner-player-name", "private@example.org");
  expect((await getSessionUser(other))?.username).toMatch(/^成员_[0-9a-f]{10}$/);
  const { data } = await getCommunityDb().from("community_users").select("id").in("id", [alice, bob]);
  expect(data).toHaveLength(2);
});

it("发布、更新、撤回与删除对原图、截图、评论及投票使用同一权限", async () => {
  const result = await plans.POST(request(alice, "POST", { name: "生物柴油", plan, deviceId: "a" }));
  const created = await result.json();
  expect(result.status, JSON.stringify(created)).toBe(201);
  const planId = created.id;
  const route = params({ planId });
  const photo = new FormData();
  const png = PNG.sync.write(new PNG({ width: 2, height: 2 }));
  photo.set("image", new Blob([new Uint8Array(png.subarray(0, 8))], { type: "image/png" }));
  expect((await preview.POST(request(alice, "POST", photo), route)).status).toBe(415);
  const tooWide = PNG.sync.write(new PNG({ width: 1601, height: 1 }));
  photo.set("image", new Blob([new Uint8Array(tooWide)], { type: "image/png" }));
  expect((await preview.POST(request(alice, "POST", photo), route)).status).toBe(400);
  photo.set("image", new Blob([new Uint8Array(png)], { type: "image/png" }));
  expect((await preview.POST(request(bob, "POST", photo), route)).status).toBe(403);
  expect((await preview.POST(request(alice, "POST", photo), route)).status).toBe(200);
  const picture = await preview.GET(request(bob), route);
  expect(picture.headers.get("cache-control")).toContain("no-store");
  expect(Buffer.from(await picture.arrayBuffer())).toEqual(png);
  const list = await (await plans.GET(request(bob))).json();
  expect(list.plans).toContainEqual(expect.objectContaining({ id: planId, authorName: "Alice", isMine: false }));
  expect(JSON.stringify(list)).not.toContain("data:image/png");
  expect((await post.PUT(request(bob, "PUT", { name: "other" }), route)).status).toBe(403);
  expect((await post.DELETE(request(bob, "DELETE"), route)).status).toBe(403);
  expect((await download.POST(request(bob, "POST"), route)).status).toBe(200);
  const ballot = () => vote.POST(request(bob, "POST", { value: 1 }), route);
  expect((await ballot()).status).toBe(200);
  const reply = () => comments.POST(request(bob, "POST", { body: "测试" }), route);
  const commentId = (await (await reply()).json()).comment.id;
  const update = (body: unknown) => post.PUT(request(alice, "PUT", body), route);
  expect((await update({ name: "更新", isPublic: false })).status).toBe(200);
  expect(await getPublicPlanRow(planId)).toBeUndefined();
  for (const response of [
    await preview.GET(request(bob), route),
    await download.POST(request(bob, "POST"), route),
    await post.GET(request(bob), route),
    await comments.GET(request(bob), route),
    await comment.DELETE(request(bob, "DELETE"), params({ planId, commentId })),
    await reply(),
    await ballot(),
  ]) expect(response.status).toBe(404);
  expect((await preview.GET(request(alice), route)).status).toBe(200);
  expect((await (await plans.GET(request(bob))).json()).plans.some((p: {id: string}) => p.id === planId)).toBe(false);
  expect((await update({ plan, isPublic: true })).status).toBe(200);
  expect((await preview.GET(request(bob), route)).status).toBe(404);
  expect((await (await post.GET(request(bob), route)).json()).plan).toMatchObject({ id: planId, score: 1, downloads: 1 });
  expect((await post.DELETE(request(alice, "DELETE"), route)).status).toBe(200);
  expect((await download.POST(request(alice, "POST"), route)).status).toBe(404);
}, 30000);

it("局部蓝图默认私有，只有作者能发布和撤回", async () => {
  const payload = { ...plan, annotations: [], storages: [], pockets: [] };
  const saved = await blueprints.POST(request(alice, "POST", { name: "蓝图", payload }));
  const route = params({ blueprintId: (await saved.json()).blueprint.id });
  const read = () => blueprint.GET(request(bob), route);
  const publish = (id: string, publish: boolean) => publishing.POST(request(id, "POST", { publish }), route);
  expect((await read()).status).toBe(404);
  expect((await publish(bob, true)).status).toBe(404);
  expect((await publish(alice, true)).status).toBe(200);
  expect((await read()).status).toBe(200);
  expect((await publish(alice, false)).status).toBe(200);
  expect((await read()).status).toBe(404);
  expect((await blueprint.GET(request(alice), route)).status).toBe(200);
});
