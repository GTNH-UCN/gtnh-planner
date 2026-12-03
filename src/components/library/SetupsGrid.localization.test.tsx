// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { listCommunityPlans } from "@/lib/community/client";
import type { CommunityPlanSort, CommunityPlanSummary } from "@/lib/community/types";
import type { SetupFilters } from "./SetupsFilterBar";
import { SetupsGrid } from "./SetupsGrid";

vi.mock("@/components/community/auth", () => ({ useCommunityUser: () => ({ user: undefined, isLoading: false }) }));
vi.mock("@/lib/community/client", () => ({
  listCommunityPlans: vi.fn(), getCommunityPlan: vi.fn(), deleteCommunityPlan: vi.fn(),
  patchCommunityPlan: vi.fn(), voteCommunityPlan: vi.fn(),
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); setLocale("zh-CN"); });

it.each([
  ["commented", "commented", "评论于"],
  ["active", "active", "活跃于"],
  ["new", "edited", "编辑于"],
  ["new", "posted", "发布于"],
] as const)("图库 %s/%s 日期前缀随语言切换，不重新查询计划", async (sort: CommunityPlanSort, prefix, chinese) => {
  const now = Date.now();
  const recent = new Date(now - 120_000).toISOString();
  const plan: CommunityPlanSummary = {
    id: prefix, name: `Supply ${prefix}`, authorName: "Request", tags: [], createdAt: recent,
    description: "", gameVersion: "2.9", datasetVersionId: "test", isPublic: true,
    upvotes: 0, downvotes: 0, views: 0, nodeCount: 0, storageCount: 0, edgeCount: 0,
    ...(prefix === "edited" ? { createdAt: new Date(now - 600_000).toISOString(), updatedAt: recent } : {}),
    lastCommentAt: recent, lastActivityAt: recent, highestTierIndex: -1, machineCount: 0,
    totalEuT: 0, score: 0, downloads: 0, commentCount: 0, needs: [], outputs: [],
  };
  vi.mocked(listCommunityPlans).mockResolvedValue({ plans: [plan], total: 1, page: 1, pageSize: 60, gameVersions: [] });
  const noop = () => undefined;
  const filters: SetupFilters = {
    query: prefix, setQuery: noop, sort, setSort: noop, maxTier: "", setMaxTier: noop,
    maxEuText: "", setMaxEuText: noop, maxEuT: undefined, debouncedMaxEuT: undefined,
    makes: [], takes: [], setMakes: noop, setTakes: noop, makesKeys: [], takesKeys: [],
  };
  setLocale("zh-CN");
  const { container } = render(<SetupsGrid scope="network" bare filters={filters} />);
  await waitFor(() => expect(container.textContent).toContain(`Supply ${prefix}`));
  expect(container.textContent).toContain(chinese);
  expect(container.textContent).toContain("Request");
  const queries = vi.mocked(listCommunityPlans).mock.calls.length;
  act(() => setLocale("en-US"));
  expect(container.textContent).toContain(`${prefix} `);
  expect(container.textContent).not.toContain(chinese);
  expect(listCommunityPlans).toHaveBeenCalledTimes(queries);
  expect(plan.name).toBe(`Supply ${prefix}`);
  if (prefix === "posted") {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    fireEvent.contextMenu(container.querySelector('[role="button"]')!, { clientX: 10, clientY: 10 });
    await act(async () => {
      fireEvent.click([...document.querySelectorAll('[role="menuitem"]')].find(row => row.textContent === "Copy link")!);
    });
    expect(container.textContent).toContain("link copied");
    act(() => setLocale("zh-CN"));
    expect(container.textContent).toContain("链接已复制");
    expect(writeText).toHaveBeenCalledOnce();
    expect(listCommunityPlans).toHaveBeenCalledTimes(queries);
  }
});
