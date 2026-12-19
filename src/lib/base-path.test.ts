import { afterEach, expect, test, vi } from "vitest";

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

  const { textureUrl } = await import("./base-path");
  expect(textureUrl("/datasets/gtnh/ore.png")).toBe(`${base}/datasets/gtnh/ore.png`);
  expect(textureUrl("/nei/terra.png")).toBe(`${base}/nei/terra.png`);
  expect(textureUrl("data:image/png;base64,AA")).toBe("data:image/png;base64,AA");
  const { sharedPlanLink } = await import("./community/shared-link");
  expect(sharedPlanLink("copper")).toBe(`${origin}${base || "/"}?plan=copper`);
  const { default: manifest } = await import("../app/manifest");
  expect(manifest().start_url).toBe(base || "/");
  expect(manifest().icons?.[0].src).toBe(`${base}/icon-192.png`);
});
