import { tr } from "@/lib/i18n";
import type { PoolResourceRule } from "@/lib/model/types";

/** State and effect of the compact Balance button, in the current material scope. */
export function materialRuleHelp(rule: PoolResourceRule | undefined, inGroup: boolean): string {
  if (!rule) return inGroup
    ? tr("Balance on. Turn off to share with the parent group.")
    : tr("Balance on. Turn off to allow outside supply and surplus.");
  return inGroup && rule === "share"
    ? tr("Balance off: the parent group handles supply and surplus.")
    : tr("Balance off: outside supply and surplus are allowed.");
}
