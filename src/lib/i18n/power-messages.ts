/** 内置发电设备的固定界面说明；燃料身份仍由原始数据表决定。 */
export const POWER_MESSAGES: Record<string, string> = Object.fromEntries(`
max parallels	最大并行
{0} supplied; {1} at {2}	已供电 {0}；{1}需 {2}
Time / recipe	单次耗时
Recipes / second	每秒配方次数
EU / recipe	单次耗能
recipes/s	配方/s
per recipe	每次配方
Type amps	输入电流
Click	单击
Right click	右键单击
Click, wheel up	单击或向上滚动
Right click, wheel down	右键单击或向下滚动
×4 or ÷4	×4 或 ÷4
Ctrl+Wheel	Ctrl+滚轮
Shift+Wheel	Shift+滚轮
A 3x3x3 tank that fills itself with water from the sky.	3×3×3 水箱，从露天环境收集水。
A materials machine with a power bill.	处理材料并消耗电力的机器。
A preset rod layout heating coolant.	使用预设燃料棒布局加热冷却液。
Acid	酸液
Acid Generator	酸液发电机
Acid rate	酸液速率
Actively cooled nuke. Wire a freezer to recool its cells.	主动冷却核反应堆。连接真空冷冻机以冷却冷却单元。
Advanced Boiler	高级锅炉
Advanced Solar Boiler	高级太阳能锅炉
Antimatter Forge	反物质锻炉
Antimatter held	储存反物质量
Any fuel plus combustion promoter.	使用燃料与助燃剂。
Arm tier	机械臂等级
Base	基础材料
Biome humidity	群系湿度
Boiler	锅炉
Boilers and exchangers	锅炉与热交换器
Booster	增效剂
Burns benzene and the other gas fuels.	燃烧苯等气体燃料。
Burns fuel salts for direct EU.	燃烧燃料盐，直接输出 EU。
Burns heavy oils and semifluids.	燃烧重油与半流质燃料。
Burns lava, cryotheum and pyrotheum.	使用熔岩、极寒之凛冰与烈焰之炽焱。
Burns mixed rocket fuels.	燃烧混合火箭燃料。
Burns plasma from fusion.	使用聚变产生的等离子体。
Burns the acid-line fluids.	使用酸液类流体发电。
Burns the diesel-line fuels.	燃烧柴油类燃料。
Combustion Generator	内燃发电机
Consumes magical items for power.	消耗魔法物品发电。
Coolant	冷却液
Coolant cell (x14)	冷却单元（×14）
Coolant heating	加热冷却液
Core temp	核心温度
Custom flow	自定义流量
Custom rate	自定义速率
Deep Earth Heating Pump	深地加热泵
Depletes naquadah and tiberium rods.	消耗硅岩与泰伯利亚燃料棒。
Deployed modules	已部署模块数
Diesel fuels; oxygen boost triples it.	燃烧柴油类燃料；氧气增效可使功率增至三倍。
Dimension power factor	维度功率系数
Direct steam	直接产生蒸汽
Duty	运行占比
Dyson Swarm	戴森云
Endgame	终局设备
Engines	引擎
Everything that makes steam.	产生蒸汽的设备。
Extreme Combustion Engine	超大型内燃引擎
Eye of Harmony	和谐之眼
Fitting	转子装配
Flat daytime EU from sunlight.	白天由阳光提供恒定功率。
Flow	流量
Free steam from the sun. Calcifies on regular water.	使用太阳能产生蒸汽；普通水会导致结垢。
Fuel	燃料
Fuel rate	燃料速率
Fuel rod (x40)	燃料棒（×40）
Fully calcified	完全结垢
GT++ boilers: up to 2,250 L/s, safe and automatable.	GT++ 锅炉：蒸汽产量最高 2,250 L/s，可安全自动化。
Gas Turbine	燃气轮机
Gas fuels at rotor efficiency.	按转子效率燃烧气体燃料。
Generators	发电机
Geothermal Engine	地热引擎
Geothermal steam or hot coolant.	利用地热产生蒸汽或热冷却液。
Grows and burns antimatter.	增殖并消耗反物质。
Heliostat rings	定日镜环数
Heliostats heat solar salt. No fuel.	定日镜加热太阳能熔盐，无需燃料。
High Temperature Gas-cooled Reactor	高温气冷反应堆
High pressure	高压
Hot coolant rate	热冷却液速率
Hot fluid	高温流体
Hot fluid rate	高温流体速率
In the Nether	位于下界
Jet fuels and HOG; liquid oxygen boost.	使用喷气燃料或高辛烷值汽油，可用液氧增效。
Large Bronze Boiler	大型青铜锅炉
Large Coal Boiler	大型燃煤锅炉
Large Combustion Engine	大型内燃引擎
Large Gas Turbine	大型燃气轮机
Large HP Steam Turbine	大型高压蒸汽轮机
Large Naquadah Reactor	大型硅岩反应堆
Large Neutralization Engine	大型中和引擎
Large Plasma Generator	大型等离子发电机
Large Rocket Engine	大型火箭引擎
Large SC Steam Turbine	大型超临界蒸汽轮机
Large Semifluid Burner	大型半流质燃烧引擎
Large Steam Turbine	大型蒸汽轮机
Large Steel Boiler	大型钢锅炉
Large Titanium Boiler	大型钛锅炉
Large Tungstensteel Boiler	大型钨钢锅炉
Liquid Fluoride Thorium Reactor	液态氟化钍反应堆
Liquid fuel	液体燃料
Liquid hydrogen boost	液氢增效
Loose	宽松
Low pressure	低压
Magic Energy Absorber	魔法能吸收器
Magic Energy Converter	魔法能转换器
Mark	型号
Mode	模式
Naquadah Reactor	硅岩反应堆
Naquadah fuel times coolant and booster.	硅岩燃料功率由冷却液和增效剂共同放大。
Naquadah, fusion, antimatter.	硅岩、聚变与反物质设备。
Naquadah/Naquadria	硅岩／超能硅岩
Neutralizes acids for power.	通过中和酸液发电。
Nuclear Reactor (fluid mode)	核反应堆（流体模式）
Nuclear heat, pebbles and salts.	使用核热、球形燃料与燃料盐。
Open sky, clear	露天，晴天
Open sky, raining	露天，下雨
Open sky, snowing	露天，下雪
Optimal	最优
Orbital modules beaming power down.	轨道模块向地面传输电力。
Oxygen boost	氧气增效
Panel	面板
Pebble fill	球形燃料填充量
Pellet	燃料颗粒
Pellets decay into steady EU for real days.	燃料颗粒在现实时间的多天内衰变并持续发电。
Planning cards, and water from the sky.	规划卡片与露天集水设备。
Plasma	等离子体
Plasma Generator	等离子发电机
Plasma to EU and its cooled gas.	将等离子体转化为电力与冷却后的气体。
Power from the sky.	使用阳光发电。
Promoter per fuel	每单位燃料的助燃剂量
Radioisotope Thermoelectric Generator	放射性同位素温差发电机
Railcraft Boiler	Railcraft 锅炉
Railcraft Water Tank	Railcraft 水箱
Reactor design	反应堆布局
Reactors	反应堆
Reinforced Lava Boiler	强化熔岩锅炉
Robot arms	机械臂
Rocket Fuel Generator	火箭燃料发电机
Rocket fuel; falls off past its knees.	燃烧火箭燃料；超过功率拐点后效率下降。
Rotor	转子
Rotor size	转子尺寸
SC steam in; exhausts SH steam.	消耗超临界蒸汽，排出过热蒸汽。
SH steam in; exhausts plain steam.	消耗过热蒸汽，排出普通蒸汽。
Semifluid Generator	半流质发电机
Simple Solar Boiler	简易太阳能锅炉
Singleblocks: one amp of their tier from fuel.	单方块发电机：燃料转化为对应电压的一安培电流。
Sixteen HP turbines; exhausts steam.	集成十六台高压蒸汽轮机，排出普通蒸汽。
Sixteen SC turbines; exhausts SH.	集成十六台超临界蒸汽轮机，排出过热蒸汽。
Sixteen gas turbines in one.	集成十六台燃气轮机。
Sixteen plasma turbines in one.	集成十六台等离子涡轮机。
Sixteen steam turbines; dense too.	集成十六台蒸汽轮机，也支持致密蒸汽。
Sky	天空条件
Small Coal Boiler	小型燃煤锅炉
Solar	太阳能
Solar Boiler	太阳能锅炉
Solar Panel	太阳能板
Solar Tower	太阳能塔
Solid fuel	固体燃料
Solid-Oxide Fuel Cell Mk I	固体氧化物燃料电池 Mk I
Solid-Oxide Fuel Cell Mk II	固体氧化物燃料电池 Mk II
Steam Turbine	蒸汽轮机
Steam in, EU out; the rotor decides.	蒸汽转化为电力，性能取决于转子。
Steam type	蒸汽类型
Steam, gas and plasma through a rotor.	利用转子处理蒸汽、燃气与等离子体。
Stick	棒
Structure	结构
TRISO pebble	TRISO 球形燃料
TRISO pebbles to coolant and steam.	使用 TRISO 球形燃料加热冷却液并产生蒸汽。
Tanks	水箱数
Target block	目标方块
The Core	核心
The big fuel burners: engines and fuel cells.	大型燃烧设备：引擎与燃料电池。
The engine for heavy oils.	使用重油的引擎。
Thorium High Temperature Reactor	钍高温反应堆
Thorium pebbles to hot coolant.	使用钍球形燃料产生热冷却液。
Tight	紧密
Turbines	涡轮机
Turns 7, 8 or 9 L of steam into 3 EU (LV, MV, HV).	每消耗 7、8 或 9 L 蒸汽产生 3 EU，分别对应 LV、MV、HV。
Under a roof	位于屋顶下
Universal Chemical Fuel Engine	通用化学燃料引擎
Up to 28,800 L/s of steam, after a long warm-up.	预热后蒸汽产量最高 28,800 L/s，预热时间较长。
Vacuum Reactor	真空反应堆
Water supply	供水
XL Turbo Gas Turbine	XL 巨型燃气轮机
XL Turbo HP Steam Turbine	XL 巨型高压蒸汽轮机
XL Turbo Plasma Turbine	XL 巨型等离子涡轮机
XL Turbo SC Steam Turbine	XL 巨型超临界蒸汽轮机
XL Turbo Steam Turbine	XL 巨型蒸汽轮机
Modules burn off over time. The rate depends on module count and computation, and is not modeled.	模块会随时间损耗，速率取决于模块数量和运算量，当前未建模。
Fill	集水量
Stores	容量
Full in	注满所需时间
Firebox	燃烧室
Warm-up	预热
One item burns	单个燃料燃烧时间
Needs	要求
Threshold	阈值
EU per L	每升 EU
Power knees	功率拐点
Efficiency	效率
Toxic residue	有毒残留物
Avg residue	平均残留物
At full tank	满罐时净变化
Residue capacity	残留物容量
Decay boost	衰减增效
Avg lifespan	平均寿命
Fuel per hour	每小时燃料
EU per item	每个物品的 EU
One pellet runs	单颗粒运行时间
EU per pellet	每颗粒 EU
Pollution	污染
Pebbles per cycle	每周期球形燃料
Cycle	周期
Hot coolant	热冷却液
Helium charge	氦气初始填充
Output multiplier	产出倍率
Rod lifespan	燃料棒寿命
Cells to recool	待冷却单元
Heliostats	定日镜数
Hot salt	热熔盐
Daytime output	白天功率
Plasma value	等离子体热值
Startup	启动能量
Success	成功率
EU in	输入 EU
EU out	输出 EU
Star matter	恒星物质
Best quantity	最佳数量
Per module	每模块
Overworld factor	主世界系数
Liquid Fueled	液体燃料
Solid Fueled	固体燃料
Dual fuel: 100%	双燃料：100%
Single fuel: 80%	单燃料：80%
Open sky	露天
GTNH turns small boiler automation off. Fuel goes in by hand.	GTNH 禁止小型锅炉自动输入燃料，需要手动添加。
Makes 0 EU per L at this tier, so the generator will not burn it.	此等级下每升产生 0 EU，发电机不会消耗该燃料。
Uranium rod costs are not modeled; the community planner skips them too.	当前未计算铀燃料棒消耗；原始电力规划表也未建模。
Simplified model: base upgrade tiers, success assumed.	简化模型：使用基础升级等级，并假设处理成功。
`.trim().split("\n").map((line) => line.split("\t")));
