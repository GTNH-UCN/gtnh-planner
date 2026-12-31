// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadBiodieselDemoProject } from "@/examples";
import { useBlueprintStore } from "@/store/blueprint-store";
import { useDesignStore } from "@/store/design-store";
import { captureBoardSelection, useFactoryStore } from "@/store/factory-store";
import { BlueprintSaveDialog } from "./BlueprintSaveDialog";
import { BlueprintShelf } from "./BlueprintShelf";

vi.hoisted(() => {
  vi.stubEnv("NEXT_PUBLIC_PLANNER_PORTAL", "1");
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/planner");
});

const request = vi.fn<typeof fetch>();
const project = loadBiodieselDemoProject();
const ids = project.nodes.slice(0, 2).map((node) => node.id);
const payload = captureBoardSelection(project, ids)!;
const row = {
  id: "sample", name: "鱼油", tags: [], isPublic: false, createdAt: "2026-12-01T00:00:00Z",
  authorName: "Alice", downloads: 0, score: 0, description: "", nodeCount: 2,
  storageCount: 0, edgeCount: 1, pocketCount: 0, machineCount: 30, upvotes: 0,
  downvotes: 0, needs: [], outputs: [],
};

beforeEach(() => {
  request.mockReset().mockResolvedValueOnce(Response.json({ blueprints: [] }));
  vi.stubGlobal("fetch", request);
  useDesignStore.setState({ activeDesignId: "draft" });
  useFactoryStore.setState({ project, selectedBoardIds: ids });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useBlueprintStore.setState(useBlueprintStore.getInitialState(), true);
  useDesignStore.setState(useDesignStore.getInitialState(), true);
  useFactoryStore.setState(useFactoryStore.getInitialState(), true);
});

async function openShelf() {
  const close = vi.fn();
  const view = render(<><BlueprintShelf designId="draft" onClose={close} /><BlueprintSaveDialog /></>);
  await screen.findByText("暂无蓝图。");
  return { close, ...view };
}

it("只在确认时保存选中卡片及内部连线，默认私有，可发布、撤回", async () => {
  await openShelf();
  fireEvent.click(screen.getByText("保存选中内容"));
  expect(request).toHaveBeenCalledExactlyOnceWith("/planner/api/blueprints");
  expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  fireEvent.change(screen.getByLabelText("蓝图名称"), { target: { value: row.name } });
  request.mockResolvedValueOnce(Response.json({ blueprint: row }));
  fireEvent.click(screen.getByText("保存"));
  await screen.findByText(row.name);
  expect(request).toHaveBeenCalledTimes(2);
  const saved = JSON.parse(String(request.mock.calls[1]![1]?.body));
  expect(saved.payload.nodes.map((node: { id: string }) => node.id)).toEqual(ids);
  expect(saved.payload.edges).toHaveLength(1);
  expect(saved.payload.recipes).toHaveLength(2);
  for (const publish of [true, false]) {
    request.mockResolvedValueOnce(Response.json({ blueprint: { ...row, isPublic: publish } }));
    fireEvent.click(screen.getByText(publish ? "发布给本站成员" : "设为私有"));
    await screen.findByText(publish ? "设为私有" : "发布给本站成员");
    expect(request).toHaveBeenLastCalledWith("/planner/api/blueprints/sample/publish", expect.objectContaining({
      method: "POST", body: JSON.stringify({ publish }),
    }));
  }
});

it("保存后发布失败会保留私有蓝图并显示错误，重试只发布已有蓝图", async () => {
  await openShelf();
  fireEvent.click(screen.getByText("保存选中内容"));
  fireEvent.click(screen.getByRole("checkbox"));
  request
    .mockResolvedValueOnce(Response.json({ blueprint: row }))
    .mockResolvedValueOnce(Response.json({ error: "Publishing too fast. Try again later." }, { status: 429 }));
  fireEvent.click(screen.getByText("保存"));
  expect((await screen.findByRole("alert")).textContent).toBe("发布过于频繁，请稍后再试。");
  expect(screen.queryByLabelText("蓝图名称")).toBeNull();
  expect(screen.getAllByText(row.name)).toHaveLength(1);
  request.mockResolvedValueOnce(Response.json({ blueprint: { ...row, isPublic: true } }));
  fireEvent.click(screen.getByText("发布给本站成员"));
  await screen.findByText("设为私有");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(request.mock.calls.map(([path, init]) => [path, init?.method])).toEqual([
    ["/planner/api/blueprints", undefined],
    ["/planner/api/blueprints", "POST"],
    ["/planner/api/blueprints/sample/publish", "POST"],
    ["/planner/api/blueprints/sample/publish", "POST"],
  ]);
});

it("只在点击添加时下载社区蓝图，粘贴时保留原画布、生成新 ID，支持一次撤销", async () => {
  useFactoryStore.setState({ selectedBoardIds: [] });
  const { close } = await openShelf();
  expect((screen.getByText("保存选中内容") as HTMLButtonElement).disabled).toBe(true);
  request.mockResolvedValueOnce(Response.json({ blueprints: [{ ...row, isPublic: true }] }));
  fireEvent.click(screen.getByText("社区蓝图"));
  await screen.findByText(row.name);
  expect(request).toHaveBeenCalledTimes(2);
  request.mockResolvedValueOnce(Response.json({ blueprint: { ...row, payload } }));
  await act(async () => { fireEvent.click(screen.getByText("添加到画布")); });
  expect(request).toHaveBeenLastCalledWith("/planner/api/blueprints/sample/download", { method: "POST" });
  expect(close).toHaveBeenCalledTimes(1);
  const next = useFactoryStore.getState();
  expect(next.project.nodes.slice(0, -2)).toEqual(project.nodes);
  const added = next.project.nodes.slice(-2);
  expect(added[0]!.position.x).toBeGreaterThan(Math.max(...project.nodes.map((node) => node.position.x)));
  expect(added[0]!.id).not.toBe(ids[0]);
  expect(next.project.edges.at(-1)).toMatchObject({ source: added[0]!.id, target: added[1]!.id });
  expect(next.pendingBoardSelectionIds).toEqual(added.map((node) => node.id));
  act(() => next.undo());
  expect(useFactoryStore.getState().project.nodes).toEqual(project.nodes);
});

it("非法蓝图或下载中关闭弹窗不会改变画布", async () => {
  const { unmount } = await openShelf();
  act(() => useBlueprintStore.setState({ blueprints: [row] }));
  request.mockResolvedValueOnce(Response.json({ blueprint: { ...row, payload: {} } }));
  fireEvent.click(screen.getByText("添加到画布"));
  await screen.findByText("蓝图数据无效。");
  const pending = Promise.withResolvers<Response>();
  request.mockReturnValueOnce(pending.promise);
  fireEvent.click(screen.getByText("添加到画布"));
  unmount();
  await act(async () => pending.resolve(Response.json({ blueprint: { ...row, payload } })));
  expect(useFactoryStore.getState().project).toBe(project);
});
