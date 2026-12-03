import { tr } from "@/lib/i18n";
import type { FactoryStorage, StorageThroughputResult } from "@/lib/model/types";
import type { StorageRole } from "@/lib/model/storage-role";
import { hasStorageTarget, isInputRate, storageTargetMode } from "@/lib/model/storage-target";

type RateStatus = { label: string; compact?: string; tone: "muted" | "met" | "failed"; explain?: boolean };

/** Describe the solver's verdict; never guess which constraint caused a failure. */
export function targetStatus(storage: FactoryStorage, role: StorageRole | undefined,
  result: StorageThroughputResult | undefined, stale = false): RateStatus {
  const mode = storageTargetMode(storage, role);
  if (mode === "ignore") return { label: tr("Rate not enforced"), compact: tr("Not enforced"), tone: "muted" };
  if (!hasStorageTarget(storage, role)) return { label: tr("No rate set"), compact: tr("No rate set"), tone: "muted" };
  if (stale || !result) return { label: tr("Calculating…"), tone: "muted" };
  const target = Math.abs(storage.targetPerSecond!);
  const actual = isInputRate(storage, role) ? result.consumedPerSecond : result.producedPerSecond;
  // Treat rounding at the solver's relative precision as equality, including large EU targets.
  const tolerance = Math.max(1e-7, target * 1e-5);
  if (result.targetUnreachable) return {
    label: actual < target - tolerance ? tr("Below requested rate") : actual > target + tolerance ? tr("Rate limit exceeded") : tr("Target not met"),
    compact: actual < target - tolerance ? tr("Below target") : actual > target + tolerance ? tr("Over limit") : tr("Not met"),
    tone: "failed", explain: true,
  };
  if (mode === "at-most") return { label: tr("Within rate limit"), compact: tr("Within limit"), tone: "met" };
  if (mode === "at-least" && actual > target + tolerance) return { label: tr("Above requested rate"), compact: tr("Above target"), tone: "met" };
  return { label: tr("Requested rate met"), compact: tr("Rate met"), tone: "met" };
}
