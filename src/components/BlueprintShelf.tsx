"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowBigUp, Download } from "lucide-react";
import { BOARD_GRID, snapPositionToGrid } from "@/lib/board-grid";
import { BLUEPRINT_NAME_MAX_LENGTH } from "@/lib/blueprints/types";
import { useDialogA11y } from "@/lib/hooks/use-dialog-a11y";
import { tr } from "@/lib/i18n";
import { useLocaleRevision } from "@/lib/i18n/use-locale";
import { useBlueprintStore } from "@/store/blueprint-store";
import { useDesignStore } from "@/store/design-store";
import {
  captureBoardSelection,
  projectBlockerRects,
  useFactoryStore,
  type BoardClipboardPayload,
} from "@/store/factory-store";
import { Face } from "./library/LibraryTile";
import { formatRelativeDate, TierBadge } from "./shelf-cards";

/** 整组放在原有卡片右侧。分组内部的相对坐标交给画布原有的粘贴逻辑处理。 */
function insertBlueprint(payload: BoardClipboardPayload) {
  const state = useFactoryStore.getState();
  const occupied = projectBlockerRects(state.project);
  for (const note of state.project.annotations ?? []) {
    if (!note.pocketId) occupied.push({ ...note.position, ...note.size });
  }
  const groups = new Set(payload.pockets.map((group) => group.id));
  const roots = [
    ...payload.pockets.filter((group) => !groups.has(group.parentPocketId ?? "")),
    ...[...payload.nodes, ...payload.storages, ...payload.annotations].filter((item) => !groups.has(item.pocketId ?? "")),
  ];
  if (!roots.length) return false;
  const offset = snapPositionToGrid({
    x: (occupied.length ? Math.max(...occupied.map((r) => r.x + r.width)) + 2 * BOARD_GRID : 0)
      - Math.min(...roots.map((item) => item.position.x)),
    y: (occupied.length ? Math.min(...occupied.map((r) => r.y)) : 0)
      - Math.min(...roots.map((item) => item.position.y)),
  });
  const ids = state.pasteBoardItems(payload, offset);
  if (!ids.length) return false;
  state.setPendingBoardSelection(ids);
  state.frameBoardNodes(ids);
  return true;
}

/** 只在玩家打开蓝图库时读取列表，点击插入后才取回蓝图正文。 */
export function BlueprintShelf({ designId, onClose }: { designId: string; onClose: () => void }) {
  useLocaleRevision();
  const dialog = useRef<HTMLDivElement>(null);
  useDialogA11y(dialog, { onClose });
  const store = useBlueprintStore();
  const { refresh, refreshPublic } = store;
  const [mine, setMine] = useState(true);
  const [armed, setArmed] = useState<string>();
  const [error, setError] = useState<string>();
  const hasSelection = useFactoryStore((state) => state.selectedBoardIds.length > 0);
  const locked = useFactoryStore((state) => state.checklistMode || state.isReadOnly);
  const rows = mine ? store.blueprints : store.publicBlueprints;
  const loading = mine ? store.isLoading : store.isPublicLoading;
  const busy = loading || Boolean(store.busyId);
  const failure = error ?? (mine ? store.error : store.publicError);

  useEffect(() => {
    if (mine) void refresh();
    else void refreshPublic();
  }, [mine, refresh, refreshPublic]);

  const saveSelection = () => {
    const { project, selectedBoardIds } = useFactoryStore.getState();
    const payload = captureBoardSelection(project, selectedBoardIds);
    if (!payload || payload.nodes.length + payload.storages.length + payload.pockets.length === 0) {
      setError("Blueprint has no cards in it.");
      return;
    }
    setError(undefined);
    setArmed(undefined);
    const name = payload.pockets[0]?.name || project.name;
    store.setSaveRequest({ payload, name: name.slice(0, BLUEPRINT_NAME_MAX_LENGTH) });
  };

  const insert = async (id: string) => {
    setError(undefined);
    const payload = mine ? await store.load(id) : await store.downloadPublic(id);
    // 等待下载期间可能已经取消或切换了计划，不能往别的画布粘贴。
    if (!payload || !dialog.current || useDesignStore.getState().activeDesignId !== designId) return;
    if (!insertBlueprint(payload)) {
      setError("Blueprint has no cards in it.");
      return;
    }
    onClose();
  };

  const switchShelf = (own: boolean) => {
    setArmed(undefined);
    setError(undefined);
    setMine(own);
  };

  return (
    <div className="pn-backdrop" onKeyDown={(event) => {
      if (event.key !== "Tab" && event.key !== "Escape") event.stopPropagation();
    }}>
      <div className="pn" data-wide="" ref={dialog} role="dialog" aria-modal="true" aria-label={tr("Blueprints")}>
        <div className="pn-title">
          <span>{tr("Blueprints")}</span>
          <button type="button" className="pn-x" aria-label={tr("Close")} onClick={onClose} />
        </div>
        <div className="pn-body">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="pn-key" disabled={busy} aria-pressed={mine} data-primary={mine || undefined}
              onClick={() => switchShelf(true)}>{tr("My blueprints")}</button>
            <button type="button" className="pn-key" disabled={busy} aria-pressed={!mine} data-primary={!mine || undefined}
              onClick={() => switchShelf(false)}>{tr("Community blueprints")}</button>
            {mine ? (
              <button type="button" className="pn-key ml-auto" disabled={busy || !hasSelection}
                onClick={saveSelection}>{tr("Save selection")}</button>
            ) : (
              <form className="flex min-w-0 flex-1 gap-1" onSubmit={(event) => {
                event.preventDefault();
                if (busy) return;
                const search = String(new FormData(event.currentTarget).get("search")).trim();
                if (search === store.publicSearch) void refreshPublic();
                else store.setPublicSearch(search);
              }}>
                <input type="search" name="search" className="pn-field min-w-24" maxLength={80}
                  defaultValue={store.publicSearch} placeholder={tr("Search blueprints")} aria-label={tr("Search blueprints")} />
                <button type="submit" className="pn-key" disabled={busy}>{tr("Search")}</button>
              </form>
            )}
          </div>
          {mine && !hasSelection ? <p className="pn-note">{tr("Select cards to save a blueprint, or insert one on the board.")}</p> : null}
          {failure ? <p role="alert" className="pn-err">{tr(failure)}</p> : null}
          {loading ? <p role="status">{tr("Loading...")}</p> : null}
          {!loading && !failure && rows.length === 0 ? <p className="pn-note">{tr("No blueprints yet.")}</p> : null}
          {!loading && rows.map((row) => (
            <div key={row.id} className="flex flex-wrap items-center gap-2 border-t border-line pt-2">
              <Face icon={row.icon} size={36} />
              <div className="min-w-0 flex-[1_1_170px]">
                <div className="flex items-center gap-1">
                  <span className="truncate" title={row.name}>{row.name}</span>
                  <TierBadge tier={row.highestTier} />
                </div>
                <div className="pn-note truncate">
                  {mine ? row.isPublic ? tr("Posted") : tr("Private: only you can see it") : row.authorName}
                  {" · "}{formatRelativeDate(row.publishedAt ?? row.createdAt)}
                  {row.tags.map((tag) => ` #${tag}`)}
                </div>
              </div>
              <div className="ml-auto flex items-center gap-2">
                {mine ? (
                  <>
                    <button type="button" className="pn-key" disabled={busy} onClick={() => {
                      setArmed(undefined);
                      void store.publish(row.id, !row.isPublic);
                    }}>{row.isPublic ? tr("Make private") : tr("Publish to members")}</button>
                    <button type="button" className="pn-key" disabled={busy} onClick={() => {
                      if (armed !== row.id) return setArmed(row.id);
                      setArmed(undefined);
                      void store.remove(row.id);
                    }}>{armed === row.id ? tr("Confirm delete") : tr("Delete")}</button>
                  </>
                ) : (
                  <>
                    <span className="pn-note inline-flex items-center gap-1"><Download size={13} />{row.downloads}</span>
                    <button type="button" className="pn-key" disabled={busy} aria-pressed={row.myVote === 1}
                      data-primary={row.myVote === 1 || undefined} aria-label={row.myVote === 1 ? tr("Remove your vote") : tr("Vote up")}
                      onClick={() => void store.vote(row.id, 1)}><ArrowBigUp size={14} />{row.score}</button>
                  </>
                )}
                <button type="button" className="pn-key" disabled={busy || locked} onClick={() => void insert(row.id)}>
                  {tr("Add to board")}
                </button>
              </div>
            </div>
          ))}
          {!mine && store.publicHasMore ? (
            <button type="button" className="pn-key" disabled={busy} onClick={() => void store.loadMorePublic()}>
              {tr("Load more blueprints")}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
