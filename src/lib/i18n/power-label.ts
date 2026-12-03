import { resolvePowerResource } from "@/lib/power/planner-data";
import { getLocale, resourceName, tr } from "./index";

/** 电力表的燃料名只作为查找键，展示优先采用当前数据集的真实资源名。 */
export function powerLabel(source: string): string {
  const resource = resolvePowerResource(source);
  if (resource) return resourceName(resource);
  if (getLocale() === "en-US") return source;
  const translated = tr(source);
  if (translated !== source) return translated;
  const amount = /^(.+) \(([^)]+)\)$/.exec(source);
  if (amount) return `${powerLabel(amount[1])}（${amount[2]}）`;
  const tool = /^(.+) (\d+x)$/.exec(source);
  if (tool) return `${tr(tool[1])} ${tool[2]}`;
  const hatch = /^(.+) Output Hatch$/.exec(source);
  if (hatch) return `${tr(hatch[1])} 输出仓`;
  const solar = /^([A-Za-z]+) Solar Panel$/.exec(source);
  if (solar) return `${solar[1]} 太阳能板`;
  const tanks = /^(\d+x\d+x\d+), (\d+) tanks?$/.exec(source);
  if (tanks) return `${tanks[1]}，${tanks[2]} 个水箱`;
  const rings = /^(\d+) rings?$/.exec(source);
  if (rings) return `${rings[1]} 环`;
  return source;
}

/** 仅识别电力模型已知的诊断模板，插入的燃料名和数值保持原意。 */
export function powerText(source: string): string {
  if (getLocale() === "en-US") return source;
  const patterns: Array<[RegExp, (...parts: string[]) => string]> = [
    [/^Needs (.+) EU\/t\. Supplied (.+)\.$/, (need, supply) => `需要 ${need} EU/t，当前提供 ${supply}。`],
    [/^Underpowered: the recipe draws (.+) EU\/t but (.+) (.+) EU\/t\. Add amperage or raise the tier\.$/, (need, source, supply) => `电力不足：配方消耗 ${need} EU/t，${powerText(source)} ${supply} EU/t。请增加电流或提高等级。`],
    [/^the (\S+) (.+) supplies$/, (tier, hatch) => `${tier} ${powerLabel(hatch)}提供`],
    [/^(\d+)x (\S+) hatches? suppl(?:ies|y)$/, (count, tier) => `${count} 个 ${tier} 能源仓提供`],
    [/^Won't run at (.+): this recipe needs at least (.+?)( hatches \(amps cannot skip more than one tier\))?\.$/, (tier, min, hatches) => `无法在 ${tier} 运行：此配方至少需要 ${min}${hatches ? " 能源仓，电流不能跨越超过一个等级" : ""}。`],
    [/^Two of these at (.+) EU\/t each: same output, half the power\.$/, (power) => `两台各提供 ${power} EU/t 的机器可保持相同产出，电力减半。`],
    [/^(.+) K over$/, (heat) => `高出 ${heat} K`],
    [/^(\d+) \((\d+) perfect\)$/, (steps, perfect) => `${steps} 次超频（其中 ${perfect} 次完美超频）`],
    [/^(.+)% power$/, (amount) => `${amount}% 电力`],
    [/^(\d+) perfect(?:, (\d+) imperfect)?$/, (perfect, imperfect) => `${perfect} 次完美超频${imperfect ? `，${imperfect} 次普通超频` : ""}`],
    [/^(\d+) imperfect$/, (amount) => `${amount} 次普通超频`],
    [/^(\d+) overclocks?(?:, (\d+) parallels)?$/, (clocks, parallels) => `${clocks} 次超频${parallels ? `，${parallels} 并行` : ""}`],
    [/^(\d+) parallels$/, (amount) => `${amount} 并行`],
    [/^(.+) bursts: the hottest cell takes (.+) heat a second and holds (.+)\. Pick a bigger cell\.$/, (name, heat, capacity) => `${powerLabel(name)}会破裂：最热的单元每秒承受 ${heat} 热量，容量为 ${capacity}。请选择容量更大的单元。`],
    [/^Core temp (.+)% multiplies the output by (.+)\. The reactor melts at 100%\.$/, (temp, multiplier) => `核心温度 ${temp}% 使产出变为 ${multiplier} 倍。达到 100% 时反应堆会熔毁。`],
    [/^Burns at most (.+) L per 10 ticks \(the tank\), so it runs at (.+) EU\/t, not (.+)\.$/, (tank, power, voltage) => `受储罐限制，每 10 刻最多燃烧 ${tank} L，因此实际输出 ${power} EU/t，低于 ${voltage} EU/t。`],
    [/^Regular water calcifies this boiler: full (.+) L\/s for (.+) hours of run time, then down to (.+) L\/s by (.+) hours\. Distilled water does not\.$/, (max, full, min, end) => `普通水会导致锅炉结垢：前 ${full} 小时保持 ${max} L/s，到 ${end} 小时降至 ${min} L/s。蒸馏水不会结垢。`],
    [/^Flow is capped at (.+); the turbine will not take more\.$/, (flow) => `流量上限为 ${flow}，涡轮不会接收更多流体。`],
    [/^Rotor too weak for this fuel: it burns 1 L\/t for (?:one rotor's )?(.+) EU\/t\.$/, (power) => `转子不足以处理此燃料：每个转子消耗 1 L/t，输出 ${power} EU/t。`],
    [/^(.+) L every 8 ticks$/, (liters) => `每 8 刻 ${liters} L`],
    [/^(.+) per hour$/, (amount) => `每小时 ${amount}`],
    [/^(.+) a minute$/, (amount) => `每分钟 ${amount}`],
    [/^(.+) L\/t superheated$/, (amount) => `${amount} L/t 过热蒸汽`],
  ];
  for (const [pattern, format] of patterns) {
    const match = pattern.exec(source);
    if (match) return format(...match.slice(1));
  }
  return powerLabel(source);
}
