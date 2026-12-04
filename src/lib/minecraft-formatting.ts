/** 网页名称不显示游戏格式控制码；原始数据与未知的 § 文本保持不变。 */
export function stripMinecraftFormatting(value: string): string {
  return value.replace(/§[0-9a-fk-or]/gi, "");
}
