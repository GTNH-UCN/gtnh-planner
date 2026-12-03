import { tr, trf } from "@/lib/i18n";
import type { CleanCardView, CleanChipView, CleanPortView } from "../clean-model";
import type { TipSpec } from "./tip-spec";

/**
 * The wording of the card's tips (spec 10.3, the mod's `BoardScreen` tips), from
 * what the card already knows. A card puts `tipAttrs(...)` on each control; the
 * host draws whichever the pointer rests on for 0.8 s.
 */

const BROWSE = [
  { input: "left", get label() { return tr("Recipes: what makes it"); } },
  { input: "right", get label() { return tr("Uses: what uses it"); } },
] as const;

function rate(number: string, unit: string): string {
  return unit ? `${number} ${unit}` : number;
}

export function portTip(p: CleanPortView): TipSpec {
  const input = p.side === "input";
  const chance = (p.port.resource as { chance?: number } | undefined)?.chance;
  const rows: NonNullable<TipSpec["rows"]> = [{ label: input ? tr("Consumed") : tr("Produced"), value: rate(p.number, p.unit) }];
  if (chance !== undefined && chance < 1) {
    rows.push({ label: tr("Chance"), value: `${Math.round(chance * 10000) / 100}%` });
  }
  const consumeChance = (p.port.resource as { consumeChance?: number } | undefined)?.consumeChance;
  if (input && consumeChance !== undefined && consumeChance < 1) {
    rows.push({ label: tr("Used up"), value: trf`${Math.round(consumeChance * 10000) / 100}% of runs` });
  }
  const notes: NonNullable<TipSpec["notes"]> = [];
  const choices = p.port.resource?.alternatives?.length ?? 0;
  if (p.choice) notes.push({ text: trf`Takes any of ${choices} items.`, tone: "muted" });
  return {
    id: `${p.nodeId}|port|${p.handleId}`,
    title: p.name,
    sub: input ? tr("Input") : tr("Output"),
    rows,
    notes,
    actions: [
      ...BROWSE,
      ...(p.choice ? [{ input: "wheel" as const, label: tr("Change item") }] : []),
      { input: "drag", label: tr("Connect") },
      { input: "key", label: tr("R, U") },
    ],
  };
}

/** The rule key on an open port: Any or Exactly. */
export function openKeyTip(p: CleanPortView, pinned: boolean): TipSpec {
  const input = p.side === "input";
  return {
    id: `${p.nodeId}|key|${p.handleId}`,
    title: pinned ? tr("Exactly") : tr("Any"),
    notes: [
      {
        text: pinned
          ? input
            ? tr("Set: the machine runs so this input takes exactly its rate.")
            : tr("Set: the machine runs so this output gives exactly its rate.")
          : trf`The plan decides this ${tr(input ? "input" : "output")}'s rate.`,
        tone: "muted",
      },
    ],
    actions: [{ input: "left", label: pinned ? tr("Let the plan decide") : tr("Set it to what it is now") }],
  };
}

export function openBoxTip(p: CleanPortView, pinned: boolean): TipSpec {
  const input = p.side === "input";
  return {
    id: `${p.nodeId}|box|${p.handleId}`,
    title: p.name,
    sub: pinned ? tr("Rate set") : tr("Rate: the plan decides"),
    rows: [{ label: input ? tr("Takes") : tr("Gives"), value: rate(p.number, p.unit) }],
    notes: [{
      text: input
        ? tr("Set it and the machine runs so this input takes exactly that.")
        : tr("Set it and the machine runs so this output gives exactly that."),
      tone: "muted",
    }],
    actions: [
      { input: "left", label: pinned ? tr("Change its rate") : tr("Set its rate") },
      { input: "wheel", label: tr("+1, Ctrl 10, Shift 100") },
      { input: "middle", label: tr("Clear") },
      { input: "drag", label: tr("Connect") },
    ],
  };
}

export function forcedTip(p: CleanPortView): TipSpec {
  const input = p.side === "input";
  // A spill into a buffer: more than the buffer's users take. Nothing else can take it, so no choice to offer.
  if (p.spillTo !== undefined) {
    return {
      id: `${p.nodeId}|forced|${p.handleId}`,
      title: trf`Forced output: ${p.name}`,
      rows: [{ label: tr("Ships out here"), value: p.forced ? rate(p.forced.number, p.forced.unit) : "" }],
      notes: [{ text: tr("The buffer's users take less than this makes. The extra is forced out here."), tone: "muted" }],
    };
  }
  return {
    id: `${p.nodeId}|forced|${p.handleId}`,
    title: trf`Forced ${tr(input ? "input" : "output")}: ${p.name}`,
    rows: [{ label: input ? tr("Comes in here") : tr("Ships out here"), value: p.forced ? rate(p.forced.number, p.forced.unit) : "" }],
    notes: [
      {
        text: input
          ? tr("The plan brings this in here with nothing to supply it.")
          : tr("Only this machine can ship it out."),
        tone: "muted",
      },
    ],
    actions: [
      { input: "left", label: tr("Choose who takes it") },
      { input: "drag", label: tr("Hand it to another card") },
    ],
  };
}

export function nameTip(view: CleanCardView): TipSpec {
  return {
    id: `${view.nodeId}|name`,
    title: view.name,
    sub: view.amps ? tr("Multiblock") : tr("Machine"),
    rows: [
      { label: view.count.pinned ? tr("Pinned machines") : tr("Required machines"), value: view.count.text.replace(/^×/, "x") },
      ...(view.tier ? [{ label: tr("Configured tier"), value: view.tier.label }] : []),
    ],
    actions: view.hasPicker
      ? [
          { input: "left", label: tr("Machines that run it") },
          { input: "wheel", label: tr("Next machine") },
        ]
      : [],
  };
}

export function tierTip(view: CleanCardView): TipSpec {
  const tier = view.tier!;
  return {
    id: `${view.nodeId}|tier`,
    title: tr("Voltage tier"),
    rows: [{ label: tr("Configured tier"), value: tier.label }],
    notes: view.power?.stalled ? [{ text: tr("Below the recipe's tier: it cannot run."), tone: "red" }] : [],
    actions: tier.fixed
      ? []
      : [
          { input: "left", label: tr("Up") },
          { input: "right", label: tr("Down") },
          { input: "wheel", label: tr("Step") },
        ],
  };
}

/** The power input panel of the classic card, on the chips and the power row of a machine with a hatch. */
export function powerPanelTip(view: CleanCardView, part: "tier" | "amps" | "power"): TipSpec {
  return { id: `${view.nodeId}|${part}`, title: tr("Power input"), panel: { kind: "power", nodeId: view.nodeId, part } };
}

export function powerTip(view: CleanCardView): TipSpec {
  const power = view.power!;
  const steam = power.unit === "L/s";
  return {
    id: `${view.nodeId}|power`,
    title: steam ? tr("Steam") : tr("Power"),
    rows: [{ label: steam ? tr("Steam for this card") : tr("Demand for this card"), value: power.stalled ? power.number : rate(power.number, power.unit) }],
    notes: [
      ...(power.stalled ? [{ text: power.title, tone: "red" as const }] : []),
      { text: tr("Not wired in plans."), tone: "muted" as const },
    ],
  };
}

export function countTip(view: CleanCardView): TipSpec {
  const { count } = view;
  return {
    id: `${view.nodeId}|count`,
    title: count.pinned ? tr("Pinned machines") : tr("Required machines"),
    rows: [
      { label: count.pinned ? tr("Pinned") : tr("Calculated"), value: count.text.replace(/^×/, "x") },
      ...(!count.pinned && count.value > 0 ? [{ label: tr("Whole machines"), value: String(Math.ceil(count.value - 0.000001)) }] : []),
    ],
    notes: count.prompt ? [{ text: tr("No rate or pinned count in the plan needs this machine yet."), tone: "muted" }] : [],
    actions: [
      { input: "left", label: count.pinned ? tr("Change or unpin") : tr("Pin count") },
      { input: "wheel", label: "+1 / -1" },
    ],
  };
}

export function circuitTip(view: CleanCardView): TipSpec {
  return {
    id: `${view.nodeId}|circuit`,
    title: tr("Programmed circuit"),
    notes: [{ text: tr("Not consumed."), tone: "muted" }],
  };
}

export function menuTip(nodeId: string): TipSpec {
  return {
    id: `${nodeId}|menu`,
    title: tr("Card actions"),
    actions: [{ input: "left", label: tr("Clone, add a recipe, settings, delete") }],
  };
}

export function gearTip(nodeId: string): TipSpec {
  return {
    id: `${nodeId}|gear`,
    title: tr("Machine settings"),
    notes: [{ text: tr("Pin a setting there to show it on the card."), tone: "muted" }],
    actions: [{ input: "left", label: tr("Open") }],
  };
}

export function stripChipTip(nodeId: string, chip: CleanChipView): TipSpec {
  return {
    id: `${nodeId}|setting|${chip.id}`,
    title: chip.label,
    rows: chip.value ? [{ label: tr("Set to"), value: chip.value }] : [],
    notes: chip.warn ? [{ text: chip.title, tone: "warn" }] : [],
    actions: chip.reading
      ? []
      : [
          { input: "left", label: tr("Switch") },
          { input: "right", label: tr("Step back") },
          { input: "wheel", label: tr("Step") },
        ],
  };
}
