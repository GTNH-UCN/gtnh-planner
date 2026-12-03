import { tr, trf } from "@/lib/i18n";
import type { FactoryProject, ThroughputResult } from "@/lib/model/types";
import { getStorageRoles } from "@/lib/model/storage-role";
import { isRecipeInputConsumed } from "@/lib/model/resources";
import { getPoolProject } from "@/lib/solver/pool-mode";
import { hasAnySolveNumbers } from "@/lib/solver/throughput";
import type { NodeVerdict, RailPort } from "./node-verdict";
import { formatPct, formatSlotRate } from "./flow-explainers";

export type TooltipMode = "build" | "solve" | "pool";
export type TooltipTone = "neutral" | "good" | "warning";
export interface TooltipAction {
  gesture: "left" | "right" | "drag" | "wheel" | "middle";
  label: string;
}
export interface RecipeTooltipView {
  title: string;
  subtitle?: string;
  mode?: TooltipMode;
  status?: { label: string; tone: TooltipTone };
  rows: Array<{ label: string; value: string }>;
  /**
   * A before/after ladder, three aligned columns, drawn before the rows: the
   * calculator's own table so a hover and the panel read the same way.
   */
  table?: {
    head: readonly [string, string, string];
    rows: Array<{ label: string; before: string; after: string; emphasis?: boolean }>;
  };
  reason?: string;
  /** Short lines in order, cause before consequence before what to do. */
  bullets?: readonly string[];
  requirement?: string;
  actions?: readonly TooltipAction[];
}

export function tooltipMode(project: Pick<FactoryProject, "poolMode" | "solveMode">): TooltipMode {
  return project.poolMode ? "pool" : project.solveMode ? "solve" : "build";
}

const BROWSE_ACTIONS: readonly TooltipAction[] = [
  { gesture: "left", get label() { return tr("Recipes"); } },
  { gesture: "right", get label() { return tr("Uses"); } },
];
const contextCache = new WeakMap<FactoryProject, {
  products: Set<string>;
  imports: Set<string>;
  hasTargets: boolean;
}>();

// Computed once per immutable project, not once per pointer movement or card.
function context(project: FactoryProject) {
  const cached = contextCache.get(project);
  if (cached) return cached;
  const products = new Set<string>();
  const imports = new Set<string>();
  if (project.poolMode) {
    const roles = getStorageRoles(project);
    for (const storage of project.storages ?? []) {
      if (roles.get(storage.id) === "product") products.add(`${storage.kind}:${storage.resourceId}`);
    }
    const expanded = getPoolProject(project);
    const expandedRoles = getStorageRoles(expanded);
    const originalIds = new Set((project.storages ?? []).map((s) => s.id));
    for (const storage of expanded.storages ?? []) {
      if (!originalIds.has(storage.id) && expandedRoles.get(storage.id) === "source") {
        imports.add(`${storage.kind}:${storage.resourceId}`);
      }
    }
  }
  const value = { products, imports, hasTargets: hasAnySolveNumbers(project) };
  contextCache.set(project, value);
  return value;
}

export function resourceTooltipActions(project: FactoryProject, port: RailPort): readonly TooltipAction[] {
  if (port.free || (port.resource && !isRecipeInputConsumed(port.resource) && port.side === "input")) {
    return [];
  }
  if (project.poolMode) {
    return port.side === "output" && !context(project).products.has(`${port.kind}:${port.resourceId}`)
      ? [...BROWSE_ACTIONS, { gesture: "drag", label: tr("Drag out for a product drawer") }]
      : BROWSE_ACTIONS;
  }
  return [...BROWSE_ACTIONS, { gesture: "drag", label: tr("Drag to connect") }];
}

export function buildStatusTooltip(verdict: NodeVerdict, mode: TooltipMode): RecipeTooltipView {
  const view: RecipeTooltipView = { title: tr("Machine status"), mode, rows: [] };
  const binding = verdict.binding;
  switch (verdict.kind) {
    case "off": return { ...view, title: tr("Disabled") };
    case "no-recipe": return { ...view, title: tr("No recipe"), requirement: tr("You must select a recipe.") };
    case "unwired": {
      if (mode === "pool") return { ...view, title: tr("Supply unavailable"), reason: tr("Shared resource supply is unavailable.") };
      const slots = [...(verdict.bare?.inputs ?? []), ...(verdict.bare?.outputs ?? [])];
      return { ...view, title: tr("Unconnected slots"),
        reason: slots.length <= 2 ? slots.map(s => s.displayName).join(", ") || undefined : trf`${slots.length} slots are unconnected.`,
        requirement: tr("You must connect the required inputs and outputs.") };
    }
    case "blocked":
    case "starved":
      return { ...view, title: tr("Input shortage"), reason: binding ? trf`${binding.displayName} limits production.${binding.tiedWithNames?.length ? trf` Also limited by ${binding.tiedWithNames.join(", ")}.` : ""}` : tr("Input supply limits production."),
        rows: binding ? [
          { label: tr("Required"), value: formatSlotRate(binding.neededPerSecond, binding.kind) },
          { label: tr("Available supply"), value: formatSlotRate(binding.suppliedPerSecond, binding.kind) },
        ] : [] };
    case "bottleneck": return { ...view, title: tr("Capacity exceeded"), reason: verdict.deficit ? trf`${verdict.deficit.displayName} demand exceeds capacity.` : tr("Demand exceeds machine capacity."),
      rows: verdict.deficit ? [{ label: tr("Shortfall"), value: formatSlotRate(verdict.deficit.missingPerSecond, verdict.deficit.kind) }] : [] };
    case "clogged": return { ...view, title: tr("Output limited"), reason: verdict.clog?.stoppedTakerName
      ? trf`${verdict.clog.stoppedTakerName} has stopped.`
      : verdict.clog?.heldTakerName ? trf`${verdict.clog.heldTakerName} limits ${verdict.clog.displayName} output.`
      : trf`${verdict.clog?.displayName ?? tr("Output")} cannot be removed at full rate.` };
    case "dead-loop": return { ...view, title: tr("Recycling deficit"), reason: tr("The recycling loop cannot sustain its required inputs.") };
    case "clog-lock": return { ...view, title: tr("Recycling output blocked"), reason: tr("Surplus output prevents the recycling loop from running.") };
    case "demand-set": return { ...view, title: verdict.pct <= 0.05 ? tr("No demand") : tr("Demand met"), reason: tr("Production matches current demand.") };
    case "paced": return { ...view, title: tr("Production balanced"), reason: tr("Supply and demand determine the operating rate.") };
    case "busy": return { ...view, title: tr("Machine time shared"), reason: verdict.busy
      ? trf`${verdict.busy.sharerName} takes ${verdict.busy.sharerPct}% of this machine's time.`
      : tr("Other recipes on this machine take its time."),
      requirement: tr("Add machines to run every recipe at full rate.") };
    case "balanced": return { ...view, title: tr("Full capacity"), reason: tr("Current demand is met.") };
  }
}

export function buildPortTooltip(
  project: FactoryProject, result: ThroughputResult | undefined,
  nodeId: string, port: RailPort, verdict: NodeVerdict,
): RecipeTooltipView {
  const mode = tooltipMode(project);
  const isInput = port.side === "input";
  const view: RecipeTooltipView = {
    title: port.displayName, subtitle: isInput ? tr("Input") : tr("Output"), rows: [],
    actions: resourceTooltipActions(project, port),
  };
  if (port.free || (isInput && port.resource && !isRecipeInputConsumed(port.resource))) {
    return { ...view, subtitle: tr("Required resource"), reason: tr("Not consumed.") };
  }
  const ctx = context(project);
  if (mode !== "build" && !ctx.hasTargets) {
    return { ...view, status: { label: tr("No target"), tone: "neutral" }, requirement: tr("Set an input/output rate or pin a machine count.") };
  }
  const nodeResult = result?.nodes[nodeId];
  if (!nodeResult) return { ...view, reason: tr("Calculation unavailable.") };
  if (!nodeResult.enabled) return { ...view, status: { label: tr("Disabled"), tone: "neutral" } };
  if (mode !== "pool" && !port.connected && !port.boundaryFree) {
    return { ...view, status: { label: tr("Unconnected"), tone: "warning" }, requirement: trf`You must connect this ${tr(port.side)}.` };
  }
  const rate = (value: number) => formatSlotRate(value, port.kind);
  const binding = verdict.binding?.resourceKey === port.key;
  const imported = mode === "pool" && isInput && ctx.imports.has(`${port.kind}:${port.resourceId}`);
  if (isInput) {
    view.subtitle = tr(imported ? "Imported input" : "Input");
    if (binding && (verdict.kind === "starved" || verdict.kind === "blocked") && verdict.binding) {
      view.status = { label: tr("Supply limited"), tone: "warning" };
      view.rows = [
        { label: tr("Required"), value: rate(verdict.binding.neededPerSecond) },
        { label: tr("Available supply"), value: rate(verdict.binding.suppliedPerSecond) },
      ];
      view.reason = tr("Input supply limits production.");
    } else {
      view.rows = [{ label: imported ? tr("Imported") : tr("Consumed"), value: rate(port.currentPerSecond) }];
      if (mode === "build" && port.currentPerSecond < port.nameplatePerSecond * 0.995) {
        view.rows.push({ label: tr("At full capacity"), value: rate(port.nameplatePerSecond) });
      }
      if (imported) view.reason = tr("No producer is present in this plan.");
      else if (mode === "pool") view.reason = tr("Supplied by the shared resource pool.");
    }
  } else {
    const chance = port.resource && "chance" in port.resource ? port.resource.chance : undefined;
    view.rows = [{ label: typeof chance === "number" && chance < 1 ? tr("Average output") : tr("Produced"), value: rate(port.currentPerSecond) }];
    // The pool's aggregate demand belongs to the whole pool, not this producer.
    if (mode === "pool") view.reason = tr("Output enters the shared resource pool.");
    else if (port.wantedPerSecond > port.currentPerSecond * 1.005) {
      view.rows.push({ label: tr("Required downstream"), value: rate(port.wantedPerSecond) });
    }
  }
  if (nodeResult.powerStalled) view.reason = tr("Power configuration prevents operation.");
  else if (verdict.kind === "clogged") view.reason = buildStatusTooltip(verdict, mode).reason;
  else if (!binding && (verdict.kind === "starved" || verdict.kind === "blocked")) {
    view.reason = trf`${verdict.binding?.displayName ?? tr("Another input")} limits production.`;
  }
  return view;
}

export function buildDemandTooltip(port: RailPort): RecipeTooltipView {
  const plug = port.plug;
  const rate = (value: number) => formatSlotRate(value, port.kind);
  if (!plug) return { title: port.displayName, subtitle: tr("Demand"), rows: [] };
  const dumping = plug.state === "dump";
  return {
    title: port.displayName, subtitle: dumping ? tr("Destination") : tr("Downstream demand"),
    rows: dumping ? [{ label: plug.dumpKind === "trash" ? tr("Discarded") : tr("Transferred"), value: rate(plug.getPerSecond) }]
      : [{ label: tr("Required"), value: rate(plug.askPerSecond) }, { label: tr("Delivered"), value: rate(plug.getPerSecond) }],
    reason: plug.state === "blocked" ? tr("Upstream supply limits delivery.")
      : plug.state === "clogged" ? tr("Another output limits production.")
      : plug.state === "hungry" ? tr("Demand exceeds available capacity.")
      : plug.askerName ? trf`Consumer: ${plug.askerName}` : undefined,
  };
}

export function buildCountTooltip(needed: number | undefined, pinned?: number): RecipeTooltipView {
  const isPinned = pinned !== undefined && pinned > 0;
  const value = isPinned ? pinned : needed;
  const count = (n: number) => n > 0 && n < 0.001 ? "<0.001" : n.toLocaleString(undefined, { maximumFractionDigits: 3 });
  const whole = value === undefined ? 0 : value > 0 ? Math.max(1, Math.ceil(value - 0.000001)) : 0;
  return {
    title: isPinned ? tr("Pinned machines") : tr("Required machines"),
    rows: value === undefined ? [] : [
      { label: isPinned ? tr("Fixed count") : tr("Calculated count"), value: count(value) },
      ...(value > 0 && Math.abs(whole - value) > 0.000001 ? [
        { label: tr("Whole machines"), value: String(whole) },
        { label: tr("Average utilization"), value: `${formatPct(value / whole * 100)}%` },
      ] : []),
    ],
    reason: value === undefined ? tr("Calculation unavailable.") : value <= 0 ? tr("No production target requires this machine.") : undefined,
    actions: [{ gesture: "left", label: isPinned ? tr("Edit pin") : tr("Pin count") }],
  };
}
