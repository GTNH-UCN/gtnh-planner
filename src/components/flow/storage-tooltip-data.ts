import { tr, trf, displayResourceLabel as resourceLabel } from "@/lib/i18n";
import { effectiveBufferMode } from "@/lib/model/storage-role";
import { isInputRate, storageTargetMode, targetModeHelp, TARGET_MODE_LABELS, type TargetMode } from "@/lib/model/storage-target";
import type {
  FactoryProject,
  FactoryStorage,
  StorageBufferMode,
  StorageThroughputResult,
  ThroughputResult,
} from "@/lib/model/types";
import type { StorageRole } from "@/lib/model/storage-role";
import { getCategoryPresentation } from "@/lib/model/category-presentation";

import { deriveNodeVerdict } from "./node-verdict";
import { formatSlotRate } from "./flow-explainers";
import { tooltipMode, type RecipeTooltipView, type TooltipAction } from "./recipe-tooltip-data";

/**
 * The drawer's hover, in the same panel and vocabulary as the cards: the
 * resource, the role word, and rows of figures. No sentence explains what a
 * role does - the word and the numbers are the explanation. A sentence only
 * appears for a requirement (an unwired drawer) or a named cause (what
 * limits a product that misses its amount).
 */

const ROLE_WORD: Record<StorageRole, string> = {
  source: "Source",
  product: "Product",
  byproduct: "Byproduct",
  trash: "Trash",
  buffer: "Buffer",
  idle: "Drawer",
};

const EPS = 1e-6;
const differs = (a: number, b: number) => Math.abs(a - b) > Math.max(EPS, 0.005 * Math.max(Math.abs(a), Math.abs(b)));

/** What limits the machines feeding this drawer, when one of them says so. */
function feederCause(project: FactoryProject, result: ThroughputResult | undefined, storageId: string): string | undefined {
  if (!result) return undefined;
  const feeders = new Set<string>();
  for (const edge of project.edges) {
    if (edge.target === storageId) feeders.add(edge.source);
  }
  for (const nodeId of feeders) {
    if (!project.nodes.some((node) => node.id === nodeId)) continue;
    const verdict = deriveNodeVerdict(project, result, nodeId);
    if ((verdict.kind === "starved" || verdict.kind === "blocked") && verdict.binding) {
      return trf`${verdict.binding.displayName} supply limits production.`;
    }
  }
  return undefined;
}

export function buildStorageTooltip(
  project: FactoryProject,
  result: ThroughputResult | undefined,
  storage: FactoryStorage,
  role: StorageRole,
): RecipeTooltipView {
  const mode = tooltipMode(project);
  const strict = role === "buffer" && effectiveBufferMode(storage, project.solveMode === true) === "strict";
  const figures: StorageThroughputResult | undefined = result?.storages[storage.id];
  const rate = (value: number) => formatSlotRate(value, storage.kind);
  const view: RecipeTooltipView = {
    title: resourceLabel(getCategoryPresentation(project.recipes, storage.kind, storage.resourceId)
      ?? { id: storage.resourceId, displayName: storage.displayName }),
    subtitle: tr(role === "buffer" && storage.bufferMode === "ratio" ? "Buffer · Ratio" : strict ? "Buffer · Strict" : ROLE_WORD[role]),
    rows: [],
    // A drawer is a port with no rows to browse: dragging is its one gesture,
    // and in pool mode a drag lands nothing.
    // Its port chip answers like a machine's port row (power has no book).
    actions: mode === "pool"
      ? []
      : [
          ...(storage.kind === "power" ? [] : ([{ gesture: "left", label: tr("Recipes") }, { gesture: "right", label: tr("Uses") }] as const)),
          { gesture: "drag", label: tr("Drag to connect") },
        ],
  };

  if (role === "idle") {
    return mode === "pool"
      ? { ...view, subtitle: tr("Drawer · Not pooled") }
      : { ...view, requirement: tr("You must connect it.") };
  }
  if (mode === "pool" && role !== "product" && role !== "source") {
    // Only source/product drawers are live in Pool; other drawers stand inert.
    return { ...view, subtitle: trf`${view.subtitle} · Not pooled` };
  }
  if (!figures) {
    return { ...view, reason: tr("Calculation unavailable.") };
  }

  const inRate = figures.producedPerSecond;
  const outRate = figures.consumedPerSecond;
  switch (role) {
    case "source": {
      const target = storage.targetPerSecond;
      const rule = storageTargetMode(storage, "source");
      if (mode !== "build" && target !== undefined) {
        view.rows.push({ label: rule === "ignore" ? tr("Saved target") : tr(TARGET_MODE_LABELS[rule]), value: rate(Math.abs(target)) });
        if (figures.targetUnreachable) view.reason = tr("No machine count meets this input rate with the current wires and targets.");
      }
      view.rows.push({ label: tr("Supplied"), value: rate(outRate) });
      break;
    }
    case "product": {
      const target = storage.targetPerSecond;
      if (mode !== "build" && storageTargetMode(storage, role) === "ignore") {
        view.subtitle = tr("Ignored target");
        view.reason = tr("The saved amount does not drive production.");
        view.rows = target !== undefined ? [{ label: tr("Saved target"), value: rate(target) }] : [];
        if ((target ?? 0) >= 0) view.rows.push({ label: tr("Produced"), value: rate(inRate) });
        break;
      }
      if (mode !== "build" && target !== undefined && target < 0) {
        view.subtitle = tr("Input goal");
        view.rows = [{ label: tr("Consume"), value: rate(-target) }, { label: tr("Consumed"), value: rate(outRate) }];
        if (figures.targetUnreachable) view.reason = tr("No machine count consumes the requested input amount.");
        break;
      }
      const hasTarget = mode !== "build" && target !== undefined && (target > 0 || storageTargetMode(storage, role) === "exact");
      if (hasTarget) view.rows.push({ label: storageTargetMode(storage, role) === "exact" ? tr("Exactly") : tr("Required"), value: rate(target) });
      view.rows.push({ label: tr("Produced"), value: rate(inRate) });
      if (hasTarget && target > inRate + EPS && differs(target, inRate)) {
        view.rows.push({ label: tr("Shortfall"), value: rate(target - inRate) });
        view.reason = figures.targetUnreachable
          ? tr("No machine count reaches the required amount.")
          : feederCause(project, result, storage.id);
      }
      break;
    }
    case "byproduct":
      view.rows = [{ label: tr("Produced"), value: rate(inRate) }];
      break;
    case "trash":
      view.rows = [{ label: tr("Discarded"), value: rate(inRate) }];
      break;
    case "buffer": {
      view.rows = [
        { label: tr("In"), value: rate(inRate) },
        { label: tr("Out"), value: rate(outRate) },
      ];
      const net = inRate - outRate;
      if (differs(inRate, outRate)) {
        view.rows.push(net > 0 ? { label: tr("Stored"), value: `+${rate(net)}` } : { label: tr("Drawn"), value: `-${rate(-net)}` });
      }
      break;
    }
  }
  return view;
}

/** The required-amount field: the number, and what is reachable when it is not. */
export function buildTargetTooltip(storage: FactoryStorage, figures: StorageThroughputResult | undefined, poolMode = false, input = isInputRate(storage)): RecipeTooltipView {
  const target = storage.targetPerSecond;
  const rate = (value: number) => formatSlotRate(value, storage.kind);
  const rule = storageTargetMode(storage, input ? "source" : "product");
  const ignored = rule === "ignore";
  const exact = rule === "exact";
  const rows = target !== undefined ? [{ label: ignored ? tr("Saved target") : input ? (rule === "exact" ? tr("Consume") : tr(TARGET_MODE_LABELS[rule])) : exact ? tr("Exactly") : tr("Required"), value: rate(ignored ? target : Math.abs(target)) }] : [];
  if (figures?.targetUnreachable && figures.producedPerSecond >= 0) {
    rows.push({ label: tr("Reachable"), value: rate(input ? figures.consumedPerSecond : figures.producedPerSecond) });
  }
  return { title: ignored ? tr("Ignored target") : input ? tr("Input goal") : exact ? tr("Exact output goal") : tr("Required amount"), reason: tr(targetModeHelp(rule, input)), rows, bullets: [tr("Middle-click to clear the rate.")], actions: [{ gesture: "left", label: tr("Edit amount") }] };
}

const ANY_HELP_INPUT = "Supplies whatever the chain needs.";
const ANY_HELP_OUTPUT = "Takes whatever the chain makes.";

/**
 * A drawer's rule row in Solve: your rule (or Any), your rate, the real
 * rate, and how far the real rate has got toward yours. `rule` is undefined
 * on Any, including an Any that keeps a number waiting.
 */
export function buildRatePlateTooltip(
  storage: FactoryStorage,
  figures: StorageThroughputResult | undefined,
  input: boolean,
  net: number,
  rule: TargetMode | undefined,
): RecipeTooltipView {
  const rate = (value: number) => formatSlotRate(Math.abs(value), storage.kind);
  const target = storage.targetPerSecond;
  const rows: Array<{ label: string; value: string }> = [
    { label: tr("Your rule"), value: rule && target !== undefined ? `${tr(TARGET_MODE_LABELS[rule])} ${rate(target)}` : tr("Any amount") },
    { label: tr("Real rate"), value: rate(net) },
  ];
  if (rule && target !== undefined && Math.abs(target) > 0) {
    rows.push({ label: tr("Reached"), value: `${Math.round(Math.min(1, Math.abs(net) / Math.abs(target)) * 100)}%` });
  } else if (!rule && target !== undefined) {
    rows.push({ label: tr("Kept"), value: trf`${rate(target)}, not applied` });
  }
  return {
    title: rule ? (input ? tr("Input rule") : tr("Output rule")) : tr("Any amount"),
    status: figures?.targetUnreachable ? { label: tr("Can't be met"), tone: "warning" } : undefined,
    reason: rule ? tr(targetModeHelp(rule, input)) : tr(input ? ANY_HELP_INPUT : ANY_HELP_OUTPUT),
    rows,
    bullets: [tr("The ▾ button beside it picks Any, At least, Exactly or At most.")],
    actions: [
      { gesture: "left", label: tr("Type a rate") },
      { gesture: "wheel", label: tr("Step by 1 (Ctrl 10, Shift 100)") },
      { gesture: "middle", label: tr("Clear the rate") },
    ],
  };
}

const NEXT_ACTION = (next: string): TooltipAction[] => [{ gesture: "left", label: trf`Switch to ${tr(next)}` }];

export function buildDrainKeyTooltip(role: StorageRole, next: string): RecipeTooltipView {
  return { title: tr(ROLE_WORD[role]), rows: [], actions: NEXT_ACTION(next) };
}

export function buildBufferKeyTooltip(mode: StorageBufferMode): RecipeTooltipView {
  if (mode === "ratio") return { title: tr("Ratio"), subtitle: tr("Incoming, outgoing and setup output"), rows: [], actions: NEXT_ACTION("overflow") };
  return mode === "strict"
    ? { title: tr("Strict"), subtitle: tr("Surplus clogs the feeder"), rows: [], actions: NEXT_ACTION("ratio") }
    : { title: tr("Non-strict"), subtitle: tr("Surplus stored"), rows: [], actions: NEXT_ACTION("strict") };
}
