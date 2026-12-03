import { getRecipeMachineHandlers } from "./recipe-rules";
import type { Recipe } from "./types";

const GAME_ONLY_HANDLERS_KEY = "gtnhplanner:gameOnlyMachineHandlerIds";

function markedHandlerIds(recipe?: Recipe): Set<string> {
  const provenance = recipe?.metadata?.[GAME_ONLY_HANDLERS_KEY];
  return new Set(Array.isArray(provenance)
    ? provenance.filter((id): id is string => typeof id === "string")
    : []);
}

/**
 * 数据集正文为准，仅保留游戏导出独有的机器；来源标记随配方保存，供再次刷新及导入使用。
 * 数据集提供对应稳定标识或旧别名后即接管该机器，普通陈旧数据集候选不会被保留。
 */
export function mergeRefreshedRecipe(incoming: Recipe, stored?: Recipe): Recipe {
  const retainedIds = markedHandlerIds(stored);
  const incomingIds = markedHandlerIds(incoming);
  const isGameRecipe = stored?.id.startsWith("gtnhplanner:") ?? false;
  if (!isGameRecipe && retainedIds.size === 0 && incoming.metadata?.[GAME_ONLY_HANDLERS_KEY] === undefined) {
    return { ...incoming };
  }

  // 缓存或另一计划传入的已标记机器仍是游戏来源，不能反过来冒充数据集候选清掉自身标记。
  const canonical = incomingIds.size > 0
    ? { ...incoming, machineHandlers: incoming.machineHandlers?.filter((handler) => !incomingIds.has(handler.id)) }
    : incoming;
  // 有效候选含工作台等动态项，判断及合并必须使用同一份列表。
  const incomingHandlers = getRecipeMachineHandlers(canonical);
  const listed = new Set(incomingHandlers.flatMap(
    (handler) => [handler.id, ...(handler.legacyIds ?? [])],
  ));
  const storedExtras = (stored?.machineHandlers ?? []).filter((handler) => isGameRecipe || retainedIds.has(handler.id));
  const incomingExtras = (incoming.machineHandlers ?? []).filter((handler) => incomingIds.has(handler.id));
  const gameOnly = [...new Map([...storedExtras, ...incomingExtras]
    .filter((handler) => !listed.has(handler.id))
    .map((handler) => [handler.id, handler])).values()];
  const metadata = { ...incoming.metadata };
  delete metadata[GAME_ONLY_HANDLERS_KEY];
  if (gameOnly.length > 0) metadata[GAME_ONLY_HANDLERS_KEY] = gameOnly.map((handler) => handler.id);
  return {
    ...incoming,
    metadata: Object.keys(metadata).length > 0 ? metadata : undefined,
    machineHandlers: gameOnly.length > 0
      ? [...gameOnly, ...incomingHandlers]
      : canonical.machineHandlers ?? incomingHandlers,
  };
}
