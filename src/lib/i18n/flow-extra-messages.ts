/** 画布、抽屉与流量说明。占位符保留资源名、机器名和数值。 */
export const FLOW_EXTRA_MESSAGES: Record<string, string> = Object.fromEntries(`
Ratio	比例
Finish	完成
{0}% of runs	{0}% 概率
No {0} match.	没有匹配的{0}。
Could not load the pick.	无法加载所选配方。
No circuit setting required.	无需配置电路。
Goes in the machine's controller slot. Never used up. Click to put in another mob.	放入机器控制器槽位，不会消耗。点击可更换生物。
People	成员
Unblocks	解除阻塞
Created	创建信息
crops	作物
mobs	生物
Could not load crops.	无法加载作物。
Could not load mobs.	无法加载生物。
under a day	不足一天
1 day	一天
{0} days	{0} 天
In {0} for {1}	处于{0}状态已{1}
In {0} {1}	{0}已{1}
just now	刚刚
{0}m ago	{0} 分钟前
{0}h ago	{0} 小时前
{0}d ago	{0} 天前
{0}mo ago	{0} 个月前
. Done {0}	。于{0}完成
Clean the board and remove all nodes and links?	清空画布，移除所有节点和连线？
Only	仅限
Page {0}/{1}	第 {0}/{1} 页
{0} recipe	{0} 个配方
{0} recipes	{0} 个配方
Copy diagnostics ({0} selected)	复制诊断信息（已选 {0} 张卡片）
Add an item to Takes or Makes. Only recipes the {0} runs will show.	在消耗或产出一侧添加物品，仅显示{0}可运行的配方。
Nothing the {0} runs matches.	没有{0}可运行的匹配配方。
Publish: open a design tab first	发布：请先打开设计标签页
Share: open a design tab first	分享：请先打开设计标签页
Publish: build something first	发布：请先添加内容
Share: build something first	分享：请先添加内容
Next machine	下一种机器
Amps	电流
Smaller text	缩小文字
Bigger text	放大文字
Delete drawer	删除抽屉
Card actions	卡片操作
Tier {0}	电压等级 {0}
Show me	定位
A ×	A ×
All recipes, across the required machines.	所有配方所需机器的总量。
Across the required machines.	所需机器的总量。
Filter {0}	筛选{0}
Fusion reactor power	聚变反应堆功耗
Pick a crop	选择作物
Pick a crop...	选择作物…
No input	无输入
No output	无输出
Programmed circuit	编程电路
in controller	位于控制器中
Unlocks at {0}	在 {0} 解锁
Supply	供给
Request	需求
Required amount	所需数量
Switch to {0}	切换为{0}
Strict	严格
Drawer	抽屉
{0}: stays in the housing, not used up	{0}：留在机器中，不消耗
{0}: free input, no supply needed	{0}：免费输入，无需供给
Controller slot	控制器槽位
Goes in the machine's controller slot. Never used up.	放入机器控制器槽位，不会消耗。
Put in another mob	更换生物
Not used	未使用
{0}{1} running, {2}{3}	运行数量 {0}{1}，{2}{3}
{0} ({1} chance)	{0}（概率 {1}）
Runs as many as the plan lets it. Never more than you set.	按计划允许的数量运行，不超过设定上限。
Runs exactly this many. A gap shows as a forced flow.	严格运行设定数量，差额显示为强制流量。
How many of this machine the plan needs.	计划所需的此类机器数量。
This machine's tier is too low to run the recipe.	机器电压等级过低，无法运行此配方。
{0} machine, {1}A	{0} 机器，{1} A
HP steam	高压蒸汽
Steam this machine burns	此机器消耗的蒸汽
Operations at once. Set by the machine and its configuration.	同时处理的配方次数，由机器及其配置决定。
Fixed by the reactor mark	由反应堆型号决定
Tier {0}. Click up, right click down.	等级 {0}。左键升一级，右键降一级。
Rule: {0}	规则：{0}
Your rate: {0} {1}	设定速率：{0} {1}
Your rate: none	未设定速率
draws from it	从中取出
puts in it	向其中存入
No target: the plan {0} whatever it needs.	无目标：计划按需{0}物料。
The plan {0} at least the rate.	计划{0}物料的速率不低于设定值。
The plan {0} exactly the rate.	计划按设定速率{0}物料。
The plan {0} no more than the rate.	计划{0}物料的速率不超过设定值。
It voids what comes in: it leaves the plan without being one of its outputs.	销毁输入物料；这些物料离开计划，但不计为产出。
Keep it instead	改为保留
Void it (trash)	丢弃（垃圾）
Keep it (product)	保留（产品）
Pick	选择
Reaches	可达到
Target rate	目标速率
No rate yet	尚未设置速率
Type (2.5k, 1/3)	输入数值（支持 2.5k、1/3）
+1, Ctrl 10, Shift 100	每次 1；Ctrl 为 10，Shift 为 100
Its makers put in what its users take out.	上游存入的数量与下游取出的数量相同。
Its makers make {0} {1} more than its users take. They force it out themselves; this adds it up.	上游比下游多产出 {0} {1}。多余部分在上游形成强制输出，此处显示合计。
Unconnected	未连接
Reaches only {0} of its {1} {2} target	目标为 {1} {2}，仅能达到 {0}
Wire to a card	连线到卡片
R, U	R、U
Make it an output	改为输出
Make it an input	改为输入
Its wires come off.	现有连线会断开。
Switch	切换
At its makers	产生于上游机器
Move	移动
Select	选择
Delete this drawer	删除此抽屉
Send feedback: a bug, an idea, or a question	发送反馈：问题、建议或疑问
Issue #	议题 #
on GitHub	位于 GitHub
Happy	满意
Okay	一般
Unhappy	不满意
What it is	反馈类型
Open Discord	打开 Discord
Your feedback	反馈内容
It becomes a public issue on GitHub.	反馈将作为公开议题发布到 GitHub。
Send	发送
Bug	问题
Idea	建议
What happened, and what did you expect?	实际发生了什么？你期望怎样的结果？
What would make the planner better?	你希望规划器如何改进？
Quick questions do well on the Discord.	简单问题可以在 Discord 中提问。
Nothing goes with it but your words.	仅发送你填写的文字。
Sent with it: {0}.	同时发送：{0}。
Web	网页
Group name	分组名称
Move the group	移动分组
Rename (on the name)	重命名（点击名称）
Group menu	分组菜单
Collapse	折叠
Goes in: {0}	输入：{0}
Comes out: {0}	输出：{0}
Expand	展开
Group colour	分组颜色
Ungroup (keeps contents)	取消分组（保留内容）
Delete group and contents	删除分组及其内容
Group {0}	分组 {0}
1 machine	1 台机器
{0} machines	{0} 台机器
Drawer already exists	抽屉已存在
Rate set: exactly	已设定速率：恰好
Rate: any	速率：任意
Rate of {0}	{0}的速率
Combine into one shared machine	合并到同一台机器
The selected recipes run on one machine and share its settings.	所选配方在同一台机器上运行，并共用机器设置。
Used up	消耗
Takes any of {0} items.	接受 {0} 种物品中的任意一种。
Set: the machine runs so this input takes exactly its rate.	已设定：机器按此输入的目标速率运行。
Set: the machine runs so this output gives exactly its rate.	已设定：机器按此输出的目标速率运行。
The plan decides this {0}'s rate.	此{0}的速率由计划决定。
Set it to what it is now	设为当前值
Set it and the machine runs so this output gives exactly that.	设定后，机器按此输出速率运行。
Set it and the machine runs so this input takes exactly that.	设定后，机器按此输入速率运行。
Set its rate	设定速率
Forced output: {0}	强制输出：{0}
The buffer's users take less than this makes. The extra is forced out here.	缓冲区下游的需求小于此处产量，多余物料在此处强制输出。
Forced {0}: {1}	强制{0}：{1}
The plan brings this in here with nothing to supply it.	此处没有供给来源，计划通过强制输入补足物料。
Only this machine can ship it out.	仅此机器能够将其输出。
Choose who takes it	选择接收方
Hand it to another card	传递给另一张卡片
Multiblock	多方块机器
Manual	手动
Electric	电力
Pinned machines	已固定的机器数量
Required machines	所需机器数量
Machines that run it	可运行此配方的机器
Below the recipe's tier: it cannot run.	低于配方要求的电压等级，无法运行。
Up	增加
Down	减少
Steam for this card	此卡片消耗的蒸汽
Not wired in plans.	在计划中无需连线。
Calculated	计算值
Whole machines	整台机器数量
No rate or pinned count in the plan needs this machine yet.	计划尚未设置需要此机器的速率或固定数量。
Change or unpin	修改或取消固定
Pin count	固定数量
Not consumed.	不消耗。
Clone, add a recipe, settings, delete	复制、添加配方、设置或删除
Pin a setting there to show it on the card.	在设置中固定选项，即可在卡片上显示。
Set to	设为
Step back	减一级
This machine {0} itself in a downward spiral.	此机器因循环{0}而停转。
These machines {0} each other in a downward spiral.	这些机器因相互循环{0}而停转。
{0} perfect, {1}	{0} 次无损超频，{1} 次普通超频
A each)	A／台）
Draw	消耗
Unpin {0} from the card	从卡片上取消固定{0}
Pin {0} to the card	将{0}固定到卡片上
Pinned settings show on the card. Click, right-click or scroll to change.	固定的设置会显示在卡片上，可用左键、右键或滚轮调整。
Running machines	运行中的机器数量
One machine runs these recipes in turns.	同一台机器轮流运行这些配方。
Machines that run them all	可运行全部配方的机器
Recipe tier	配方电压等级
Running	运行中
Average utilization	平均利用率
No rate or set count in the plan needs this machine yet.	计划尚未设置需要此机器的速率或数量。
The total for all its recipes, which share the machines.	所有配方的总量；这些配方共用机器。
Type a count	输入数量
Set a count	设定数量
Up to what runs	以当前运行数量为上限
A custom rate always runs at its dial.	自定义速率始终按设定值运行。
Always this many. A gap comes in or goes out forced.	始终运行此数量，差额通过强制输入或输出补足。
The plan decides how many.	数量由计划决定。
As many as the plan lets it run. Never more.	按计划允许的数量运行，不超过上限。
Set how many you have. Until then the plan picks.	设置你拥有的机器数量；未设置时由计划决定。
Any, Up to, Exactly	任意、最多、恰好
Forced in	强制输入
Set it to Up to and it runs what its inputs allow.	改为“最多”，即可按输入供给允许的数量运行。
Exactly {0} running	恰好运行 {0}
None running	没有机器运行
Running flat out	满负荷运行
Short of	缺少
Backs up	积压
Also short of	同时缺少
Also backs up	同时积压
This loop starves itself to a stop. Bring this input in from outside.	此循环因原料不足而停转，需要从外部补入此原料。
This loop clogs itself to a stop. A drawer for this output frees it.	此循环因产物积压而停转；为此输出添加抽屉可解除阻塞。
Nothing around it would use more.	上下游不需要更高产量。
Wants	需求
{0} more here would let the line run faster.	此处再增加 {0}，即可提高生产线速度。
Full upstream	上游已满负荷
Build more upstream first.	请先扩建上游。
More of this input would let it run faster.	增加此输入的供给可提高运行速度。
What takes it is full. Add machines after it or a drawer.	下游已满负荷，请增加下游机器或添加抽屉。
Nothing takes	没有接收方
Wire its output or give it a rate.	连接输出端，或设定输出速率。
Another count or rate in the plan holds it back.	计划中的其他数量或速率设置限制了运行。
Why it runs less was not worked out in time.	未能在时限内算出限制运行的原因。
Reads	当前值
Recipe needs	配方要求
Too cold for this recipe: it cannot run.	温度低于配方要求，无法运行。
Pinned to the card: unpin it in the settings.	已固定到卡片，可在设置中取消固定。
Choose	选择
The coil is too cold for this recipe: it cannot run.	线圈温度低于配方要求，无法运行。
{0} t	{0} tick
1/{0} t	1/{0} tick
Minimap settings	小地图设置
Show the minimap	显示小地图
Circle	圆形
Square	方形
One end	单端
Both ends	两端
Arrow	箭头
Box	方框
Delete arrow	删除箭头
Delete zone	删除区域
Delete box	删除方框
Arrow tail	箭尾
Arrow head	箭头端
Note colour	便签颜色
Sticky note	便签
Write on it	编辑内容
Delete note	删除便签
Click: write	点击编辑
Colour, text size, delete	颜色、字号或删除
Resize	调整大小
Drag the corner or an edge	拖动角或边缘
Fold the overview	折叠概览
Filter resources...	筛选资源…
Filter resources	筛选资源
Fold or unfold	折叠或展开
Peak power	峰值功耗
Average power	平均功耗
Every machine running at once.	所有机器同时运行时的功耗。
Machines running only as much as the plan needs.	机器按计划需求运行时的功耗。
Show the average	显示平均值
Show the peak	显示峰值
Go to the cards that make or use it, one by one	依次定位生产或使用此资源的卡片
Find public plans that make it	查找生产此资源的公开计划
Rule of the {0} drawer	{0}抽屉的规则
Next or previous	下一项或上一项
Rate of the {0} drawer	{0}抽屉的速率
The plan cannot reach this rate.	计划无法达到此速率。
Type it (2.5k, 1/3)	输入数值（支持 2.5k、1/3）
Release the {0}'s {1}	取消{0}的{1}速率设置
Set on the {0}'s {1}	已在{0}的{1}端设定
The machine runs so this {0} {1} exactly it.	机器按设定速率{1}此{0}。
Rate set on the {0}'s {1}	{0}的{1}速率已设定
Sets the {0}'s {1}, as on its card.	设置{0}的{1}速率，与卡片上的设置相同。
Makes a drawer for it, wired to the {0} {1}s waiting for it.	为其创建抽屉，并连接到等待此资源的 {0} 个{1}端。
Rate of {0}: the plan decides	{0}的速率：由计划决定
Set a rate for {0}	设定{0}的速率
Go to its cards one by one	依次定位相关卡片
{0} of {1} machines	{1} 台机器中的 {0} 台
{0} machines{1}	{0} 台机器{1}
Go to the card	定位卡片
Pin the {0}	固定{0}的数量
Never more than {0}.	不超过 {0}。
Exactly {0}.	恰好 {0}。
Make it exact	改为恰好
Pin it at {0}	将数量固定为 {0}
Pinned count of the {0}	{0}的固定数量
Type a pinned count	输入固定数量
One more or fewer (below one unpins)	增加或减少 1（低于 1 时取消固定）
{0} at {1}	{1}处的 {0}
The plan brings this in at a port with no drawer.	计划从没有抽屉的端口强制输入此资源。
The plan sends this out at a port with no drawer.	计划从没有抽屉的端口强制输出此资源。
Fill the bar to here	将分配量调至此处
Bring it all in here	全部在此输入
Ship it all out here	全部在此输出
Go to its card	定位所属卡片
Forced inputs	强制输入
Forced outputs	强制输出
The plan has to bring {0} in, and {1} places could take it.	计划必须补入 {0}，有 {1} 处可以接收。
The plan has {0} to send out, and {1} places could ship it.	计划需要输出 {0}，有 {1} 处可以输出。
Pull the bars to choose, or Split it evenly. Auto goes back to the plan's own pick.	拖动条形选择分配量，或点击“均分”。“自动”恢复计划计算的分配方式。
Split	均分
Share it evenly between them	在各处平均分配
Back to the plan's own pick	恢复计划计算的分配方式
Nothing to calculate yet: set a rate on a drawer, or pin a machine count	尚无计算目标：请设定抽屉速率或固定机器数量
The {0} makes {1} of {2}, more than its {3} target, because another of its outputs needs more	{0}产出 {1} 的{2}，超过 {3} 的目标，因为另一种产物需要更高产量
The {0} drawer has a rate, but nothing is wired to it	{0}抽屉已设定速率，但没有连线
The {0} drawer's rate does nothing: the ports it's on are wired	{0}抽屉的速率设置不生效，因为相连端口已有其他连线
The pinned counts on {0} can't all be met at once: unpin one	无法同时满足{0}的所有固定数量，请取消其中一项
{0} (type a number: 2.5k, 1M, 1/3)	{0}（输入数值：支持 2.5k、1M、1/3）
No machines yet.	尚无机器。
Wire a machine's output (or a tank) here.	将机器输出端或储罐连接到此处。
Wire a machine's input (or a tank) here.	将机器输入端或储罐连接到此处。
What this farm plants.	此农场种植的作物。
Pick another crop	更换作物
Click to pick what this farm plants.	点击选择此农场种植的作物。
Pick a crop to start producing.	选择作物后即可开始生产。
Wire any port to this and it adopts that resource.	连接任意端口后，此卡片会采用该端口的资源。
Empties cells into their fluid, or fills them, free and at once. It keeps up with the plan.	免费且即时地清空或填充流体单元，处理量随计划需求变化。
Generator	发电机
A recipe on this machine is above its tier.	此机器上的某个配方超过了机器的电压等级。
What the card's machines draw, every recipe at the machines it needs.	此卡片的机器总功耗；每个配方按所需机器数量计算。
Industrial Farms	工业农场
Crop Managers	作物管理器
One {0} seed bed holds {1} seeds.	每个 {0} 种植床容纳 {1} 颗种子。
One {0} Crop Manager reaches {1} x {2}, {3} layers deep: 	每台 {0} 作物管理器覆盖 {1}×{2}、纵深 {3} 层：
{0} crop sticks with every block planted.	全部种满时需要 {0} 个作物架。
Set a number to plant that many full machines.	设定数量后，按此数量的满载机器种植。
What the harvester draws.	收割设备的功耗。
Which way the card faces.	卡片的朝向。
Rate ({0})	速率（{0}）
The rate it holds.	保持的速率。
The plan would use {0}.	计划需要 {0}。
an ingredient	原料
takes whatever arrives: {0}	接收所有输入：{0}
wants {0}, gets {1}{2}	需要 {0}，实际获得 {1}{2}
gets the {0} it asks for{1}	已获得所需的 {0}{1}
→ Feed {0} faster, or add another source.	→ 提高{0}的供给速率，或增加来源。
→ Add +{0} {1}.	→ 增加 {0} {1}。
→ Add more {0}.	→ 增加{0}。
→ The fix is upstream of the {0}.	→ 需要调整{0}的上游。
Nothing to fix.	无需调整。
The {0} recipe on this machine	此机器上的{0}配方
another recipe	另一个配方
its own loop	自身循环
dialed rate	设定速率
machine count	机器数量
{0} has no supply	{0}没有供给
{0} has nowhere to go	{0}没有输出去向
downstream satisfied	下游需求已满足
downstream demand	下游需求
current: the plan asks for less	当前值：计划需求更低
Drag out for a product drawer	拖出以添加产物抽屉
Drag to connect	拖动连线
Machine status	机器状态
Disabled	已禁用
No recipe	无配方
You must select a recipe.	请先选择配方。
Supply unavailable	供给不可用
Shared resource supply is unavailable.	共享资源供给不可用。
Unconnected slots	未连接的槽位
{0} slots are unconnected.	{0} 个槽位未连接。
You must connect the required inputs and outputs.	请连接所需的输入和输出端。
Input shortage	输入不足
{0} limits production.{1}	{0}限制了产量。{1}
Input supply limits production.	输入供给限制了产量。
Required	需求
Available supply	可用供给
Capacity exceeded	超出产能
{0} demand exceeds capacity.	{0}的需求超出了产能。
Demand exceeds machine capacity.	需求超出了机器产能。
Shortfall	缺口
Output limited	输出受限
{0} has stopped.	{0}已停止运行。
{0} limits {1} output.	{0}限制了{1}的输出。
{0} cannot be removed at full rate.	无法按满速移出{0}。
Recycling deficit	循环原料不足
The recycling loop cannot sustain its required inputs.	循环无法持续获得所需的输入。
Recycling output blocked	循环输出阻塞
Surplus output prevents the recycling loop from running.	多余产物阻塞了循环。
Demand met	需求已满足
Production matches current demand.	产量满足当前需求。
Production balanced	生产已平衡
Supply and demand determine the operating rate.	运行速率由供需决定。
Machine time shared	共用机器运行时间
{0} takes {1}% of this machine's time.	{0}占用此机器 {1}% 的运行时间。
Other recipes on this machine take its time.	此机器的其他配方占用了运行时间。
Add machines to run every recipe at full rate.	增加机器，才能让每个配方都满速运行。
Full capacity	满负荷
Current demand is met.	当前需求已满足。
Required resource	所需资源
Set an input/output rate or pin a machine count.	请设定输入或输出速率，或固定机器数量。
Calculation unavailable.	暂无计算结果。
You must connect this {0}.	请连接此{0}端。
Supply limited	供给受限
Imported	外部输入
At full capacity	满负荷时
Average output	平均产出
Required downstream	下游需求
Demand	需求
Destination	去向
Downstream demand	下游需求
Discarded	已销毁
Transferred	已传递
Delivered	已送达
Upstream supply limits delivery.	上游供给限制了输送量。
Another output limits production.	另一种产物限制了产量。
Demand exceeds available capacity.	需求超出了可用产能。
Consumer: {0}	使用方：{0}
Fixed count	固定数量
Calculated count	计算数量
No production target requires this machine.	没有生产目标需要此机器。
Edit pin	编辑固定数量
{0} supply limits production.	{0}的供给限制了产量。
Saved target	已保存的目标
Consume	消耗
In	流入
Out	流出
Stored	存入
Drawn	取出
Reachable	可达到
Ignored target	已忽略的目标
Input goal	输入目标
Exact output goal	精确输出目标
Edit amount	编辑数量
Your rule	设定规则
Real rate	实际速率
Reached	已达到
Kept	保留
Input rule	输入规则
Output rule	输出规则
Any amount	任意数量
Can't be met	无法满足
Type a rate	输入速率
Step by 1 (Ctrl 10, Shift 100)	每次调整 1（Ctrl 为 10，Shift 为 100）
FULL	满载
CLOGGED	输出堵塞
UNUSED	无需求
LIMITED	受限
a card	一张卡片
nothing wants more	没有更多需求
the line wants {0}	产线需要 {0}
wants {0}	需要 {0}
the line wants more	产线需求更高
short of {0}	缺少{0}
short of an input	缺少输入
{0} has nowhere to go	{0}无处输出
nowhere for {0}	{0}无处输出
an output backs up	输出堵塞
nothing takes {0}	没有设备消耗{0}
nothing takes it	没有设备消耗
the plan holds it back	受到计划限制
held back	受到限制
to keep it running	以维持运行
to keep all {0} running	以维持 {0} 的运行量
{0} of {1} {2}	{0} {1}，{2}
{0} of {1}	{0} {1}
{0} of {1} and {2} more	{0} {1}及另 {2} 种输入
{0} and {1} more	{0}及另 {1} 种输入
{0} inputs	{0} 种输入
Items only	仅物品
Fluids only	仅流体
Grown by crops	作物产出
Made by bees	蜜蜂产出
`.trim().split("\n").map((line) => {
  const [source, ...translation] = line.split("\t");
  return [source, translation.join("\t")];
}));
