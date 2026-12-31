"use client";

import { useEffect, useState } from "react";
import { tr } from "@/lib/i18n";
import { useLocaleRevision } from "@/lib/i18n/use-locale";
import { watchPortalAppearance } from "@/lib/textures/portal-appearance";
import { applyPortalTexture, useTexturePackStatus } from "@/lib/textures/texture-pack";

/** 加载异常只提示显示回退，不改变当前图纸和求解结果。 */
export function PortalTextures() {
  useLocaleRevision();
  const status = useTexturePackStatus();
  const [unsynced, setUnsynced] = useState(false);
  useEffect(
    () =>
      watchPortalAppearance((pack) => {
        applyPortalTexture(pack ?? "vanilla");
        setUnsynced(pack === undefined);
      }),
    [],
  );
  const notice = unsynced
    ? tr("Could not sync Portal textures. Showing original textures.")
    : status === "unavailable"
      ? tr("Modernity is unavailable for this dataset.")
      : status === "failed"
        ? tr("Could not load Modernity. Showing original textures.")
        : undefined;
  return notice ? (
    <p role="status" className="shrink-0 px-2 py-1 text-center text-xs text-amber-300">
      {notice}
    </p>
  ) : null;
}
