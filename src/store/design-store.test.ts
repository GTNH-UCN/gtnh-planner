import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  DesignFolder,
  DesignRecord,
  DesignSummary,
} from "@/lib/designs/design-library";

const storage = vi.hoisted(() => ({
  listDesignSummaries: vi.fn<() => Promise<DesignSummary[]>>(),
  listDesignFolders: vi.fn<() => Promise<DesignFolder[]>>(async () => []),
  readDesign: vi.fn<(id: string) => Promise<DesignRecord | undefined>>(),
  writeDesignIfUnchanged: vi.fn<
    (record: DesignRecord, expectedUpdatedAt: string | undefined) => Promise<"written" | "conflict">
  >(),
  writeDesign: vi.fn<(record: DesignRecord) => Promise<void>>(async () => undefined),
  writeDesignSummary: vi.fn<(summary: DesignSummary) => Promise<void>>(async () => undefined),
  writeDesignFolder: vi.fn<(folder: DesignFolder) => Promise<void>>(async () => undefined),
  deleteDesign: vi.fn<(id: string) => Promise<void>>(async () => undefined),
  deleteDesignFolder: vi.fn<(id: string) => Promise<void>>(async () => undefined),
  readActiveDesignId: vi.fn<() => string | undefined>(),
  writeActiveDesignId: vi.fn<(id: string | undefined) => void>(),
}));

vi.mock("@/lib/designs/design-storage", () => storage);
vi.mock("@/lib/textures/texture-pack", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/textures/texture-pack")>(),
  getLegacyTexturePack: vi.fn(),
}));

/** Another browser tab, as far as this one can tell: the focus it has, and the saves it hears. */
const tabs = vi.hoisted(() => ({
  editing: true,
  announced: [] as Array<{ designId: string; updatedAt: string }>,
  heard: undefined as ((message: { designId: string; updatedAt: string }) => void) | undefined,
}));
vi.mock("@/lib/designs/design-tab-sync", () => ({
  THIS_TAB_ID: "this-tab",
  isEditingInThisTab: () => tabs.editing,
  announceDesignSaved: (designId: string, updatedAt: string) => {
    tabs.announced.push({ designId, updatedAt });
  },
  subscribeDesignSaved: (handler: (message: { designId: string; updatedAt: string }) => void) => {
    tabs.heard = handler;
    return () => {
      tabs.heard = undefined;
    };
  },
}));
vi.mock("@/lib/designs/design-camera", () => ({
  keepDesignCameras: vi.fn(),
  forgetDesignCameras: vi.fn(),
  rememberDesignCamera: vi.fn(),
  readDesignCamera: vi.fn(),
  beginDesignCameraHandover: vi.fn(),
  beginDesignHandover: vi.fn(),
  endDesignHandover: vi.fn(),
}));

import { readLibraryTabState } from "@/lib/library/library-tab";
import { createEmptyProject } from "@/examples";
import { startDesignTabSync, useDesignStore } from "./design-store";
import { useFactoryStore } from "./factory-store";
import { setLiveDesignId } from "./live-edit-gate";
import { copyViewedPost } from "@/lib/community/open-post";
import { getLegacyTexturePack, type LegacyTexturePack } from "@/lib/textures/texture-pack";

function summary(id: string, extra: Partial<DesignSummary> = {}): DesignSummary {
  return {
    id,
    name: `Design ${id}`,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    order: 0,
    ...extra,
  };
}

/** The mock library: summaries answer the list, records answer reads. */
function library(...designs: DesignSummary[]) {
  const current = new Map(designs.map((design) => [design.id, design]));
  storage.listDesignSummaries.mockImplementation(async () => [...current.values()]);
  storage.readDesign.mockImplementation(async (id: string) => {
    const design = current.get(id);
    return design ? { ...design, project: createEmptyProject() } : undefined;
  });
  storage.writeDesignSummary.mockImplementation(async (design: DesignSummary) => {
    current.set(design.id, design);
  });
  storage.writeDesign.mockImplementation(async (record: DesignRecord) => {
    const rest: Partial<DesignRecord> = { ...record };
    delete rest.project;
    current.set(record.id, rest as DesignSummary);
  });
  storage.deleteDesign.mockImplementation(async (id: string) => {
    current.delete(id);
  });
  storage.writeDesignIfUnchanged.mockImplementation(async (record, expectedUpdatedAt) => {
    const stored = current.get(record.id);
    if (expectedUpdatedAt !== undefined && stored?.updatedAt !== expectedUpdatedAt) {
      return "conflict";
    }
    await storage.writeDesign(record);
    return "written";
  });
  return current;
}

beforeEach(() => {
  useDesignStore.setState({
    designs: [],
    folders: [],
    activeDesignId: undefined,
    isHydrated: false,
    error: undefined,
  });
  vi.clearAllMocks();
  storage.listDesignFolders.mockResolvedValue([]);
  tabs.editing = true;
  tabs.announced = [];
  storage.writeDesignIfUnchanged.mockImplementation(async (record) => {
    await storage.writeDesign(record);
    return "written";
  });
});

describe("opening the design library", () => {
  beforeEach(() => {
    storage.listDesignSummaries.mockResolvedValue([summary("a"), summary("b")]);
    storage.readActiveDesignId.mockReturnValue("a");
  });

  it("still lists every tab when the remembered design cannot be opened", async () => {
    // Issue #45: a plan saved by an older version that trips a load-time
    // migration used to take the whole strip down with it - the player saw
    // every design gone, though nothing but that one plan was at fault.
    storage.readDesign.mockRejectedValue(new TypeError("Cannot read properties of undefined"));

    await useDesignStore.getState().hydrate();

    const state = useDesignStore.getState();
    expect(state.isHydrated).toBe(true);
    expect(state.designs.map((design) => design.id)).toEqual(["a", "b"]);
    expect(state.activeDesignId).toBeUndefined();
    expect(state.error).toContain("Cannot read");
  });

  it("never makes an unreadable design active over an empty canvas", async () => {
    // With the record active and nothing on the canvas, the next autosave
    // wrote the empty canvas over the plan. Listed, yes; active, never.
    storage.readDesign.mockResolvedValue(undefined);

    await useDesignStore.getState().hydrate();

    const state = useDesignStore.getState();
    expect(state.designs).toHaveLength(2);
    expect(state.activeDesignId).toBeUndefined();
    expect(storage.writeActiveDesignId).not.toHaveBeenCalledWith("a");
    expect(storage.writeDesign).not.toHaveBeenCalled();
  });

  it("另一页关闭了记住的设计，恢复标签失败也能完成加载且不改写原计划", async () => {
    const records = library(summary("a", { closed: true }), summary("b"));
    storage.writeDesignSummary.mockRejectedValueOnce(new Error("无法恢复标签"));

    await useDesignStore.getState().hydrate();

    const state = useDesignStore.getState();
    expect(state.isHydrated).toBe(true);
    expect(state.error).toBe("无法恢复标签");
    expect(state.activeDesignId).toBeUndefined();
    expect(state.designs).toEqual([...records.values()]);
    expect(records.get("a")?.closed).toBe(true);
    expect(storage.writeDesign).not.toHaveBeenCalled();
  });

  it("lands on the shelf when every design is closed", async () => {
    library(summary("a", { closed: true }), summary("b", { closed: true }));
    storage.readActiveDesignId.mockReturnValue(undefined);

    await useDesignStore.getState().hydrate();

    const state = useDesignStore.getState();
    expect(state.activeDesignId).toBeUndefined();
    expect(state.designs).toHaveLength(2);
    expect(readLibraryTabState().active).toBe(true);
  });

  it("opens the first open design when the remembered one is gone", async () => {
    library(summary("a", { closed: true }), summary("b"));
    storage.readActiveDesignId.mockReturnValue("gone");

    await useDesignStore.getState().hydrate();

    expect(useDesignStore.getState().activeDesignId).toBe("b");
  });
});

it("在设计库修改后台设计的说明或图标时保留它自己的耗电和物料筛选", async () => {
  const stats = {
    cards: 1, machines: 1, tierIndex: 2, euT: 64, takes: ["item:ingot"], makes: ["item:plate"],
  };
  const records = library(summary("a"), summary("b", { stats }));
  storage.readActiveDesignId.mockReturnValue("a");
  await useDesignStore.getState().hydrate();

  const icon = { kind: "item" as const, resourceId: "plate" };
  await useDesignStore.getState().updateDesignIdentity("b", { description: "钢板产线", icon });

  expect(storage.writeDesign).toHaveBeenCalledWith(expect.objectContaining({
    id: "b", project: expect.objectContaining({ description: "钢板产线", icon }),
  }));
  expect(records.get("b")?.stats).toEqual(stats);
  expect(useDesignStore.getState().activeDesignId).toBe("a");
});

it("社区发布完成时只更新原设计的帖子关联和封面，通知仍打开该设计的其他标签", async () => {
  library(summary("a"), summary("b"));
  storage.readActiveDesignId.mockReturnValue("b");
  await useDesignStore.getState().hydrate();
  const current = useFactoryStore.getState().project;
  const icon = { kind: "item" as const, resourceId: "plate" };
  await useDesignStore.getState().updateDesignIdentity("a", { communityPlanId: "post-a", description: "钢板", icon });
  expect(useFactoryStore.getState().project).toBe(current);
  expect(storage.writeDesign).toHaveBeenCalledWith(expect.objectContaining({
    id: "a", project: expect.objectContaining({
      description: "钢板", icon, metadata: expect.objectContaining({ communityPlanId: "post-a" }),
    }),
  }));
  expect(tabs.announced.map(({ designId }) => designId)).toEqual(["a"]);
});

it("替换社区帖子时只更新原设计的关联，保留它自己的说明", async () => {
  library(summary("a"), summary("b"));
  storage.readActiveDesignId.mockReturnValue("b");
  await useDesignStore.getState().hydrate();
  const project = { ...createEmptyProject(), description: "计划原说明" };
  storage.readDesign.mockResolvedValueOnce({ ...summary("a"), project });
  await useDesignStore.getState().updateDesignIdentity("a", { communityPlanId: "updated-post" });
  expect(storage.writeDesign).toHaveBeenCalledWith(expect.objectContaining({
    id: "a", project: expect.objectContaining({
      description: "计划原说明", metadata: expect.objectContaining({ communityPlanId: "updated-post" }),
    }),
  }));
});

it("发布返回时若原设计已被其他标签删除，不重新写回原件", async () => {
  const records = library(summary("a"), summary("b"));
  storage.readActiveDesignId.mockReturnValue("b");
  await useDesignStore.getState().hydrate();
  const saving = useDesignStore.getState().updateDesignIdentity("a", { communityPlanId: "post-a", description: "钢板" });
  records.delete("a");
  await saving;
  expect(records.has("a")).toBe(false);
  expect(tabs.announced).toEqual([]);
});

it("复制后台设计时沿用来源设计的耗电和物料筛选", async () => {
  const stats = {
    cards: 3, machines: 1, tierIndex: 1, euT: 24, takes: ["item:steel"], makes: ["item:plate"],
  };
  library(summary("a"), summary("b", { stats }));
  storage.readActiveDesignId.mockReturnValue("a");
  await useDesignStore.getState().hydrate();
  await useDesignStore.getState().copyDesign("b");

  const copy = storage.writeDesign.mock.calls.at(-1)![0];
  expect(copy.stats).toEqual(stats);
  expect(copy.id).toBe(useDesignStore.getState().activeDesignId);
});

describe("closing tabs", () => {
  it("keeps the design and moves to the neighbour on the left", async () => {
    const records = library(summary("a"), summary("b"), summary("c"));
    storage.readActiveDesignId.mockReturnValue("b");
    await useDesignStore.getState().hydrate();

    await useDesignStore.getState().closeDesign("b");

    const state = useDesignStore.getState();
    expect(state.activeDesignId).toBe("a");
    expect(records.get("b")?.closed).toBe(true);
    expect(storage.deleteDesign).not.toHaveBeenCalled();
    expect(state.designs.map((design) => design.id)).toEqual(["a", "b", "c"]);
  });

  it("lands on the shelf when the last open tab closes", async () => {
    library(summary("a"), summary("b", { closed: true }));
    storage.readActiveDesignId.mockReturnValue("a");
    await useDesignStore.getState().hydrate();

    await useDesignStore.getState().closeDesign("a");

    expect(useDesignStore.getState().activeDesignId).toBeUndefined();
    expect(readLibraryTabState().active).toBe(true);
    expect(storage.deleteDesign).not.toHaveBeenCalled();
  });

  it("reopens a closed design when it is switched to", async () => {
    const records = library(summary("a"), summary("b", { closed: true }));
    storage.readActiveDesignId.mockReturnValue("a");
    await useDesignStore.getState().hydrate();

    await useDesignStore.getState().switchToDesign("b");

    expect(useDesignStore.getState().activeDesignId).toBe("b");
    expect(records.get("b")?.closed).toBeUndefined();
    expect(readLibraryTabState().active).toBe(false);
  });

  it("closes a run of tabs and keeps the one the menu came from", async () => {
    const records = library(summary("a"), summary("b"), summary("c"));
    storage.readActiveDesignId.mockReturnValue("c");
    await useDesignStore.getState().hydrate();

    await useDesignStore.getState().closeDesigns(["a", "b", "c"], "a");

    expect(useDesignStore.getState().activeDesignId).toBe("a");
    expect(records.get("a")?.closed).toBeUndefined();
    expect(records.get("b")?.closed).toBe(true);
    expect(records.get("c")?.closed).toBe(true);
  });
});

describe("folders", () => {
  it("files and unfiles a design", async () => {
    const records = library(summary("a"));
    storage.readActiveDesignId.mockReturnValue("a");
    await useDesignStore.getState().hydrate();

    await useDesignStore.getState().moveDesignToFolder("a", "f1");
    expect(records.get("a")?.folderId).toBe("f1");
    expect(useDesignStore.getState().designs[0].folderId).toBe("f1");

    await useDesignStore.getState().moveDesignToFolder("a", undefined);
    expect(records.get("a")?.folderId).toBeUndefined();
  });

  it("deleting a folder unfiles its designs and loses none", async () => {
    const records = library(summary("a", { folderId: "f1" }), summary("b", { folderId: "f2" }));
    storage.readActiveDesignId.mockReturnValue("a");
    storage.listDesignFolders.mockResolvedValue([
      { id: "f1", name: "Oil", createdAt: "2026-08-01" },
      { id: "f2", name: "Bees", createdAt: "2026-08-01" },
    ]);
    await useDesignStore.getState().hydrate();

    await useDesignStore.getState().deleteFolder("f1");

    const state = useDesignStore.getState();
    expect(state.folders.map((folder) => folder.id)).toEqual(["f2"]);
    expect(records.get("a")?.folderId).toBeUndefined();
    expect(records.get("b")?.folderId).toBe("f2");
    expect(state.designs).toHaveLength(2);
    expect(storage.deleteDesignFolder).toHaveBeenCalledWith("f1");
  });
});

describe("closing a blank tab", () => {
  it("throws away an untouched Untitled design instead of keeping it", async () => {
    const records = library(
      summary("a"),
      summary("blank", { name: "Untitled design" }),
    );
    storage.readActiveDesignId.mockReturnValue("blank");
    await useDesignStore.getState().hydrate();

    await useDesignStore.getState().closeDesign("blank");

    expect(storage.deleteDesign).toHaveBeenCalledWith("blank");
    expect(records.has("blank")).toBe(false);
    expect(useDesignStore.getState().activeDesignId).toBe("a");
  });

  it("keeps a renamed design even when its board is empty", async () => {
    const records = library(summary("a"), summary("named", { name: "Platline" }));
    storage.readActiveDesignId.mockReturnValue("named");
    await useDesignStore.getState().hydrate();

    await useDesignStore.getState().closeDesign("named");

    expect(storage.deleteDesign).not.toHaveBeenCalled();
    expect(records.get("named")?.closed).toBe(true);
  });
});


describe("public viewing sessions", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    useFactoryStore.getState().markHydratedProject(createEmptyProject());
    useDesignStore.setState({ activeDesignId: undefined, publicView: undefined, publicViews: [] });
    library(summary("a"));
    storage.readActiveDesignId.mockReturnValue("a");
    await useDesignStore.getState().hydrate();
  });

  it("flushes your outgoing design but never saves the viewed post into it", async () => {
    useFactoryStore.getState().renameProject("My last edit");
    const post = { ...createEmptyProject(), name: "Someone else's setup" };
    await useDesignStore.getState().viewPublicProject({ id: "post", name: post.name }, post);
    expect(storage.writeDesign).toHaveBeenCalledTimes(1);
    expect(storage.writeDesign.mock.calls[0][0].project.nodes).toEqual([]);
    expect(storage.writeDesign.mock.calls[0][0].project.name).not.toBe(post.name);
    expect(useDesignStore.getState().designs).toHaveLength(1);
    expect(useDesignStore.getState().activeDesignId).toBeUndefined();
    storage.writeDesign.mockClear();
    await useDesignStore.getState().saveActiveProject("a", post);
    await useDesignStore.getState().saveActiveProject(undefined, post);
    await useDesignStore.getState().reloadActiveDesign();
    expect(storage.writeDesign).not.toHaveBeenCalled();
    expect(useFactoryStore.getState().project.name).toBe(post.name);
    await useDesignStore.getState().switchToDesign("a");
    expect(storage.writeDesign).not.toHaveBeenCalled();
    expect(useFactoryStore.getState().isReadOnly).toBe(false);
    expect(useDesignStore.getState().publicView).toBeUndefined();
  });

  it("keeps multiple public tabs while switching to personal designs and closes only the chosen view", async () => {
    const store = useDesignStore.getState();
    await store.viewPublicProject({ id: "one", name: "One" }, { ...createEmptyProject(), name: "One" });
    await store.viewPublicProject({ id: "two", name: "Two" }, { ...createEmptyProject(), name: "Two" });
    await store.switchToDesign("a");
    expect(useDesignStore.getState().publicViews.map((view) => view.id)).toEqual(["one", "two"]);
    storage.writeDesign.mockClear();
    await store.switchToPublicView("one");
    expect(useFactoryStore.getState().isReadOnly).toBe(true);
    expect(useFactoryStore.getState().project.name).toBe("One");
    expect(useDesignStore.getState().publicViews.map((view) => view.id)).toEqual(["one", "two"]);
    storage.writeDesign.mockClear();
    await store.switchToPublicView("two");
    expect(storage.writeDesign).not.toHaveBeenCalled();
    await store.closePublicView("one");
    expect(useDesignStore.getState().publicView?.id).toBe("two");
    expect(useDesignStore.getState().publicViews.map((view) => view.id)).toEqual(["two"]);
    await store.closePublicView("two");
    expect(useDesignStore.getState().publicViews).toEqual([]);
    expect(useFactoryStore.getState().isReadOnly).toBe(false);
  });

  it("only Open a copy creates a design, and the copy is editable and unlinked", async () => {
    const post = { ...createEmptyProject(), name: "Public setup", metadata: { communityPlanId: "post" } };
    await useDesignStore.getState().viewPublicProject({ id: "post", name: post.name }, post);
    storage.writeDesign.mockClear();
    await copyViewedPost();
    expect(storage.writeDesign).toHaveBeenCalledTimes(1);
    const copy = storage.writeDesign.mock.calls[0][0];
    expect(copy.id).not.toBe("a");
    expect(copy.project.metadata?.communityPlanId).toBeUndefined();
    expect(useDesignStore.getState().activeDesignId).toBe(copy.id);
    expect(useDesignStore.getState().designs).toHaveLength(2);
    expect(useDesignStore.getState().publicView).toBeUndefined();
    expect(useFactoryStore.getState().isReadOnly).toBe(false);
  });
});


describe("one mode for every design", () => {
  const modeOf = () => {
    const project = useFactoryStore.getState().project;
    return { plan: project.planMode === true, solve: project.solveMode === true, pool: project.poolMode === true };
  };

  it("opens Build, Solve and Pool designs as plan boards and leaves what is stored alone", async () => {
    useFactoryStore.getState().markHydratedProject(createEmptyProject());
    useDesignStore.setState({ publicView: undefined, publicViews: [] });
    library(summary("a"), summary("b"), summary("c"));
    const records = new Map<string, DesignRecord>([
      ["a", { ...summary("a"), project: createEmptyProject() }],
      ["b", { ...summary("b"), project: { ...createEmptyProject(), solveMode: true } }],
      ["c", { ...summary("c"), project: { ...createEmptyProject(), solveMode: true, poolMode: true } }],
    ]);
    storage.readDesign.mockImplementation(async (id) => records.get(id));
    storage.writeDesign.mockImplementation(async (record) => { records.set(record.id, record); });
    storage.readActiveDesignId.mockReturnValue("a");
    await useDesignStore.getState().hydrate();
    for (const id of ["a", "b", "c", "a"]) {
      await useDesignStore.getState().switchToDesign(id);
      expect(modeOf()).toEqual({ plan: true, solve: true, pool: false });
    }
    await useDesignStore.getState().reloadActiveDesign();
    expect(modeOf()).toEqual({ plan: true, solve: true, pool: false });
    // Opening is a view: nothing was converted in storage.
    expect(records.get("a")?.project.planMode).toBeUndefined();
    expect(records.get("b")?.project.planMode).toBeUndefined();
    expect(records.get("c")?.project.poolMode).toBe(true);
    expect(storage.writeDesign).not.toHaveBeenCalled();
  });

  it("opens public posts in the one mode without writing personal designs", async () => {
    useDesignStore.setState({ activeDesignId: undefined, publicView: undefined, publicViews: [], designs: [] });
    const store = useDesignStore.getState();
    const original = { ...createEmptyProject(), solveMode: true, poolMode: true };
    await store.viewPublicProject({ id: "pool-post", name: "Pool" }, original);
    expect(modeOf()).toEqual({ plan: true, solve: true, pool: false });
    expect(useFactoryStore.getState().planNotice?.origin).toBe("pool");
    await store.viewPublicProject({ id: "build-post", name: "Build" }, createEmptyProject());
    expect(modeOf()).toEqual({ plan: true, solve: true, pool: false });
    expect(useFactoryStore.getState().planNotice).toBeNull();
    await store.switchToPublicView("pool-post");
    expect(modeOf()).toEqual({ plan: true, solve: true, pool: false });
    expect(original.poolMode).toBe(true);
    expect(storage.writeDesign).not.toHaveBeenCalled();
  });
});

describe("two browser tabs on one library (Jack, 2026-09-23: hours lost to a second tab)", () => {
  const T0 = "2026-09-23T10:00:00.000Z";
  const T1 = "2026-09-23T15:00:00.000Z";

  beforeEach(async () => {
    useDesignStore.setState({ publicView: undefined, publicViews: [], tabConflict: undefined });
    storage.readActiveDesignId.mockReturnValue("a");
  });

  /** This tab opens design "a" as stored at T0; returns the library map. */
  async function openAt(...more: DesignSummary[]) {
    const current = library(summary("a", { updatedAt: T0 }), ...more);
    await useDesignStore.getState().hydrate();
    storage.writeDesign.mockClear();
    return current;
  }

  /** Another tab saves a newer "a". */
  function otherTabSaves(current: Map<string, DesignSummary>) {
    current.set("a", { ...current.get("a")!, updatedAt: T1 });
  }

  const writesOf = (id: string) =>
    storage.writeDesign.mock.calls.filter(([record]) => record.id === id).length;

  it("复制当前设计遇到冲突时只打开本地冲突副本", async () => {
    const current = await openAt();
    useFactoryStore.getState().setProjectIdentity({ description: "本地编辑" });
    otherTabSaves(current);
    await useDesignStore.getState().copyDesign("a");

    expect(storage.writeDesign).toHaveBeenCalledTimes(1);
    const copy = storage.writeDesign.mock.calls[0][0];
    expect(copy.name).toBe("Design a (conflict copy)");
    expect(useDesignStore.getState().activeDesignId).toBe(copy.id);
    expect(useFactoryStore.getState().project.description).toBe("本地编辑");
    expect(current.get("a")?.updatedAt).toBe(T1);
  });

  it("复制后台设计时另存当前画布的冲突，打开选中的设计副本", async () => {
    const current = await openAt(summary("b"));
    useFactoryStore.getState().setProjectIdentity({ description: "本地编辑" });
    otherTabSaves(current);
    await useDesignStore.getState().copyDesign("b");

    const [[conflict], [copy]] = storage.writeDesign.mock.calls;
    expect(conflict.project.description).toBe("本地编辑");
    expect(copy.name).toBe("Design b copy");
    expect(useDesignStore.getState().activeDesignId).toBe(copy.id);
    expect(current.get("a")?.updatedAt).toBe(T1);
  });

  it("复制没有冲突的当前设计时先保存原件，再打开普通副本", async () => {
    await openAt();
    useFactoryStore.getState().setProjectIdentity({ description: "本地编辑" });
    storage.readDesign.mockImplementationOnce(async () => storage.writeDesign.mock.calls.at(-1)?.[0]);
    await useDesignStore.getState().copyDesign("a");

    const [[original], [copy]] = storage.writeDesign.mock.calls;
    expect(original.id).toBe("a");
    expect(copy.name).toBe("Design a copy");
    expect(useDesignStore.getState().activeDesignId).toBe(copy.id);
    expect(useFactoryStore.getState().project.description).toBe("本地编辑");
  });

  it("never saves an old copy over a newer version: this tab's edits become a copy", async () => {
    const current = await openAt();
    otherTabSaves(current);
    useFactoryStore.getState().renameProject("An edit made on the old copy");
    await useDesignStore.getState().saveActiveProject("a", useFactoryStore.getState().project);

    expect(writesOf("a")).toBe(0);
    expect(current.get("a")?.updatedAt).toBe(T1);
    const copy = storage.writeDesign.mock.calls.at(-1)?.[0];
    expect(copy?.name).toBe("Design a (conflict copy)");
    expect(useDesignStore.getState().activeDesignId).toBe(copy?.id);
    expect(useDesignStore.getState().tabConflict).toEqual({
      name: "Design a",
      copyId: copy?.id,
    });
  });

  it("冲突副本接管画布后不再指向原帖，撤销和再次保存也不带回关联", async () => {
    const current = await openAt();
    const factory = useFactoryStore.getState();
    factory.setProjectCommunityLink("post-a");
    factory.addAnnotation({
      kind: "text", text: "钢板", position: { x: 0, y: 0 }, size: { width: 200, height: 100 },
    });
    otherTabSaves(current);
    await useDesignStore.getState().saveActiveProject("a", useFactoryStore.getState().project);

    const copy = storage.writeDesign.mock.calls.at(-1)![0];
    expect(useDesignStore.getState().activeDesignId).toBe(copy.id);
    expect(copy.project.metadata?.communityPlanId).toBeUndefined();
    expect(useFactoryStore.getState().project.metadata?.communityPlanId).toBeUndefined();
    factory.undo();
    expect(useFactoryStore.getState().project.annotations ?? []).toHaveLength(0);
    await useDesignStore.getState().saveActiveProject(copy.id, useFactoryStore.getState().project);
    const saved = storage.writeDesign.mock.calls.at(-1)![0];
    expect(saved.id).toBe(copy.id);
    expect(saved.project.metadata?.communityPlanId).toBeUndefined();
    expect(writesOf(copy.id)).toBe(2);
    expect(writesOf("a")).toBe(0);
  });

  it("切换设计时保存的冲突副本不关联原帖，新画布保留自己的关联", async () => {
    const current = await openAt(summary("b"));
    useFactoryStore.getState().setProjectCommunityLink("post-a");
    otherTabSaves(current);
    storage.readDesign.mockResolvedValueOnce({
      ...summary("b"), project: { ...createEmptyProject(), metadata: { communityPlanId: "post-b" } },
    });
    await useDesignStore.getState().switchToDesign("b");

    expect(storage.writeDesign.mock.calls.at(-1)![0].project.metadata?.communityPlanId).toBeUndefined();
    expect(useDesignStore.getState().activeDesignId).toBe("b");
    expect(useFactoryStore.getState().project.metadata?.communityPlanId).toBe("post-b");
  });

  it("切换设计时保存的冲突副本沿用当前画布刚算出的统计", async () => {
    const current = await openAt(summary("b"));
    useFactoryStore.getState().setProjectIdentity({ description: "本地编辑" });
    otherTabSaves(current);
    await useDesignStore.getState().switchToDesign("b");

    const saved = storage.writeDesign.mock.calls.at(-1)![0];
    expect(saved.stats).toMatchObject({ cards: 0, euT: 0, takes: [], makes: [] });
  });

  it("新画布还在求解时不保存上一张图的耗电和物料筛选", async () => {
    await openAt();
    const { lastResult } = useFactoryStore.getState();
    useFactoryStore.setState({ lastResult: { ...lastResult, totalEuT: 8192, stale: true } });
    useFactoryStore.getState().setProjectIdentity({ description: "本地编辑" });
    await useDesignStore.getState().saveActiveProject("a", useFactoryStore.getState().project);

    const saved = storage.writeDesign.mock.calls.at(-1)![0];
    expect(saved.stats?.cards).toBe(0);
    expect(saved.stats?.euT).toBeUndefined();
    expect(saved.stats?.takes).toBeUndefined();
    expect(saved.stats?.makes).toBeUndefined();
  });

  it("an untouched old copy is never written, not even on the way out", async () => {
    const current = await openAt(summary("b"));
    otherTabSaves(current);
    await useDesignStore.getState().switchToDesign("b");
    expect(writesOf("a")).toBe(0);
    expect(current.get("a")?.updatedAt).toBe(T1);
  });

  it("writes nothing a background tab changed by itself", async () => {
    await openAt();
    tabs.editing = false;
    useFactoryStore.getState().renameProject("A recipe refresh, say");
    await useDesignStore.getState().saveActiveProject("a", useFactoryStore.getState().project);
    expect(storage.writeDesign).not.toHaveBeenCalled();
  });

  it("旧图标恢复不写入设计库，下一次实际编辑才保存原版引用", async () => {
    library(summary("a", { updatedAt: T0 }));
    const originalArt = "icon-01ee3e0af967b527.png";
    const personalArt = `/datasets/gtnh/local-2.9.2-personal-v1/textures/icons/item-${"4".repeat(64)}.png`;
    const before = {
      ...createEmptyProject(),
      icon: { kind: "item" as const, resourceId: "minecraft:iron_ingot", iconPath: personalArt },
    };
    storage.readDesign.mockResolvedValue({ ...summary("a", { updatedAt: T0 }), project: before });
    const pending = Promise.withResolvers<LegacyTexturePack>();
    const getPack = vi.mocked(getLegacyTexturePack);
    getPack.mockReturnValueOnce(pending.promise);
    vi.stubGlobal("window", {});
    try {
      await useDesignStore.getState().hydrate();
      pending.resolve({
        baselineId: "local-2.9.2",
        legacyId: "local-2.9.2-personal-v1",
        lookup: () => [],
        lookupByIdentity: () => [{ basename: originalArt, color: "#777777" }],
      });
      await pending.promise;
      const restored = useFactoryStore.getState().project;
      expect(restored.icon?.iconPath).toBe(`/datasets/gtnh/local-2.9.2/textures/icons/${originalArt}`);
      expect(before.icon.iconPath).toBe(personalArt);
      await useDesignStore.getState().saveActiveProject("a", restored);
      expect(writesOf("a")).toBe(0);
      useFactoryStore.getState().renameProject("真实编辑");
      await useDesignStore.getState().saveActiveProject("a", useFactoryStore.getState().project);
      expect(storage.writeDesign.mock.calls.at(-1)?.[0].project.icon).toEqual(restored.icon);
      expect(writesOf("a")).toBe(1);
    } finally {
      vi.unstubAllGlobals();
      getPack.mockReset();
    }
  });

  it("two saves in flight at once never make a conflict copy of this tab's own work", async () => {
    // A player on one browser tab got "(conflict copy) (conflict copy) ..."
    // over and over (2026-09-25): a big plan's write was still landing when
    // the next autosave started, both checked against the same stored version,
    // and the second one read the first as another tab's save.
    const current = await openAt();
    useFactoryStore.getState().renameProject("First edit");
    const first = useDesignStore.getState().saveActiveProject("a", useFactoryStore.getState().project);
    useFactoryStore.getState().renameProject("Second edit");
    const second = useDesignStore.getState().saveActiveProject("a", useFactoryStore.getState().project);
    await Promise.all([first, second]);

    expect(useDesignStore.getState().tabConflict).toBeUndefined();
    expect(useDesignStore.getState().activeDesignId).toBe("a");
    expect([...current.keys()]).toEqual(["a"]);
    expect(storage.writeDesign.mock.calls.at(-1)?.[0].project.name).toBe("Design a");
    expect(writesOf("a")).toBe(2);
  });

  it("a conflict copy of a conflict copy does not stack the words", async () => {
    const current = library(summary("a", { updatedAt: T0, name: "Oil (conflict copy)" }));
    await useDesignStore.getState().hydrate();
    otherTabSaves(current);
    useFactoryStore.getState().renameProject("An edit");
    await useDesignStore.getState().saveActiveProject("a", useFactoryStore.getState().project);
    expect(current.get(useDesignStore.getState().tabConflict!.copyId)?.name).toBe("Oil (conflict copy) (2)");
  });

  it("a conflict copy's name fits the account's 80 characters", async () => {
    const long = "a".repeat(78);
    const current = library(summary("a", { updatedAt: T0, name: long }));
    await useDesignStore.getState().hydrate();
    otherTabSaves(current);
    useFactoryStore.getState().renameProject("An edit");
    await useDesignStore.getState().saveActiveProject("a", useFactoryStore.getState().project);
    const copyName = current.get(useDesignStore.getState().tabConflict!.copyId)!.name;
    expect(copyName.length).toBeLessThanOrEqual(80);
    expect(copyName.endsWith("(conflict copy)")).toBe(true);
  });

  it("saves its own edits and tells the other tabs", async () => {
    const current = await openAt();
    useFactoryStore.getState().renameProject("Real work");
    await useDesignStore.getState().saveActiveProject("a", useFactoryStore.getState().project);
    expect(writesOf("a")).toBe(1);
    expect(tabs.announced.map((message) => message.designId)).toEqual(["a"]);
    expect(tabs.announced[0]?.updatedAt).toBe(current.get("a")?.updatedAt);
  });

  async function withTabSync(check: (focus: () => void) => Promise<void>) {
    const events = new EventTarget();
    vi.stubGlobal("document", {
      visibilityState: "visible",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal("window", events);
    const stop = startDesignTabSync();
    try {
      await check(() => events.dispatchEvent(new Event("focus")));
    } finally {
      stop();
      vi.unstubAllGlobals();
    }
  }

  it("另一页删除当前设计后，重新聚焦时回到设计库，避免继续编辑无法保存的画布", async () => {
    const current = await openAt(summary("b"));
    await withTabSync(async (focus) => {
      current.delete("a");
      focus();
      await vi.waitFor(() => expect(useDesignStore.getState().designs.map((design) => design.id)).toEqual(["b"]));
      expect(useDesignStore.getState().activeDesignId).toBeUndefined();
      expect(readLibraryTabState().active).toBe(true);
      expect(storage.writeDesign).not.toHaveBeenCalled();
    });
  });

  it("另一页删除当前设计时，将尚未保存的编辑保留为冲突副本", async () => {
    const current = await openAt();
    useFactoryStore.getState().setProjectIdentity({ description: "本地修改" });
    await withTabSync(async (focus) => {
      current.delete("a");
      focus();
      await vi.waitFor(() => expect(useDesignStore.getState().designs.some((design) => design.id === "a")).toBe(false));
      expect(storage.writeDesign).toHaveBeenCalledTimes(1);
      const copy = storage.writeDesign.mock.calls[0][0];
      expect(copy.name).toBe("Design a (conflict copy)");
      expect(copy.project.description).toBe("本地修改");
      expect(useDesignStore.getState().activeDesignId).toBe(copy.id);
      expect([...current.keys()]).toEqual([copy.id]);
    });
  });

  it.each(["重新聚焦", "自动保存", "切换设计", "刷新后保存", "刷新后切换"])("另一页撤销共享后，%s 不把共享稿另存为个人设计", async (action) => {
    const current = library(
      summary("a", { cloud: { ownerId: "owner", ownerName: "Alice", designId: "shared" } }),
      summary("b"),
    );
    await useDesignStore.getState().hydrate();
    useFactoryStore.getState().setProjectIdentity({ description: "共享稿上尚未保存的输入" });
    current.delete("a");
    if (action.startsWith("刷新")) await useDesignStore.getState().refreshLibrary();
    if (action === "重新聚焦") {
      await withTabSync(async (focus) => {
        focus();
        await vi.waitFor(() => expect(useDesignStore.getState().activeDesignId).not.toBe("a"));
      });
    } else if (action.includes("切换")) {
      await useDesignStore.getState().switchToDesign("b");
    } else {
      await useDesignStore.getState().saveActiveProject("a", useFactoryStore.getState().project);
    }

    expect(storage.writeDesign).not.toHaveBeenCalled();
    expect([...current.keys()]).toEqual(["b"]);
    expect(useDesignStore.getState().activeDesignId).toBe(action.includes("切换") ? "b" : undefined);
    expect(useDesignStore.getState().tabConflict).toBeUndefined();
  });

  it.each(["自动保存", "切换设计"])("设计列表先刷新时，%s 仍保留被另一页删除的画布编辑", async (action) => {
    const current = await openAt(summary("b"));
    useFactoryStore.getState().setProjectIdentity({ description: "本地修改" });
    current.delete("a");
    const store = useDesignStore.getState();
    await store.refreshLibrary();
    if (action === "自动保存") {
      await store.saveActiveProject("a", useFactoryStore.getState().project);
    } else {
      await store.switchToDesign("b");
    }
    expect(storage.writeDesign).toHaveBeenCalledTimes(1);
    const copy = storage.writeDesign.mock.calls[0][0];
    expect(copy.name).toBe("Design a (conflict copy)");
    expect(copy.project.description).toBe("本地修改");
    expect(current.has("a")).toBe(false);
    expect(useDesignStore.getState().activeDesignId).toBe(action === "自动保存" ? copy.id : "b");
  });

  function delayReload(design: DesignSummary) {
    const pending = Promise.withResolvers<DesignRecord>();
    storage.readDesign.mockReturnValueOnce(pending.promise);
    const reload = useDesignStore.getState().reloadActiveDesign();
    return () => {
      pending.resolve({ ...design, project: createEmptyProject() });
      return reload;
    };
  }

  it("读取另一页的版本期间新做的编辑仍能存为冲突副本", async () => {
    const current = await openAt();
    otherTabSaves(current);
    const finish = delayReload(current.get("a")!);
    useFactoryStore.getState().setProjectIdentity({ description: "本地修改" });
    await finish();

    expect(useFactoryStore.getState().project.description).toBe("本地修改");
    await useDesignStore.getState().saveActiveProject("a", useFactoryStore.getState().project);
    expect(writesOf("a")).toBe(0);
    expect(storage.writeDesign.mock.calls[0][0].project.description).toBe("本地修改");
  });

  it("切换设计后不被上一个设计迟到的读取结果拉回", async () => {
    const current = await openAt(summary("b"));
    const finish = delayReload(current.get("a")!);
    await useDesignStore.getState().switchToDesign("b");
    await finish();
    expect(useDesignStore.getState().activeDesignId).toBe("b");
  });

  it("读取期间切换到只读帖子时保留帖子画布", async () => {
    const current = await openAt();
    const finish = delayReload(current.get("a")!);
    await useDesignStore.getState().viewPublicProject({ id: "post", name: "公开设计" }, createEmptyProject());
    await finish();
    expect(useDesignStore.getState().publicView?.id).toBe("post");
    expect(useFactoryStore.getState().isReadOnly).toBe(true);
    expect(storage.writeDesign).not.toHaveBeenCalled();
  });

  it("读取期间已保存的新版本不会被旧快照覆盖", async () => {
    const current = await openAt();
    const finish = delayReload(current.get("a")!);
    useFactoryStore.getState().setProjectIdentity({ description: "刚保存" });
    await useDesignStore.getState().saveActiveProject("a", useFactoryStore.getState().project);
    await finish();
    expect(useFactoryStore.getState().project.description).toBe("刚保存");
  });

  it("读取期间已进入实时编辑的画布不再从本地副本加载", async () => {
    const current = await openAt();
    const finish = delayReload(current.get("a")!);
    const canvas = useFactoryStore.getState().project;
    setLiveDesignId("a");
    try {
      await finish();
      expect(useFactoryStore.getState().project).toBe(canvas);
    } finally {
      setLiveDesignId(undefined);
    }
  });

  it("loads another tab's save when it has nothing of its own, and keeps its edits when it has", async () => {
    const current = await openAt();
    await withTabSync(async () => {
      otherTabSaves(current);
      const newer = { ...createEmptyProject(), notes: "Three hours of tetranitromethane" };
      storage.readDesign.mockImplementation(async (id) =>
        id === "a" ? { ...current.get("a")!, project: newer } : undefined,
      );
      tabs.heard?.({ designId: "a", updatedAt: T1 });
      await vi.waitFor(() =>
        expect(useFactoryStore.getState().project.notes).toBe("Three hours of tetranitromethane"),
      );

      // Now this tab edits, and another save arrives: its edits stay put.
      useFactoryStore.getState().renameProject("Mine");
      current.set("a", { ...current.get("a")!, updatedAt: "2026-09-23T16:00:00.000Z" });
      tabs.heard?.({ designId: "a", updatedAt: "2026-09-23T16:00:00.000Z" });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(useFactoryStore.getState().project.name).toBe("Mine");
    });
  });
});
