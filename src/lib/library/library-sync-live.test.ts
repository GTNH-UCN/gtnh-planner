import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DesignRecord, DesignSummary } from "@/lib/designs/design-library";

/**
 * The account sync beside live plans: a plan open live is the live service's
 * to write, so its body never goes in a push; the account's 409 `{ live: true }`
 * (open live elsewhere) sends the push again without it, quietly; copies of
 * plans shared with us are never pushed as ours, and go once unshared.
 */

const storage = vi.hoisted(() => ({ records: new Map<string, DesignRecord>() }));
vi.mock("@/lib/designs/design-storage", () => ({
  listDesignSummaries: vi.fn(async () =>
    [...storage.records.values()].map((record) => {
      const summary: Partial<DesignRecord> = { ...record };
      delete summary.project;
      return summary as DesignSummary;
    }),
  ),
  listDesignFolders: vi.fn(async () => []),
  readDesign: vi.fn(async (id: string) => storage.records.get(id)),
  writeDesign: vi.fn(async (record: DesignRecord) => {
    storage.records.set(record.id, record);
  }),
  writeDesignIfUnchanged: vi.fn(async (record: DesignRecord, expected?: string) => {
    if (expected !== undefined && storage.records.get(record.id)?.updatedAt !== expected) return "conflict";
    storage.records.set(record.id, record);
    return "written";
  }),
  writeDesignSummary: vi.fn(async (summary: DesignSummary) => {
    const record = storage.records.get(summary.id);
    if (record) {
      storage.records.set(summary.id, { ...summary, project: record.project });
    }
  }),
  writeDesignFolder: vi.fn(async () => undefined),
  deleteDesign: vi.fn(async (id: string) => {
    storage.records.delete(id);
  }),
  deleteDesignFolder: vi.fn(async () => undefined),
  readActiveDesignId: vi.fn(() => undefined),
  writeActiveDesignId: vi.fn(),
}));
vi.mock("@/lib/designs/design-camera", () => ({
  keepDesignCameras: vi.fn(),
  forgetDesignCameras: vi.fn(),
  rememberDesignCamera: vi.fn(),
  readDesignCamera: vi.fn(),
  beginDesignCameraHandover: vi.fn(),
}));

const remote = vi.hoisted(() => ({
  library: { designs: [], folders: [], shared: [] } as {
    designs: unknown[];
    folders: unknown[];
    shared: unknown[];
  },
  pushes: [] as Array<{ id: string; body: Record<string, unknown> }>,
  liveIds: new Set<string>(),
}));
vi.mock("./client", () => ({
  fetchRemoteLibrary: vi.fn(async () => remote.library),
  fetchRemoteDesignPlan: vi.fn(async () => {
    throw new Error("no plan pulls in these tests");
  }),
  pushRemoteDesign: vi.fn(async (id: string, body: Record<string, unknown>) => {
    remote.pushes.push({ id, body });
    if (body.plan !== undefined && remote.liveIds.has(id)) {
      throw Object.assign(new Error("This plan is open live."), { live: true });
    }
    return { design: { id, updatedAt: body.updatedAt }, behind: false };
  }),
  deleteRemoteDesign: vi.fn(async () => undefined),
  pushRemoteFolder: vi.fn(async () => ({ folder: {}, behind: false })),
  deleteRemoteFolder: vi.fn(async () => undefined),
}));

import { createEmptyProject } from "@/examples";
import { toDesignSummary } from "@/lib/designs/design-library";
import { deleteDesign, listDesignSummaries, readDesign, writeDesign, writeDesignIfUnchanged } from "@/lib/designs/design-storage";
import { forgetDetachedBase, keepDetachedBase, readDetachedBase } from "@/lib/live/live-pending-store";
import { liveShape } from "@/lib/live/live-shape";
import type { FactoryAnnotation, FactoryProject } from "@/lib/model/types";
import { useCommunityAuthStore } from "@/store/community-auth-store";
import { useDesignStore } from "@/store/design-store";
import { useFactoryStore } from "@/store/factory-store";
import { setLiveDesignId } from "@/store/live-edit-gate";
import { useCloudLibraryStore } from "./cloud-library";
import { fetchRemoteDesignPlan } from "./client";
import { syncLibraryNow, useLibrarySyncStore } from "./library-sync";

const OWNER = "33333333-3333-4333-8333-333333333333";

function record(id: string, extra: Partial<DesignRecord> = {}): DesignRecord {
  return {
    id,
    name: `Design ${id}`,
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-02T00:00:00.000Z",
    project: createEmptyProject(),
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  storage.records.clear();
  remote.pushes = [];
  remote.liveIds.clear();
  remote.library = { designs: [], folders: [], shared: [] };
  setLiveDesignId(undefined);
  useDesignStore.setState({ designs: [], activeDesignId: undefined, isHydrated: false, tabConflict: undefined });
  useCommunityAuthStore.setState({ user: { username: "ann" }, hasHydrated: true });
});

describe("账号同步删除正在编辑的设计", () => {
  const id = "editor-1";

  async function openDeleted(extra: Partial<DesignRecord> = {}) {
    const original = record(id, { remoteUpdatedAt: "2026-10-02T00:00:00.000Z", ...extra });
    storage.records.set(id, original);
    const deletedAt = "2026-10-03T00:00:00.000Z";
    remote.library.designs = [{ id, updatedAt: deletedAt, deletedAt }];
    await useDesignStore.getState().hydrate();
    expect(useDesignStore.getState().activeDesignId).toBe(id);
  }

  it("自动保存前保留独立冲突副本，延迟到达的旧保存不会复活原件", async () => {
    await openDeleted();
    useFactoryStore.getState().setProjectCommunityLink("post-1");
    useFactoryStore.getState().setProjectIdentity({ description: "等候自动保存" });
    const draft = useFactoryStore.getState().project;
    await syncLibraryNow();
    await useDesignStore.getState().saveActiveProject(id, draft);

    expect(useLibrarySyncStore.getState().state).toBe("idle");
    expect(storage.records.has(id)).toBe(false);
    expect(storage.records.size).toBe(1);
    const [copy] = [...storage.records.values()];
    expect(copy.name).toBe("Design editor-1 (conflict copy)");
    expect(copy.remoteUpdatedAt).toBeUndefined();
    expect(copy.project.metadata?.communityPlanId).toBeUndefined();
    expect(copy.project.description).toBe("等候自动保存");
    expect(useFactoryStore.getState().project.description).toBe("等候自动保存");
    expect(useDesignStore.getState().activeDesignId).toBe(copy.id);
    expect(useDesignStore.getState().tabConflict?.copyId).toBe(copy.id);
    await syncLibraryNow();
    expect(remote.pushes.map((push) => push.id)).toEqual([copy.id]);
  });

  it.each(["未修改", "主动删除", "撤销共享", "实时协作"])("%s时不生成冲突副本", async (reason) => {
    await openDeleted(reason === "撤销共享"
      ? { cloud: { ownerId: OWNER, ownerName: "carol", designId: "other" } }
      : {});
    if (reason === "实时协作") setLiveDesignId(id);
    if (reason !== "未修改") useFactoryStore.getState().setProjectIdentity({ description: "旧画布" });
    if (reason === "主动删除") await useDesignStore.getState().removeDesign(id);
    else await syncLibraryNow();
    expect(storage.records.has(id)).toBe(false);
    expect(storage.records.size).toBe(1);
    expect(useDesignStore.getState().tabConflict).toBeUndefined();
    expect(useFactoryStore.getState().project.description).toBeUndefined();
    expect(remote.pushes).toEqual([]);
  });

  it("写副本失败时保留原件和画布并报告同步失败，重试成功后再删除", async () => {
    await openDeleted();
    useFactoryStore.getState().setProjectIdentity({ description: "保留" });
    vi.mocked(writeDesign).mockRejectedValueOnce(new Error("空间不足"));
    await syncLibraryNow();
    expect(useLibrarySyncStore.getState()).toMatchObject({ state: "error", message: "空间不足" });
    expect(storage.records.has(id)).toBe(true);
    expect(useDesignStore.getState().activeDesignId).toBe(id);
    expect(useFactoryStore.getState().project.description).toBe("保留");
    expect(useDesignStore.getState().tabConflict).toBeUndefined();

    await syncLibraryNow();
    expect(useLibrarySyncStore.getState().state).toBe("idle");
    expect(storage.records.has(id)).toBe(false);
    expect([...storage.records.values()][0].project.description).toBe("保留");
  });

  it("删除与尚未写完的自动保存相遇时只留下一个副本", async () => {
    await openDeleted();
    useFactoryStore.getState().setProjectIdentity({ description: "写入中" });
    const pending = Promise.withResolvers<void>();
    vi.mocked(writeDesignIfUnchanged).mockImplementationOnce(async (design) => {
      await pending.promise;
      storage.records.set(design.id, design);
      return "written";
    });
    const save = useDesignStore.getState().saveActiveProject(id, useFactoryStore.getState().project);
    const sync = syncLibraryNow();
    await vi.waitFor(() => expect(vi.mocked(listDesignSummaries).mock.calls.length).toBeGreaterThan(1));
    pending.resolve();
    await Promise.all([save, sync]);
    expect(storage.records.has(id)).toBe(false);
    expect(storage.records.size).toBe(1);
    expect([...storage.records.values()][0].project.description).toBe("写入中");
    expect(useFactoryStore.getState().project.description).toBe("写入中");
  });

  it.each(["删除", "读取相邻设计"])("等待%s期间切换到其他设计后，保留玩家的选择", async (phase) => {
    await openDeleted();
    storage.records.set("b", record("b"));
    storage.records.set("c", record("c"));
    await useDesignStore.getState().refreshLibrary();
    const pending = Promise.withResolvers<void>();
    if (phase === "删除") {
      vi.mocked(deleteDesign).mockImplementationOnce(async (target) => {
        await pending.promise;
        storage.records.delete(target);
      });
    } else {
      vi.mocked(readDesign).mockImplementationOnce(async (target) => {
        await pending.promise;
        return storage.records.get(target);
      });
    }
    const sync = syncLibraryNow();
    await vi.waitFor(() => {
      if (phase === "删除") expect(deleteDesign).toHaveBeenCalledWith(id);
      else expect(readDesign).toHaveBeenCalledWith("c");
    });
    await useDesignStore.getState().switchToDesign("b");
    pending.resolve();
    await sync;
    expect(storage.records.has(id)).toBe(false);
    expect(useDesignStore.getState().activeDesignId).toBe("b");
  });

  it("最初没有修改时，等待删除期间输入的内容也保留为副本", async () => {
    await openDeleted();
    const pending = Promise.withResolvers<void>();
    vi.mocked(deleteDesign).mockImplementationOnce(async (target) => {
      await pending.promise;
      storage.records.delete(target);
    });
    const sync = syncLibraryNow();
    await vi.waitFor(() => expect(deleteDesign).toHaveBeenCalledWith(id));
    useFactoryStore.getState().setProjectIdentity({ description: "刚输入" });
    pending.resolve();
    await sync;
    expect(storage.records.has(id)).toBe(false);
    expect(storage.records.size).toBe(1);
    expect([...storage.records.values()][0].project.description).toBe("刚输入");
    expect(useFactoryStore.getState().project.description).toBe("刚输入");
  });
});

describe("the account sync beside live plans", () => {
  it.each(["自动保存", "切换设计"])("共享图在另一页被更新时，%s 只在本机保留本页编辑，撤销共享后移除", async (action) => {
    const ref = { ownerId: OWNER, ownerName: "carol", designId: "shared-1" };
    const shared = record("shared-copy", { cloud: ref });
    storage.records.set(shared.id, shared);
    storage.records.set("mine", record("mine"));
    remote.library.shared = [{ ownerId: OWNER, id: ref.designId }];
    await useDesignStore.getState().hydrate();
    await useDesignStore.getState().switchToDesign(shared.id);
    useFactoryStore.getState().setProjectIdentity({ description: "本页修改" });
    storage.records.set(shared.id, {
      ...shared,
      updatedAt: "2026-10-03T00:00:00.000Z",
      project: { ...shared.project, description: "另一页修改" },
    });
    if (action === "自动保存") {
      await useDesignStore.getState().saveActiveProject(shared.id, useFactoryStore.getState().project);
    } else {
      await useDesignStore.getState().switchToDesign("mine");
    }

    await syncLibraryNow();
    expect(remote.pushes.map(({ id }) => id)).toEqual(["mine"]);
    expect(storage.records.get(shared.id)?.project.description).toBe("另一页修改");
    const draft = [...storage.records.values()].find((entry) => entry.project.description === "本页修改")!;
    expect(draft.cloud).toBeUndefined();
    expect(toDesignSummary(draft).sharedConflictOf).toEqual(ref);
    expect(useDesignStore.getState().activeDesignId).toBe(action === "自动保存" ? draft.id : "mine");
    expect(await useDesignStore.getState().openSharedDesign(ref, shared.name)).toBe(true);
    expect(useDesignStore.getState().activeDesignId).toBe(shared.id);
    await useDesignStore.getState().switchToDesign(draft.id);
    const mine = storage.records.get("mine")!;
    remote.library.designs = [{ id: mine.id, updatedAt: mine.updatedAt, planUpdatedAt: mine.updatedAt }];
    remote.library.shared = [];
    await syncLibraryNow();
    expect([...storage.records.keys()]).toEqual(["mine"]);
    expect(remote.pushes.map(({ id }) => id)).toEqual(["mine"]);
  });

  it("never sends the body of a plan open live in this tab", async () => {
    storage.records.set("design-open-1", record("design-open-1"));
    setLiveDesignId("design-open-1");

    await syncLibraryNow();

    expect(remote.pushes).toHaveLength(1);
    expect(remote.pushes[0]!.body.plan).toBeUndefined();
    expect(useLibrarySyncStore.getState().state).toBe("idle");
  });

  it("sends a plan open live elsewhere again without its body, not as an error", async () => {
    storage.records.set("design-else-1", record("design-else-1"));
    remote.liveIds.add("design-else-1");

    await syncLibraryNow();

    expect(remote.pushes.map((push) => push.body.plan === undefined)).toEqual([false, true]);
    expect(useLibrarySyncStore.getState()).toMatchObject({ state: "idle" });
    expect(storage.records.get("design-else-1")!.remoteUpdatedAt).toBe("2026-10-02T00:00:00.000Z");
    // No conflict copy: still the one design.
    expect([...storage.records.keys()]).toEqual(["design-else-1"]);
  });

  it("never pushes a shared plan's copy as ours, and drops it once it is no longer shared", async () => {
    const ref = { ownerId: OWNER, ownerName: "carol", designId: "design-shared-1" };
    storage.records.set("shared-copy", record("shared-copy", { cloud: ref }));
    remote.library = {
      designs: [],
      folders: [],
      shared: [
        {
          ownerId: OWNER,
          ownerName: "carol",
          id: "design-shared-1",
          name: "Carol's plan",
          icon: null,
          updatedAt: "2026-10-02T00:00:00.000Z",
          planUpdatedAt: "2026-10-02T00:00:00.000Z",
          members: [],
        },
      ],
    };

    await syncLibraryNow();
    expect(remote.pushes).toEqual([]);
    expect(storage.records.has("shared-copy")).toBe(true);
    expect(useCloudLibraryStore.getState().shared?.map((plan) => plan.name)).toEqual([
      "Carol's plan",
    ]);

    remote.library = { designs: [], folders: [], shared: [] };
    await syncLibraryNow();
    expect(remote.pushes).toEqual([]);
    expect(storage.records.has("shared-copy")).toBe(false);
  });

  it("counts edits made away from a live room from the plan the account took", async () => {
    const stored = record("design-away-1", { project: withNotes(note("n1", "one"), note("n2", "mine")) });
    storage.records.set("design-away-1", stored);
    await keepDetachedBase("design-away-1", liveShape(withNotes(note("n1", "one"))));

    await syncLibraryNow();

    expect(remote.pushes[0]!.body.plan).toBeDefined();
    expect(await readDetachedBase("design-away-1")).toEqual(liveShape(stored.project));
    await forgetDetachedBase("design-away-1");
  });

  it("keeps edits made away from a live room on top of a newer plan pulled from the account", async () => {
    // Built offline here; meanwhile the plan moved in the account (the game, another device).
    storage.records.set(
      "design-away-2",
      record("design-away-2", {
        updatedAt: "2026-10-03T00:00:00.000Z",
        remoteUpdatedAt: "2026-10-02T00:00:00.000Z",
        project: withNotes(note("n1", "one"), note("n2", "built offline")),
      }),
    );
    await keepDetachedBase("design-away-2", liveShape(withNotes(note("n1", "one"))));
    const meta = {
      id: "design-away-2",
      name: "Design design-away-2",
      icon: null,
      folderId: null,
      closed: false,
      favorite: false,
      order: null,
      communityPlanId: null,
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-04T00:00:00.000Z",
      planUpdatedAt: "2026-10-04T00:00:00.000Z",
    };
    remote.library = { designs: [meta], folders: [], shared: [] };
    vi.mocked(fetchRemoteDesignPlan).mockResolvedValueOnce({
      design: meta,
      plan: withNotes(note("n1", "one"), note("n9", "from the game")),
    } as unknown as Awaited<ReturnType<typeof fetchRemoteDesignPlan>>);

    await syncLibraryNow();

    const pulled = storage.records.get("design-away-2")!;
    expect(pulled.project.annotations?.map((entry) => entry.text)).toEqual(["one", "from the game", "built offline"]);
    // Newer than the account's copy: the next run sends it.
    expect(Date.parse(pulled.updatedAt)).toBeGreaterThan(Date.parse(meta.updatedAt));
    await forgetDetachedBase("design-away-2");
  });
});

function note(id: string, text: string): FactoryAnnotation {
  return { id, kind: "text", text, position: { x: 0, y: 0 }, size: { width: 200, height: 40 } } as FactoryAnnotation;
}

function withNotes(...annotations: FactoryAnnotation[]): FactoryProject {
  return { ...createEmptyProject(), annotations };
}
