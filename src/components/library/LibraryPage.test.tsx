// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createNewProject } from "@/examples";
import { createDesign, toDesignSummary } from "@/lib/designs/design-library";
import { readDesign } from "@/lib/designs/design-storage";
import { setLocale } from "@/lib/i18n";
import * as setups from "@/lib/setups-tab";
import { useDesignStore } from "@/store/design-store";
import { useFactoryStore } from "@/store/factory-store";
import { LibraryPage } from "./LibraryPage";

const auth = vi.hoisted(() => ({ user: undefined as { username: string } | undefined }));
vi.mock("@/components/community/auth", () => ({ useCommunityUser: () => auth }));
vi.mock("@/lib/community/client", () => ({ listCommunityPlans: async () => ({ plans: [], total: 0 }) }));
vi.mock("@/lib/designs/design-storage", () => ({ readDesign: vi.fn() }));

afterEach(() => {
  cleanup();
  auth.user = undefined;
  vi.restoreAllMocks();
  vi.resetAllMocks();
  useDesignStore.setState(useDesignStore.getInitialState(), true);
  useFactoryStore.setState(useFactoryStore.getInitialState(), true);
  setLocale("zh-CN");
});

it("手机计划库中选中的记录已被移除时，不发起当前计划的发布", async () => {
  setLocale("en-US");
  auth.user = { username: "Alice" };
  const request = vi.spyOn(setups, "requestShareDialog");
  const target = createDesign(createNewProject(), "钢罐线");
  const current = createDesign(createNewProject(), "铝罐线");
  vi.mocked(readDesign).mockResolvedValue(undefined);
  useDesignStore.setState({ designs: [toDesignSummary(target), toDesignSummary(current)], activeDesignId: current.id });
  render(<LibraryPage />);
  const tile = screen.getByRole("button", { name: /钢罐线/ });
  await act(async () => { fireEvent.click(within(tile).getByLabelText("Post to Community")); });
  expect(readDesign).toHaveBeenCalledWith(target.id);
  expect(request).not.toHaveBeenCalled();
});

it.each([true, false])("手机设计库只改名称时保留本地说明，当前设计 %s", async (active) => {
  setLocale("en-US");
  const record = createDesign({ ...createNewProject(), description: "库存 15 个" }, "钢罐线");
  const updateDesignIdentity = vi.fn();
  vi.mocked(readDesign).mockResolvedValue(record);
  useDesignStore.setState({
    designs: [toDesignSummary(record)],
    activeDesignId: active ? record.id : undefined,
    updateDesignIdentity,
  });
  useFactoryStore.setState({ project: { ...record.project, description: "未保存的说明" } });
  render(<LibraryPage />);
  fireEvent.click(screen.getByText(record.name));
  const description = active ? "未保存的说明" : record.project.description;
  fireEvent.click(await screen.findByLabelText("Edit the name, description and tags"));
  expect((screen.getByLabelText("Description") as HTMLTextAreaElement).value).toBe(description);
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "新钢罐线" } });
  fireEvent.click(screen.getByText("Save"));
  await waitFor(() => expect(updateDesignIdentity).toHaveBeenCalledWith(record.id, { name: "新钢罐线", description }));
  expect(readDesign).toHaveBeenCalledTimes(active ? 0 : 1);
});

it("读取设计失败时不能提交空说明，重试能看到已存说明", async () => {
  setLocale("en-US");
  const record = createDesign({ ...createNewProject(), description: "保留说明" }, "钢罐线");
  vi.mocked(readDesign).mockRejectedValueOnce(new Error("读取失败")).mockResolvedValueOnce(record);
  useDesignStore.setState({ designs: [toDesignSummary(record)] });
  render(<LibraryPage />);
  fireEvent.click(screen.getByText(record.name));
  expect(screen.queryByLabelText("Edit the name, description and tags")).toBeNull();
  await screen.findByText("读取失败");
  fireEvent.click(screen.getByText(record.name));
  await screen.findByText("保留说明");
  expect(screen.getByLabelText("Edit the name, description and tags")).toBeTruthy();
});
