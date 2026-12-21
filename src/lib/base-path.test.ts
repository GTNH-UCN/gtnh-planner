import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("@/lib/server/plan-preview", () => ({
  getPublicPlanRow: async () => undefined,
  getPlanPreviewPng: async () => undefined,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

test.each(["", "/planner"])("独立部署与子路径下的链接、数据及图标使用同一前缀 %s", async (base) => {
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", base);
  const origin = "https://factory.example";
  vi.stubGlobal("window", { location: { origin, search: "" } });
  const request = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal("fetch", request);
  const { initRecipeDatasetVersion } = await import("./datasets/browser-loader");
  await initRecipeDatasetVersion("", { id: "local-2.9.2" } as import("./datasets/types").DatasetVersion);
  expect(new URL(request.mock.calls[0][0]).pathname).toBe(`${base}/api/datasets/local-2.9.2/catalog`);
  expect(new URL(request.mock.calls[0][0]).searchParams.get("catalogVersion")).toBe("3");

  const { textureUrl } = await import("./base-path");
  expect(textureUrl("/datasets/gtnh/ore.png")).toBe(`${base}/datasets/gtnh/ore.png`);
  expect(textureUrl("/nei/terra.png")).toBe(`${base}/nei/terra.png`);
  expect(textureUrl("data:image/png;base64,AA")).toBe("data:image/png;base64,AA");
  const { sharedPlanLink } = await import("./community/shared-link");
  expect(sharedPlanLink("copper")).toBe(`${origin}${base || "/"}?plan=copper`);
  const { planCodeLink } = await import("./import-export/plan-code");
  expect(planCodeLink("gtnh1.demo", origin)).toBe(`${origin}${base || "/"}#p=gtnh1.demo`);
  const { default: manifest } = await import("../app/manifest");
  expect(manifest().start_url).toBe(base || "/");
  expect(manifest().icons?.[0].src).toBe(`${base}/icon-192.png`);
});

test.each(["", "/planner"])("分享预览回退留在访问者使用的主机 %s", async (base) => {
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", base);
  const { GET } = await import("../app/api/community/plans/[planId]/card/route");
  const response = await GET(new Request(`http://localhost:3000${base}/api/community/plans/demo/card`), {
    params: Promise.resolve({ planId: "demo" }),
  });
  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe(`${base}/opengraph-image.png`);
});

test("RecipeNode 中的工业农场立绘使用 BASE_PATH 前缀", () => {
  const source = readFileSync(
    path.join(process.cwd(), "src", "components", "flow", "RecipeNode.tsx"),
    "utf8",
  );
  expect(source).toContain("`${BASE_PATH}/power-art/industrial-farm.png`");
  expect(source).not.toContain('"/power-art/industrial-farm.png"');
});
