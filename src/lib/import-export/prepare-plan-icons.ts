import { getLegacyTexturePack } from "../textures/texture-pack";
import { hasLegacyPlanIcons, normalizeLegacyPlanIcons } from "./legacy-plan-icons";

/** 旧图包缺失也允许打开图纸；记录受影响的引用，便于查原导出。 */
export function reportUnresolvedPlanIcons(unresolved: readonly string[]): void {
  if (unresolved.length > 0) {
    console.warn(
      `无法确定 ${unresolved.length} 个旧 Modernity 图标的原版对应项，保留原引用。`,
      unresolved.slice(0, 20),
    );
  }
}

/** 导入与导出在浏览器应用层获取兼容索引，同步 JSON 读写和服务端不依赖网络。 */
export async function prepareLegacyPlanIcons<T extends Parameters<typeof hasLegacyPlanIcons>[0]>(
  plan: T,
): Promise<T> {
  if (typeof window === "undefined" || !hasLegacyPlanIcons(plan)) return plan;
  const pack = await getLegacyTexturePack().catch((error: unknown) => {
    console.warn("旧 Modernity 图标索引加载失败。", error);
    return undefined;
  });
  if (!pack) {
    console.warn("无法载入旧 Modernity 图标索引，保留图纸的原图标引用。");
    return plan;
  }
  const result = normalizeLegacyPlanIcons(plan, pack);
  reportUnresolvedPlanIcons(result.unresolved);
  return result.plan;
}
