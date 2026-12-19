// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale, tr } from "@/lib/i18n";

// 此组交互断言核对既有英文文案。
beforeEach(() => setLocale("en-US"));
afterEach(() => setLocale("zh-CN"));
import { useFactoryStore } from "@/store/factory-store";
import { useDesignStore } from "@/store/design-store";
import { capturePlanPreviewPng } from "@/lib/community/plan-preview-capture";
import { loadBiodieselDemoProject } from "@/examples";
import { getLegacyTexturePack } from "@/lib/textures/texture-pack";
import { SharePlanDialog } from "./SharePlanDialog";

const client = vi.hoisted(() => ({
  getCommunityPlan: vi.fn(),
  patchCommunityPlan: vi.fn(),
  uploadCommunityPlan: vi.fn(),
  uploadPlanPreview: vi.fn(),
}));
vi.mock("@/lib/community/client", () => client);
vi.mock("@/lib/community/plan-preview-capture", () => ({ capturePlanPreviewPng: vi.fn(async () => undefined) }));
vi.mock("@/lib/textures/texture-pack", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/textures/texture-pack")>(),
  getLegacyTexturePack: vi.fn(),
  useTextureIconPath: (path?: string) => path,
}));
// 与认证存储一致，同一登录期间保持用户对象不变。
const auth = vi.hoisted(() => ({ user: { username: "maker" }, isLoading: false, setUser: () => undefined }));
vi.mock("./auth", () => ({
  useCommunityUser: () => auth,
  AuthForm: () => null,
}));

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const post = { id: "post-1", name: "Steel line", isPublic: true, isMine: true };

beforeEach(() => {
  vi.clearAllMocks();
  client.getCommunityPlan.mockResolvedValue(post);
  client.patchCommunityPlan.mockResolvedValue({ id: "post-1" });
  client.uploadCommunityPlan.mockResolvedValue({ id: "post-2" });
  useDesignStore.setState({ activeDesignId: "steel" });
  const project = loadBiodieselDemoProject();
  useFactoryStore.setState({
    project: { ...project, name: "Steel line", metadata: { ...project.metadata, communityPlanId: "post-1" } },
  });
});
afterEach(() => {
  cleanup();
  useDesignStore.setState({ activeDesignId: undefined });
});

async function renderDialog(mode?: "save" | "update" | "new") {
  await act(async () => {
    render(<SharePlanDialog mode={mode} onClose={() => undefined} />);
  });
}

describe("saving to the library", () => {
  it.each(["update", undefined] as const)("更新原帖只读取指定 ID，加载期间不能误发新帖 (%s)", async (mode) => {
    const request = Promise.withResolvers<typeof post>();
    client.getCommunityPlan.mockReturnValueOnce(request.promise);
    await renderDialog(mode);
    expect(client.getCommunityPlan).toHaveBeenCalledWith(post.id, { countView: false });
    expect(screen.getByRole("dialog", { name: "Update in Community" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Post a copy to Community" })).toBeNull();
    expect(screen.queryByText("Update post")).toBeNull();
    await act(async () => request.resolve({ ...post, isPublic: false }));
    expect(screen.getByText("Update post")).toBeTruthy();
    expect(screen.getByText(/Private: only you/)).toBeTruthy();
  });

  it("读取失败后可重试，成功后仍然更新原帖", async () => {
    client.getCommunityPlan.mockRejectedValueOnce(new Error("Service unavailable"));
    await renderDialog("update");
    expect(screen.getByRole("alert").textContent).toBe("Could not load the linked post.");
    expect(screen.queryByRole("button", { name: "Post a copy to Community" })).toBeNull();
    await act(async () => fireEvent.click(screen.getByText("Retry")));
    expect(client.getCommunityPlan).toHaveBeenCalledTimes(2);
    await act(async () => fireEvent.click(screen.getByText("Update post")));
    expect(client.patchCommunityPlan).toHaveBeenCalledWith(post.id, expect.anything());
    expect(client.uploadCommunityPlan).not.toHaveBeenCalled();
  });

  it("原帖已删除时按界面语言提示，保留重试和显式新建入口", async () => {
    setLocale("zh-CN");
    client.getCommunityPlan.mockRejectedValueOnce(Object.assign(new Error("Plan not found."), { status: 404 }));
    await renderDialog("update");
    expect(screen.getByRole("alert").textContent).toBe("关联的帖子已不可用或属于其他账号。");
    expect(screen.getByText("重试")).toBeTruthy();
    expect(screen.getByText("发布新副本到社区")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "发布副本到社区" })).toBeNull();
  });

  it.each([{ ...post, isMine: false }, { ...post, id: "unrelated" }])("无权更新或 ID 不符时须明确选择发布新副本 ($id)", async (invalid) => {
    client.getCommunityPlan.mockResolvedValueOnce(invalid);
    await renderDialog("update");
    expect(screen.getByRole("alert").textContent).toBe("The linked post is unavailable or belongs to another account.");
    expect(screen.queryByText("Update post")).toBeNull();
    expect(screen.queryByRole("button", { name: "Post a copy to Community" })).toBeNull();
    fireEvent.click(screen.getByText("Post a new copy to Community"));
    expect(client.uploadCommunityPlan).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Post a copy to Community" })));
    expect(client.uploadCommunityPlan).toHaveBeenCalledTimes(1);
    expect(client.patchCommunityPlan).not.toHaveBeenCalled();
  });

  it.each(["save", undefined] as const)("未关联的计划可直接发布，不读取帖子 (%s)", async (mode) => {
    useFactoryStore.setState({ project: loadBiodieselDemoProject() });
    await renderDialog(mode);
    expect(screen.getByRole("button", { name: "Post a copy to Community" })).toBeTruthy();
    expect(client.getCommunityPlan).not.toHaveBeenCalled();
  });

  it("Update in library pushes the plan as it is now to the plan's own post, only when asked", async () => {
    await renderDialog("update");
    expect(screen.getByRole("dialog", { name: "Update in Community" })).toBeTruthy();
    expect(client.patchCommunityPlan).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByText("Update post"));
    });
    expect(client.patchCommunityPlan).toHaveBeenCalledTimes(1);
    const [id, fields] = client.patchCommunityPlan.mock.calls[0];
    expect(id).toBe("post-1");
    expect(fields.plan).toBeTruthy();
    expect(client.uploadCommunityPlan).not.toHaveBeenCalled();
    expect(screen.getByText("Your post is up to date.")).toBeTruthy();
  });

  it("剪贴板失败时按当前语言提示复制，并保留分享链接", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("Clipboard unavailable"));
    const prompt = vi.spyOn(window, "prompt").mockReturnValue(null);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    try {
      await renderDialog("update");
      act(() => setLocale("zh-CN"));
      await act(async () => fireEvent.click(screen.getByText(tr("Copy link"))));
      const link = writeText.mock.calls[0][0];
      expect(link).toContain("post-1");
      expect(prompt).toHaveBeenLastCalledWith("复制此链接：", link);
      act(() => setLocale("en-US"));
      await act(async () => fireEvent.click(screen.getByText("Copy link")));
      expect(prompt).toHaveBeenLastCalledWith("Copy this link:", link);
    } finally {
      prompt.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("Post a new copy to Community makes another post and links the plan to it, leaving the old one", async () => {
    await renderDialog("new");
    expect(client.getCommunityPlan).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Post a new copy to Community" })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByText("Post a copy to Community"));
    });
    expect(client.uploadCommunityPlan).toHaveBeenCalledTimes(1);
    expect(client.patchCommunityPlan).not.toHaveBeenCalled();
    expect(useFactoryStore.getState().project.metadata?.communityPlanId).toBe("post-2");
  });

  it.each(["帖子", "预览图"])("%s上传期间切换计划，迟到的响应不能改写新画布", async (stage) => {
    const gate = Promise.withResolvers<void>();
    if (stage === "帖子") {
      client.uploadCommunityPlan.mockImplementationOnce(async () => {
        await gate.promise;
        return { id: "post-2" };
      });
    } else {
      vi.mocked(capturePlanPreviewPng).mockResolvedValueOnce(new Blob());
      client.uploadPlanPreview.mockReturnValueOnce(gate.promise);
    }
    await renderDialog("new");
    fireEvent.change(screen.getByPlaceholderText("What does it make? Any setup notes?"), { target: { value: "钢板线说明" } });
    await act(async () => fireEvent.click(screen.getByText("Post a copy to Community")));
    expect(client.uploadCommunityPlan).toHaveBeenCalledTimes(1);
    if (stage === "预览图") {
      expect(client.uploadPlanPreview).toHaveBeenCalledTimes(1);
      expect(useFactoryStore.getState().project.description).toBe("钢板线说明");
    }
    cleanup();
    useDesignStore.setState({ activeDesignId: "diesel" });
    const other = { ...loadBiodieselDemoProject(), description: "柴油线说明", metadata: { communityPlanId: "diesel-post" } };
    useFactoryStore.setState({ project: other });
    await act(async () => gate.resolve());
    expect(useFactoryStore.getState().project).toBe(other);
  });

  it("from the update panel, Post a new copy to Community switches to a new post", async () => {
    await renderDialog("update");
    fireEvent.click(screen.getByText("Post a new copy to Community"));
    expect(screen.getByRole("dialog", { name: "Post a new copy to Community" })).toBeTruthy();
  });

  it.each(["new", "update"] as const)("发布旧图纸时封面与内嵌图纸使用同一原图 (%s)", async (mode) => {
    const name = "icon-01ee3e0af967b527.png";
    const path = `/datasets/gtnh/local-2.9.2/textures/icons/${name}`;
    const old = `/datasets/gtnh/local-2.9.2-personal-v1/textures/icons/item-${"4".repeat(64)}.png`;
    const project = useFactoryStore.getState().project;
    useFactoryStore.setState({
      project: { ...project, icon: { kind: "item", resourceId: "minecraft:iron_ingot", iconPath: old } },
    });
    vi.mocked(getLegacyTexturePack).mockResolvedValueOnce({
      baselineId: "local-2.9.2",
      legacyId: "local-2.9.2-personal-v1",
      lookup: () => [],
      lookupByIdentity: () => [{ basename: name, color: "#777777" }],
    });
    await renderDialog(mode);
    const submit = mode === "new" ? "Post a copy to Community" : "Update post";
    await act(async () => fireEvent.click(screen.getByText(submit)));
    const payload = mode === "new"
      ? client.uploadCommunityPlan.mock.calls[0][0]
      : client.patchCommunityPlan.mock.calls[0][1];
    expect(payload.icon.iconPath).toBe(path);
    expect(payload.plan.icon).toEqual(payload.icon);
    if (mode === "new") expect(useFactoryStore.getState().project.icon).toEqual(payload.icon);
  });
});
