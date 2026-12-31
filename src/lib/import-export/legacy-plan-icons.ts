import type {
  EntryIcon,
  FactoryNode,
  FactoryNodeRecipeSection,
  FactoryProject,
  FactoryStorage,
  MachineConfigControl,
  Recipe,
  ResourceAmount,
} from "../model/types";
import type { LegacyTexturePack } from "../textures/texture-index";

export const LEGACY_TEXTURE_DATASET_ID = "local-2.9.2-personal-v1";

type PlanArt = Pick<FactoryProject, "recipes" | "nodes" | "storages" | "icon">;
type ArtFields = Pick<ResourceAmount, "iconPath" | "iconAtlas" | "dominantColor">;
type ArtIdentity = Pick<ResourceAmount, "kind" | "id" | "tooltip">;
type ArtResource = ArtFields & ArtIdentity & Pick<ResourceAmount, "alternatives">;
type VisitArt = <T extends ArtFields>(art: T, ref?: ArtIdentity, slot?: ArtResource) => T;

/** 独立个人版只改写了这个目录；其他版本和外部图片不参与迁移。 */
export function legacyTextureBasename(path: string | undefined): string | undefined {
  const prefix = iconPrefix(LEGACY_TEXTURE_DATASET_ID);
  if (!path?.startsWith(prefix)) return undefined;
  const name = path.slice(prefix.length);
  return /^[\w.-]+\.png$/u.test(name) ? name : undefined;
}

function iconPrefix(datasetId: string): string {
  return `/datasets/gtnh/${datasetId}/textures/icons/`;
}

function nbtKey(tooltip: string[] | undefined): string {
  const nbt = tooltip?.filter((line) => /^\s*NBT:/i.test(line));
  return nbt?.length ? JSON.stringify(nbt) : "";
}

function mapChanges<T>(items: T[], update: (item: T) => T): T[] {
  const next = items.map(update);
  return next.some((item, index) => item !== items[index]) ? next : items;
}

// 只遍历已知展示字段。配方参数、NBT、连线和游戏自有数据保持原引用。
function visitPlanArt<T extends PlanArt>(plan: T, visit: VisitArt): T {
  const typed = <R extends ArtResource>(resource: R, slot?: ArtResource): R => {
    const art = visit(resource, resource, slot);
    const alternatives =
      resource.alternatives && mapChanges(resource.alternatives, (entry) => visit(entry, entry));
    return alternatives !== resource.alternatives ? { ...art, alternatives } : art;
  };
  const controls = (entries: MachineConfigControl[] | undefined) =>
    entries &&
    mapChanges(entries, (entry) => {
      const tiers = mapChanges(entry.tiers, (tier) => {
        const resource = typed(tier.resource);
        return resource === tier.resource ? tier : { ...tier, resource };
      });
      return tiers === entry.tiers ? entry : { ...entry, tiers };
    });
  const recipes = mapChanges(plan.recipes, (recipe) => {
    const inputs = mapChanges(recipe.inputs, (input) => typed(input));
    const outputs = mapChanges(recipe.outputs, (output) => typed(output));
    const machineConfigControls = controls(recipe.machineConfigControls);
    const machineHandlers =
      recipe.machineHandlers &&
      mapChanges(recipe.machineHandlers, (handler) => {
        const next = controls(handler.machineConfigControls);
        return next === handler.machineConfigControls
          ? handler
          : { ...handler, machineConfigControls: next };
      });
    const nei = recipe.nei && visit(recipe.nei);
    return inputs === recipe.inputs &&
      outputs === recipe.outputs &&
      nei === recipe.nei &&
      machineHandlers === recipe.machineHandlers &&
      machineConfigControls === recipe.machineConfigControls
      ? recipe
      : { ...recipe, inputs, outputs, nei, machineHandlers, machineConfigControls };
  });
  const recipesById = new Map<string, Recipe>(recipes.map((recipe) => [recipe.id, recipe]));
  const section = <R extends FactoryNodeRecipeSection>(value: R): R => {
    if (!value.recipeInputOverrides) return value;
    const slots = recipesById.get(value.recipeId)?.inputs;
    const originals = Object.entries(value.recipeInputOverrides);
    const entries = originals.map(
      ([key, resource]) => [key, typed(resource, slots?.[Number(key)])] as const,
    );
    return entries.some(([, resource], index) => resource !== originals[index][1])
      ? { ...value, recipeInputOverrides: Object.fromEntries(entries) }
      : value;
  };
  const nodes = mapChanges(plan.nodes, (node: FactoryNode) => {
    const next = section(node);
    const extraRecipes = node.extraRecipes && mapChanges(node.extraRecipes, section);
    return extraRecipes === node.extraRecipes ? next : { ...next, extraRecipes };
  });
  const entry = <R extends EntryIcon | FactoryStorage>(value: R): R =>
    visit(value, { kind: value.kind, id: value.resourceId });
  const storages = plan.storages && mapChanges(plan.storages, entry);
  const icon = plan.icon && entry(plan.icon);
  return recipes === plan.recipes &&
    nodes === plan.nodes &&
    storages === plan.storages &&
    icon === plan.icon
    ? plan
    : { ...plan, recipes, nodes, storages, icon };
}

/** 判断是否需要加载兼容索引，普通图纸无需下载。 */
export function hasLegacyPlanIcons(plan: PlanArt): boolean {
  let found = false;
  visitPlanArt(plan, (art) => {
    found ||= Boolean(
      legacyTextureBasename(art.iconPath) || legacyTextureBasename(art.iconAtlas?.imagePath),
    );
    return art;
  });
  return found;
}

/** 反查必须使用可核实的物品身份、NBT 或同一配方槽位。 */
export function resolveLegacyTextureIcon(
  path: string | undefined,
  pack: LegacyTexturePack,
  ref?: ArtIdentity,
  slot?: ArtResource,
): { path: string; color: string | null } | undefined {
  const basename = legacyTextureBasename(path);
  if (!basename || pack.legacyId !== LEGACY_TEXTURE_DATASET_ID) return undefined;
  const prefix = iconPrefix(pack.baselineId);
  const nbt = nbtKey(ref?.tooltip);
  // 抽屉和封面没有 NBT 字段。只有归并后原图唯一，或配方槽能证实其中一张图时才恢复。
  const candidates = !ref
    ? pack.lookup(basename, "", "", "")
    : nbt
      ? pack.lookup(basename, ref.kind, ref.id, nbt)
      : pack.lookupByIdentity(basename, ref.kind, ref.id);
  if (candidates.length === 1) {
    return { path: prefix + candidates[0].basename, color: candidates[0].color };
  }
  if (!slot || !ref || candidates.length === 0) return undefined;
  const confirmed = candidates.filter(({ basename }) =>
    [slot, ...(slot.alternatives ?? [])].some(
      (option) =>
        option.kind === ref.kind &&
        option.id === ref.id &&
        option.iconPath === prefix + basename &&
        (!nbt || nbtKey(option.tooltip) === nbt),
    ),
  );
  return confirmed.length === 1
    ? { path: prefix + confirmed[0].basename, color: confirmed[0].color }
    : undefined;
}

/** 保守地恢复旧个人版引用。未匹配的条目随结果返回，图纸原数据留存。 */
export function normalizeLegacyPlanIcons<T extends PlanArt>(
  plan: T,
  pack: LegacyTexturePack,
): { plan: T; unresolved: string[] } {
  const unresolved = new Set<string>();
  const migrated = visitPlanArt(plan, (art, ref, slot) => {
    const label = ref ? `${ref.kind}:${ref.id}` : "NEI";
    let next = art;
    if (legacyTextureBasename(art.iconPath)) {
      const original = resolveLegacyTextureIcon(art.iconPath, pack, ref, slot);
      if (original) {
        next = { ...art, iconPath: original.path, dominantColor: original.color ?? undefined };
      } else {
        unresolved.add(`${label} ${art.iconPath}`);
      }
    }
    // 只有经过校验的图集镜像才能复用已有坐标，不能把物品单图放进图集。
    if (art.iconAtlas && legacyTextureBasename(art.iconAtlas.imagePath)) {
      const original = resolveLegacyTextureIcon(art.iconAtlas.imagePath, pack);
      if (original) next = { ...next, iconAtlas: { ...art.iconAtlas, imagePath: original.path } };
      else unresolved.add(`${label} ${art.iconAtlas.imagePath}`);
    }
    return next;
  });
  return { plan: migrated, unresolved: [...unresolved] };
}
