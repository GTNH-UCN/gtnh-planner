import { PNG } from "pngjs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const state = vi.hoisted(() => ({
  portal: true,
  read: vi.fn(),
  plan: vi.fn(),
  preview: vi.fn(),
}));
vi.mock("node:fs/promises", () => ({ readFile: state.read }));
vi.mock("@/lib/base-path", () => ({
  BASE_PATH: "/planner",
  get PORTAL_MODE() {
    return state.portal;
  },
}));
vi.mock("@/lib/server/plan-preview", () => ({
  getPublicPlanRow: state.plan,
  getPlanPreviewPng: state.preview,
}));
vi.mock("next/og", () => ({
  ImageResponse: class extends Response {
    constructor(element: React.ReactNode, options: ResponseInit) {
      super(renderToStaticMarkup(element), options);
    }
  },
}));

const manifest = {
  schemaVersion: 1,
  baselineId: "local-2.9.2",
  legacyId: "local-2.9.2-personal-v1",
  baselineChecksum: "a".repeat(64),
  revision: "b".repeat(64),
};
const original = "icon-0123456789abcdef.png";
const replacement = "item-" + "c".repeat(64) + ".png";
const icon = {
  iconPath: "/datasets/gtnh/local-2.9.2/textures/icons/" + original,
  kind: "item",
  resourceId: "test:steel",
};
const account = "00000000-0000-0000-0000-000000000001";
const otherAccount = "00000000-0000-0000-0000-000000000002";
function pixel(value: number) {
  const png = new PNG({ width: 1, height: 1 });
  png.data.set([value, 0, 0, 255]);
  return PNG.sync.write(png);
}

let baselineChecksum: string;
let modernity: Buffer;
beforeEach(() => {
  vi.clearAllMocks();
  state.portal = true;
  baselineChecksum = manifest.baselineChecksum;
  modernity = pixel(2);
  state.plan.mockResolvedValue({ dataset_version: manifest.baselineId, icon });
  state.preview.mockResolvedValue(undefined);
  state.read.mockImplementation(async (file: string) => {
    const path = file.replaceAll("\\", "/");
    if (path.endsWith(".ttf")) return Buffer.alloc(1);
    if (path.endsWith("datasets.manifest.json"))
      return JSON.stringify({
        versions: [{ id: manifest.baselineId, checksumSha256: baselineChecksum }],
      });
    if (path.endsWith("manifest.json")) return JSON.stringify(manifest);
    if (path.endsWith("forward.json")) return JSON.stringify({ [original]: replacement });
    if (path.endsWith("legacy.json"))
      return JSON.stringify([[replacement, "item", icon.resourceId, "", original, null]]);
    if (path.endsWith("icons/" + original)) return pixel(1);
    if (path.endsWith("images/" + replacement)) return modernity;
    throw new Error("Unknown file " + path);
  });
});

async function card(
  texture: string | null = "modernity",
  identity = account,
  footer = "Open the link",
) {
  const headers = new Headers({ "X-Planner-Account-Id": identity });
  if (texture !== null) headers.set("X-Planner-Texture-Pack", texture);
  const request = new Request("https://test.invalid/planner/api/community/plans/test/card", {
    headers,
  });
  const result = await GET(request, { params: Promise.resolve({ planId: "test" }) });
  if (state.portal) expect(result.headers.get("cache-control")).toBe("private, no-store");
  const html = await result.text();
  expect(html).toContain(footer);
  const src = html.match(/src="data:image\/png;base64,([^"]+)"/u)![1];
  const { data } = PNG.sync.read(Buffer.from(src, "base64"));
  return data[(data.length - 4) / 2];
}

it("动态封面仅按受信网关为当前查看者选择物品图，独立站不读取材质头", async () => {
  expect(await card()).toBe(2);
  expect(await card("vanilla", otherAccount)).toBe(1);
  expect(await card()).toBe(2);
  expect(await card(null, account, "Could not sync Portal textures")).toBe(1);
  expect(await card("", account, "Could not sync Portal textures")).toBe(1);
  state.portal = false;
  expect(await card()).toBe(1);
});

it("缺少账号时不读图纸或预览，即使请求携带材质头", async () => {
  const request = new Request("https://test.invalid/planner/api/community/plans/test/card", {
    headers: { "X-Planner-Texture-Pack": "modernity" },
  });
  const result = await GET(request, { params: Promise.resolve({ planId: "test" }) });
  expect(result.status).toBe(401);
  expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(state.plan).not.toHaveBeenCalled();
  expect(state.preview).not.toHaveBeenCalled();
});

it("覆盖图损坏、基线不匹配或无映射时使用原图，旧版封面按物品身份反查", async () => {
  modernity = Buffer.from("broken");
  expect(await card()).toBe(1);
  modernity = pixel(2);
  baselineChecksum = "f".repeat(64);
  expect(await card("modernity", account, "Modernity unavailable for this dataset")).toBe(1);
  baselineChecksum = manifest.baselineChecksum;
  state.plan.mockResolvedValueOnce({
    dataset_version: manifest.baselineId,
    icon: { ...icon, kind: "fluid" },
  });
  expect(await card()).toBe(1);
  state.plan.mockResolvedValue({
    dataset_version: manifest.legacyId,
    icon: {
      ...icon,
      iconPath: "/datasets/gtnh/" + manifest.legacyId + "/textures/icons/" + replacement,
    },
  });
  expect(await card("vanilla")).toBe(1);
  expect(await card()).toBe(2);
});

it("已有预览时保留作者截图，不读取任何材质", async () => {
  state.preview.mockResolvedValue(pixel(3));
  expect(await card()).toBe(3);
  expect(state.read.mock.calls.every(([path]) => path.endsWith(".ttf"))).toBe(true);
});
