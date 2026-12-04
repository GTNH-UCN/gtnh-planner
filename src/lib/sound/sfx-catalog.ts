export const SFX_NAMES = [
  "ui.click",
  "ui.toggle_on",
  "ui.toggle_off",
  "ui.open",
  "ui.close",
  "ui.deny",
  "ui.tick",
  "ui.page",
  "board.place",
  "board.remove",
  "board.lift",
  "board.drop",
  "board.clone",
  "board.merge",
  "board.sweep",
  "board.undo",
  "board.redo",
  "board.pin",
  "board.unpin",
  "board.adjust",
  "board.running",
  "wire.grab",
  "wire.snap",
  "wire.item",
  "wire.fluid",
  "wire.power",
  "wire.cut",
  "wire.fluid_cut",
  "wire.power_cut",
  "dial.tier",
  "note.stick",
  "note.crumple",
] as const;

export type SfxName = (typeof SFX_NAMES)[number];

/** Takes per sound, as the mod's synth renders them. */
export const SFX_TAKES = 5;

/** The file one take lives in: `ui.toggle_on` take 3 is `/sounds/ui/toggle_on3.ogg`. */
export function sfxUrl(name: SfxName, take: number): string {
  const dot = name.indexOf(".");
  return `/sounds/${name.slice(0, dot)}/${name.slice(dot + 1)}${take}.ogg`;
}

