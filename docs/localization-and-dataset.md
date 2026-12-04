# 中文化与数据修复

## 界面与资源名称

界面默认简体中文，设置中可切换 English，偏好只保存在当前浏览器。
固定文案集中在 `src/lib/i18n/`；格式化文案用 `trf` 插值，玩家输入、设计名和账号名不参与翻译。
错误保留原始协议和日志文本，在显示边界翻译，切换语言后可重新呈现。

资源使用实际导出的 `displayName`、`localizedNames` 和 `searchAliases`。
模型内部的资源身份、求解、导入匹配不依赖界面语言。只有中文导出时，切换英文也会保留实际中文物品名，
不通过矿辞或猜词生成英文显示名。模组名、注册名、单位、快捷键和玩家输入保留其原有形式。

配方页签的中文名称取自已核对唯一映射的规范化 `recipeMap` / `machineDisplayName`，
由 `src/lib/i18n/recipe-map-names.ts` 保存小型展示字典；英文显示规范配方图标识。
未知图沿用应用已有合成名称或原始标识，不猜造物品英文名，也不在界面加载完整配方索引。

搜索的同一候选和评分链路覆盖中文、英文、别名、注册名、矿辞、全拼、分隔拼音及首字母。
真实名称优先于拼音，首字母只接受前缀匹配，单字母不扩展为大量拼音结果。
资源索引从根矿辞反向恢复真实成员关系，例如 `plateSteel` 可按 `steel plate` 检索；
这些词只用于搜索，不作为未经核实的英文显示名，也不会扩展某个配方槽位的替代物。
拼音使用 `pinyin-pro` 的词典读音，`ü` 和 `v` 等价；它不枚举所有多音字组合。
错拼采用有界编辑距离，支持常见相邻字母颠倒；无匹配不会伪装成成功。

## 机器身份与计算

此前标准化从英文名称推断机器家族与等级，中文机器因此可能丢失；同名聚变机器也可能相互覆盖。
新管线按导出身份分组：单方块使用配方图标识与 `sourceClass`，多方块使用注册名和元数据值。
显示名与 canonical `machineType` 分离，等级来自可核验身份映射；无法确认的机器参数不猜造。
身份表中的 `recipeMapIds` 记录历史采样，不能当作当前机器支持列表；同一注册 ID 与实现类
出现在新配方图时，沿用同一机器身份。实际参与哪些配方图由本次游戏导出决定。

机器标识带 `legacyIds`，旧计划选中的旧标识仍可匹配。
已有旧资源包不会因更新源码自动恢复机器：必须从原始导出重建数据。
新管线保留 `runtimeCalculation`；跨配方图的多方块模板没有专属核验数据时会明确提示。
此提示表示相关机器修正仍需游戏实测，不代表已经覆盖所有机器的特殊数学规则。

身份映射及来源见 `src/lib/machines/data/machine-identities.json` 和
`tools/dataset-pipeline/scripts/machine-identities.mjs`。只有已核实来源才能补充条目。

## 旧加工审查与修复

确认的加工缺陷包括：剥离 `runtimeCalculation`、跨 UTF-8 分块解码引入替换字符、
格式不兼容仍以成功退出，以及图标改名后部分嵌套引用没有更新。
新工具逐项读取 JSON、流式解码 UTF-8、原子输出并传播读写错误，完整保留未知字段和计算信息。
图标遍历覆盖配方、替代输入、机器家族、各等级及配方图标；所有消费索引从最终正文重建。
未能解析的素材提示清除后使用界面回退图标，不伪造素材。

重建使用全新 staging，输出目录必须不存在。最终校验检查正文、压缩包、索引、分片、资源与图标引用，
通过后才生成可用输出；失败保留 staging 供检查。原始导出和既有成品均不覆盖。

## 补充英文导出

取得同一游戏版本和模组集合的英文 oracle 导出后，提取紧凑名称元数据：

```bash
node tools/dataset-pipeline/scripts/extract-english-metadata.mjs English-oracle.json English-metadata.json
```

输出文件必须不存在。提取器保留真实名称与机器催化剂身份，不复制旧计算参数。
重建时使用 `--english-metadata English-metadata.json`，或设置
`GTNH_ENGLISH_METADATA_PATH`。管线核对 Minecraft 版本、模组集合和催化剂 `sourceClass`，
按注册身份及 NBT 匹配，拒绝不明确的名称映射。紧凑元数据只从已经消歧的 `resources`
读取资源名称，避免从催化剂重新引入已排除的歧义。蜜蜂品种、IC2/CropsNH 作物和生物按
各自稳定身份匹配 `subjects`，合成的蜜蜂、种子与刷怪笼也携带双语名称。

英文补充只影响名称；规范机器身份、机器选项、超频、并行和计算控件仍使用主导出与已核实的映射。
不能使用英文工具提示重新计算参数：工具提示中的废弃标记、数字或规则可能使选项与数学变化。

本机已提供同一 GTNH 2.9.2 实例的两次导出：

- 中文：`/home/deckadmin/dev/gtnh-planner-data/Original_ZH/GTNH-Calc-Oracle/gtnh-oracle-20261203-105337627.json`。
- 英文：`/home/deckadmin/dev/gtnh-planner-data/Original_EN/GTNH-Calc-Oracle/gtnh-oracle-20261204-005349655.json`。

两者 Minecraft 均为 1.7.10；中文列表额外包含导出工具 `RecEx`，用户已确认只切换语言或调整导出工具。
本次重建显式传入 `--english-allowed-mod-differences RecEx`；默认不放行任何模组差异，
其他差异仍失败。实际放行项与导出时间写入 `sourceInfo.notes`。例外不是模组兼容性判断，
不要把内容模组加入例外。导出头仅含模组 ID，无法独立核对每个模组版本；本次还依据同一实例确认。

英文导出中仍有部分自定义 NBT 名称、原有中日文或未解析的游戏翻译键；按实际导出保留，
不承诺所有显示名都是英文字符。歧义、缺少相同身份或 NBT 不同的条目不会强配。

复现本机英文补充时，使用新的输出路径：

```bash
node tools/dataset-pipeline/scripts/extract-english-metadata.mjs \
  /home/deckadmin/dev/gtnh-planner-data/Original_EN/GTNH-Calc-Oracle/gtnh-oracle-20261204-005349655.json \
  scratch/english-metadata.json
node tools/local/build-dataset.mjs \
  --oracle /home/deckadmin/dev/gtnh-planner-data/Original_ZH/GTNH-Calc-Oracle/gtnh-oracle-20261203-105337627.json \
  --rendered-icons /home/deckadmin/dev/gtnh-planner-data/Original_ZH/GTNH-Calc-Oracle-Rendered-Icons \
  --english-metadata scratch/english-metadata.json \
  --english-allowed-mod-differences RecEx \
  --output-root scratch/rebuild/gtnh --version local-2.9.2 --label 2.9.2
```

此例的元数据和输出目录均须不存在。全量重建需要较多内存；本机使用 Node.js 24、
`NODE_OPTIONS=--max-old-space-size=6144`，避免同时运行多个全量重建。

## 验证记录

基础门槛为 TypeScript 检查、完整 Vitest、生产构建及 Chromium/Firefox 图标检查。
数据验证另覆盖真实原始导出重建、代表性卷板机/工作台/聚变机器身份、等级与计算字段，
应用验证覆盖中文默认、英文切换与刷新恢复、搜索、添加机器及保存恢复。
实际执行结果在本次交付记录中报告；源码更新不表示 NAS 已部署。

### 真实数据核对

本机从只读原始导出重建得到 290,564 条配方。旧包 287,991 个配方 ID 在新索引中全部保留，
不能据此推断另一份新游戏导出的 ID 也稳定。正文有 69,496 条资源记录，消费资源索引有 69,428 条；
两者统计口径不同。216,285 条规范化配方带 `runtimeCalculation`，包含镜像配方，不能直接与原始条数等同。
正文配方和资源均未发现 U+FFFD 替换字符。

卷板机恢复为 LV 至 UMV 的单方块系列及三个多方块选项；单方块在选择器中按家族合并，
具体机器由电压等级切换。聚变导出的 11 个控制器身份分别保留，是否可选还取决于配方启动条件。
未知机器的专属修正仍会显示未核验提示，不将其算作已经核实的游戏计算规则。

启动预热和 API 在 Next.js 中可能被打入不同模块；大型索引缓存已按数据目录放到进程共享缓存，
避免各自常驻一份索引。流式图标整理与打包的超大文件清单也使用真实数据规模验证。

校验器同时验证本版本图标和应用自带的 `/nei/` 静态图标；后者需要匹配的应用源码，
不会随数据归档重复分发。修图入口使用相同的路径规则。
旧计划载入、内容迁移和刷新时按界面实际可选机器校验，并将 `legacyIds` 解析为稳定机器 ID，避免清空原有选择。
工作台的手动与自动选项由应用按配方图生成，配方刷新仍保留所选模式及其耗电、耗时。
游戏导出独有的机器在配方 metadata 中记录来源，保存重载、重复刷新及导入后继续保留；
数据集提供对应稳定标识或旧别名时接管该机器，普通陈旧机器候选不会因此被保留。
抽屉与浏览历史保留真实语言名称；覆盖具体输入和轮换替代物时，语言名称与检索别名只继承同一物料的元数据。
概览及菜单只在显示时切换语言。

首次中文修复数据目录为 `scratch/rebuilt-search/gtnh/`，归档为 `scratch/gtnh-dataset-rebuilt-final.tar`，
归档根目录为 `gtnh/`。数据与验证探针不进入 Git；NAS 尚未部署。

### 英文名称接入核对

同一中文导出补入英文后，69,496 条正文资源中有 60,879 条取得唯一英文名称字段；
其余多数本身已是英文，12 条含中文的资源因歧义或缺少相同身份匹配继续保留原名。
英文导出的“英雄の証”保持原文，IC2 部分名称仍是游戏导出的翻译键。
有效蜜蜂品种 485、IC2 作物 27、CropsNH 作物 180、生物 364 的配方均有英文主体名称；
原始导出中没有有效产物的主体不会因此生成新配方。

对上一版已验收成品逐条比较 290,564 个配方 ID 及非展示字段，新增、删除和计算差异均为零。
检查排除语言名称、图标、说明和生成时间，仍比较机器类型、ID 与旧别名、控件、
物料、数量、耗时、EU 和 runtimeCalculation；语言切换本身不改变工程或求解数据。
