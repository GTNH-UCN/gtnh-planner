/** 领域层和界面状态保留原始诊断与数值；仅在展示边界使用这些译文。 */
const DIAGNOSTIC_MESSAGES: Record<string, string> = {
  "That plan link could not be opened.": "无法打开此计划链接。",
  "That is not a copied plan. Use Copy plan on the plan bar to make one.": "这不是复制的计划，请使用计划工具栏中的“复制计划”生成代码。",
  "That copied plan is cut short or damaged. Copy it again, all of it.": "计划代码不完整或已损坏，请重新完整复制。",
  "Image upload failed.": "图片上传失败。",
  "Rendering the SVG": "正在渲染 SVG",
  "Composing the image": "正在合成图片",
  "Embedding the plan": "正在嵌入计划",
  "Copy this layout string:": "复制此布局代码：",
  "Paste a layout string:": "粘贴布局代码：",
  "No card on this plan matched that layout.": "此计划没有与该布局匹配的卡片。",
  "Not a layout string.": "这不是有效的布局代码。",
  "incoming": "流入",
  "outgoing": "流出",
  "{0} input percentage": "{0}的流入百分比",
  "{0} output percentage": "{0}的流出百分比",
  "This precise recipe requires a higher unit casing tier.": "此精密配方需要更高等级的单元机械方块。",
  "Machine casing voltage is too low for this recipe. Select a higher machine casing; UHV casings remove the limit.": "机械方块的电压等级不足以运行此配方。请选择更高等级的机械方块；UHV 机械方块可解除此限制。",
  "Fusion startup metadata is unavailable for this recipe.": "此配方缺少聚变启动能量数据。",
  "The scaled output does not fit in the output hatch at this fill: void protection holds the vat.": "当前装液量下，增产后的流体无法全部装入输出仓；防溢出保护使细菌培养缸停止运行。",
};

/** 只匹配应用已有的完整诊断模板，原样保留等级和数值，未知文本交由调用方处理。 */
export function diagnosticMessage(source: string): string | undefined {
  if (Object.hasOwn(DIAGNOSTIC_MESSAGES, source)) return DIAGNOSTIC_MESSAGES[source];
  const frame = /^Drawing frame (\d+) of (\d+)$/.exec(source);
  if (frame) return `正在绘制第 ${frame[1]}/${frame[2]} 帧`;
  const copied = /^Layout copied: (\d+) characters\.$/.exec(source);
  if (copied) return `布局已复制，共 ${copied[1]} 个字符。`;
  const placed = /^Placed (\d+) cards(?:, (\d+) unknown keys skipped)?(?:, (\d+) cards not in the layout)?( \(layout was made for another plan\))?\.$/.exec(source);
  if (placed) return `已放置 ${placed[1]} 张卡片${placed[2] ? `，跳过 ${placed[2]} 个未知标识` : ""}${placed[3] ? `，${placed[3]} 张卡片未包含在布局中` : ""}${placed[4] ? "（布局来自其他计划）" : ""}。`;
  const fusion = /^This recipe requires a Mk-(\d+) fusion reactor or higher\.$/.exec(source);
  if (fusion) return `此配方需要 Mk-${fusion[1]} 或更高等级的聚变反应堆。`;
  const laser = /^Laser source tier too low: (\S+) permits recipes up to one tier above it\. Select a higher-tier laser source and matching glass\.$/.exec(source);
  if (laser) return `激光源等级过低：${laser[1]} 激光源只能运行高出自身至多一级的配方。请选择更高等级的激光源及配套玻璃。`;
  const glass = /^Needs (\S+) glass or better\.$/.exec(source);
  if (glass) return `需要 ${glass[1]} 或更高等级的玻璃。`;
  const radiation = /^Needs (exactly|at least) (\d+(?:\.\d+)?) Sv from the radio hatch \(it has (\d+(?:\.\d+)?)\)\.$/.exec(source);
  if (radiation) return `辐射仓须提供${radiation[1] === "exactly" ? "恰好" : "至少"} ${radiation[2]} Sv，当前为 ${radiation[3]} Sv。`;
  return undefined;
}
