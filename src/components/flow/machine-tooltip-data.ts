import { tr, trf, machineName } from "@/lib/i18n";
import { powerText } from "@/lib/i18n/power-label";
import type { FactoryNode, MachineHandler, NodeThroughputResult, Recipe } from "@/lib/model/types";
import {
  applyMachineHandlerToRecipe,
  getRecipeMachineConfigTierControls,
  type MachineConfigTierControl,
} from "@/lib/model/recipe-rules";
import { formatCompact } from "@/lib/model";
import { getOverclockedRecipeStats } from "@/lib/solver/overclock";
import {
  getNodePowerReport,
  getNodeSteamReport,
  hasPowerReport,
  describePowerStall,
} from "@/lib/solver/power-report";
import { getMachineParallelMultiplier } from "@/lib/solver/machine-effects";
import { isMultiblockRecipe } from "@/lib/solver/power";
import { getMachineBehaviour, getMachineTableControls } from "@/lib/machines/machine-table";
import { pinRuleOf } from "@/lib/model/pin-rule";
import type { PlanUpTo } from "@/lib/solver/plan/types";
import type { RecipeTooltipView, TooltipMode } from "./recipe-tooltip-data";

const number = (value: number) =>
  value > 0 && value < 0.001
    ? "<0.001"
    : value.toLocaleString(undefined, { maximumFractionDigits: 3 });

export function buildMachineTooltip(
  recipe: Recipe,
  handler: MachineHandler,
  node: FactoryNode,
  mode: TooltipMode,
  result?: NodeThroughputResult,
  title?: string,
  upTo?: PlanUpTo,
): RecipeTooltipView {
  const selectedNode = { ...node, machineHandlerId: handler.id };
  const effective = applyMachineHandlerToRecipe(recipe, selectedNode);
  const stats = getOverclockedRecipeStats(recipe, selectedNode);
  const steam = getNodeSteamReport(recipe, selectedNode);
  const power =
    !steam && hasPowerReport(effective) ? getNodePowerReport(recipe, selectedNode) : undefined;
  const parallels = power?.parallels ?? getMachineParallelMultiplier(effective, selectedNode);
  const rule = pinRuleOf(node, recipe);
  const running =
    rule === "upTo" ? (upTo?.reached ?? result?.theoreticalMachinesRequired) : undefined;
  const count =
    mode === "build"
      ? node.machineCount
      : (running ?? node.solvePin ?? result?.theoreticalMachinesRequired);
  const countLabel =
    mode === "build"
      ? tr("Installed machines")
      : rule === "upTo"
        ? tr("Machines running")
        : rule === "exact"
          ? tr("Exact machines")
          : tr("Required machines");
  const rows = [
    { label: countLabel, value: count === undefined ? tr("Unavailable") : number(count) },
    ...(mode !== "build" && rule === "upTo" && node.solvePin
      ? [{ label: tr("Up to"), value: number(node.solvePin) }]
      : []),
    ...(power ? [{ label: tr("Configured tier"), value: stats.tier }] : []),
    {
      label: tr("Time per operation"),
      value: stats.durationTicks > 0 ? `${number(stats.durationTicks / 20)} s` : tr("Instant"),
    },
    ...(steam
      ? [{ label: tr("Steam per machine"), value: `${formatCompact(steam.drawSteamPerTick * 20)} L/s` }]
      : power
        ? [{ label: tr("Draw per machine"), value: `${formatCompact(power.drawEuT)} EU/t` }]
        : []),
    ...(parallels > 1 ? [{ label: tr("Parallel operations"), value: number(parallels) }] : []),
  ];
  return {
    title: title ?? machineName(handler),
    subtitle: tr(isMultiblockRecipe(effective) ? "Multiblock" : "Machine"),
    mode,
    rows,
    requirement: getMachineBehaviour(effective.machineType)?.note,
    reason: power && power.state !== "ok" ? powerText(describePowerStall(power) ?? "") : undefined,
  };
}

/** Show effective configuration values, never tooltip-scraped effect claims. */
export function buildConfigTooltip(
  recipe: Recipe,
  node: FactoryNode,
  control: MachineConfigTierControl,
): RecipeTooltipView {
  const effective = applyMachineHandlerToRecipe(recipe, node);
  const stats = getOverclockedRecipeStats(recipe, node);
  const steam = getNodeSteamReport(recipe, node);
  const power = !steam && hasPowerReport(effective) ? getNodePowerReport(recipe, node) : undefined;
  const selected =
    getRecipeMachineConfigTierControls(effective, node).find((c) => c.id === control.id) ?? control;
  // Only curated control notes: arbitrary scraped tooltips can claim effects
  // the machine never receives. These explain source/glass requirements too.
  const curatedControl = getMachineTableControls(effective.machineType).find(
    (c) => c.id === control.id,
  );
  // A typed number never matches a listed rung; its one rung carries the help.
  const curatedOption =
    curatedControl?.tiers.find((t) => t.key === selected.current.key) ??
    (control.numeric ? curatedControl?.tiers[0] : undefined);
  return {
    title: tr(control.label),
    subtitle: tr(selected.current.label),
    bullets: curatedOption?.resource.tooltip,
    rows: [
      ...(control.numeric
        ? [
            {
              label: tr("Range"),
              value:
                control.numeric.max === undefined
                  ? trf`${control.numeric.min} or more`
                  : trf`${control.numeric.min} to ${control.numeric.max}`,
            },
          ]
        : []),
      {
        label: tr("Time per operation"),
        value: stats.durationTicks > 0 ? `${number(stats.durationTicks / 20)} s` : tr("Instant"),
      },
      ...(steam
        ? [
            {
              label: tr("Steam per machine"),
              value: `${formatCompact(steam.drawSteamPerTick * 20)} L/s`,
            },
          ]
        : power
          ? [{ label: tr("Draw per machine"), value: `${formatCompact(power.drawEuT)} EU/t` }]
          : []),
      {
        label: tr("Parallel operations"),
        value: number(power?.parallels ?? getMachineParallelMultiplier(effective, node)),
      },
    ],
    reason: power && power.state !== "ok" ? powerText(describePowerStall(power) ?? "") : undefined,
    actions: control.numeric
      ? [
          { gesture: "left", label: tr("Type a value") },
          { gesture: "wheel", label: tr("Step") },
        ]
      : control.tiers.length > 1
        ? [{ gesture: "left", label: tr("Change setting") }]
        : [],
  };
}
