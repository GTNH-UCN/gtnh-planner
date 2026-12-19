// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createNewProject } from "@/examples/empty-project";
import { listCommunityPlans } from "@/lib/community/client";
import { openCommunityPost } from "@/lib/community/open-post";
import { createDesign } from "@/lib/designs/design-library";
import { setLocale } from "@/lib/i18n";
import { useDesignStore } from "@/store/design-store";
import { useFactoryStore } from "@/store/factory-store";
import { WelcomePage } from "./WelcomePage";

vi.mock("./WelcomeBackdrop", () => ({ WelcomeBackdrop: () => null }));
vi.mock("@/lib/community/client", () => ({ listCommunityPlans: vi.fn(async () => ({ plans: [] })) }));
vi.mock("@/lib/community/open-post", () => ({ openCommunityPost: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  setLocale("zh-CN");
  useDesignStore.setState(useDesignStore.getInitialState(), true);
  useFactoryStore.setState(useFactoryStore.getInitialState(), true);
});

it("社区列表请求失败后移除加载占位，只显示错误", async () => {
  setLocale("zh-CN");
  vi.mocked(listCommunityPlans).mockRejectedValueOnce(new Error("Community hub is not configured."));
  const { container } = render(<WelcomePage />);
  expect(container.querySelector("section .animate-pulse")).not.toBeNull();
  await screen.findByText("社区服务尚未配置。");
  expect(container.querySelector("section .animate-pulse")).toBeNull();
  expect(screen.queryByText("尚未共享内容。")).toBeNull();
});

it("社区列表成功返回空数组后显示空状态", async () => {
  setLocale("en-US");
  const { container } = render(<WelcomePage />);
  await screen.findByText("Nothing shared yet.");
  expect(container.querySelector("section .animate-pulse")).toBeNull();
});

it("打开社区计划失败后保留可重试的计划卡片", async () => {
  setLocale("zh-CN");
  vi.mocked(listCommunityPlans).mockResolvedValueOnce({
    plans: [{
      id: "steel", name: "钢板产线", authorName: "Alice", tags: [], createdAt: "2026-01-01",
      description: "", gameVersion: "2.9.2", datasetVersionId: "test", isPublic: true,
      upvotes: 0, downvotes: 0, views: 0, nodeCount: 0, storageCount: 0, edgeCount: 0,
      highestTierIndex: -1, machineCount: 0, totalEuT: 0, score: 0, downloads: 0,
      commentCount: 0, needs: [], outputs: [],
    }],
    total: 1, page: 1, pageSize: 15, gameVersions: [],
  });
  vi.mocked(openCommunityPost).mockRejectedValueOnce(new Error("下载失败"));
  render(<WelcomePage />);
  fireEvent.click(await screen.findByRole("button", { name: /钢板产线/ }));
  await screen.findByText("下载失败");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: /钢板产线/ }).disabled).toBe(false);
  expect(openCommunityPost).toHaveBeenCalledWith({ id: "steel", name: "钢板产线", authorName: "Alice", isMine: false });
});

it.each([
  ["未命名设计", "zh-CN", 0],
  ["未命名设计", "en-US", 0],
  ["Untitled design", "zh-CN", 0],
  ["炼油厂", "zh-CN", 1],
] as const)("欢迎页新建计划时按实际内容和已保存的默认名复用空白页（%s，%s）", async (name, locale, created) => {
  setLocale(locale);
  const project = createNewProject();
  const current = createDesign(project, name);
  const addDesign = vi.fn();
  useFactoryStore.setState({ project });
  useDesignStore.setState({ designs: [current], activeDesignId: current.id, isHydrated: true, addDesign });
  render(<WelcomePage />);
  fireEvent.click(await screen.findByRole("button", { name: locale === "zh-CN" ? "新建计划" : "New design" }));
  expect(addDesign).toHaveBeenCalledTimes(created);
});
