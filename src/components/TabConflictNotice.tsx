"use client";

import { tr } from "@/lib/i18n";
import { useLocaleRevision } from "@/lib/i18n/use-locale";
import { CopyCheck, X } from "lucide-react";
import { useDesignStore } from "@/store/design-store";

/** 原设计发生变更或被删除时，告诉玩家在哪里找到本页的修改。 */
export function TabConflictNotice() {
  useLocaleRevision();

  const conflict = useDesignStore((state) => state.tabConflict);
  const copy = useDesignStore((state) => conflict && state.designs.find((design) => design.id === conflict.copyId));
  const dismiss = useDesignStore((state) => state.dismissTabConflict);
  if (!conflict || !copy) {
    return null;
  }
  return (
    <div
      role="status"
      className="flex min-w-0 items-center gap-2 border-b border-amber-700/60 bg-amber-950/60 px-3 py-1.5 text-xs text-amber-100"
    >
      <CopyCheck aria-hidden className="h-3.5 w-3.5 shrink-0" />
      <p className="min-w-0 flex-1">
        {tr("The design “")}{conflict.name}{tr("” was changed or deleted. Your edits were saved as “")}{copy.name}{tr("”.")}
        {copy.sharedConflictOf && <> {tr("This copy stays on this device until sharing ends.")}</>}
      </p>
      <button
        type="button"
        onClick={dismiss}
        aria-label={tr("Dismiss")} data-ui-label={"Dismiss"}
        className="shrink-0 rounded p-0.5 text-amber-200 hover:bg-amber-900/60"
      >
        <X aria-hidden className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
