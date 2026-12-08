# 本地数据集工具

使用仓库安装的 Node.js 24。这些工具只准备本地文件，不负责部署、覆盖 NAS 数据或重启服务。
输入和输出路径必须由调用者明确提供，不再依赖原开发机的用户目录或游戏安装位置。

## 在新目录中构建

```bash
node tools/local/build-dataset.mjs \
  --oracle /absolute/path/oracle-export.json \
  --rendered-icons /absolute/path/rendered-icons \
  --output-root ./scratch/rebuild/gtnh \
  --version local-2.9.2 \
  --label 2.9.2
```

`--output-root` 必须不存在。构建在其旁边新建 staging，所有检查成功后才改名为指定输出目录。
失败时保留 staging，并在错误中报告路径；输入导出和原始图标不修改。
已有标准化 JSON 可用 `--dataset <recipes.json[.gz]>` 替代 `--oracle`，但版本字段必须与参数一致。
可选 `--english-metadata <提取后的英文元数据.json>` 传递给 `--oracle` 标准化步骤，补充真实英文名称；
先用 `extract-english-metadata.mjs` 提取。`--dataset` 不接受英文补充参数，因为既有正文不含原始模组校验信息。
默认要求同一模组集合；仅对已经核实的导出工具差异，可逐项声明
`--english-allowed-mod-differences RecEx`（多项用逗号分隔）。它不会绕过 Minecraft 或机器实现校验，
实际差异记入产物来源；不要据此合并不同内容模组的数据。英文工具提示不参与机器计算。

PowerShell 入口使用相同流程：

```powershell
./tools/local/build-dataset3.ps1 `
  -OraclePath 'C:\path\oracle-export.json' `
  -RenderedIconsPath 'C:\path\rendered-icons' `
  -OutputRoot '.\scratch\rebuild\gtnh'
```

流程保留 `runtimeCalculation` 和未知字段。先建立临时索引，修复 rendered 流体透明度，再完整处理
资源、机器映射和分电压图标；最后从唯一正文重建索引、分片与 gzip，验证后生成 manifest。
尚未解析的 `asset:` 图标提示会明确报告并移除该提示，让 UI 使用资源回退；不会伪造纹理。
原始导出仍保留这些提示。不同机器的数学正确性仍需使用对应的游戏导出和算例核验。

## 从主数据包生成个人材质版

主包已经验收、只需要改变物品外观时，使用下面的入口，不重新导入 Oracle 配方：

```bash
node tools/local/create-icon-variant.mjs \
  --baseline-dir ./scratch/rebuilt-bilingual-verified/gtnh/local-2.9.2 \
  --baseline-icons /data/original/GTNH-Calc-Oracle-Rendered-Icons \
  --rendered-icons /data/personal/GTNH-Calc-Oracle-Rendered-Icons \
  --output-root ./scratch/personal-texture-v1/gtnh \
  --version local-2.9.2-personal-v1
```

两个图标目录都必须保留 `icon-map.json`；`--baseline-icons` 必须是生成主包的原始导出。
工具按完整 stack key（包括 NBT）匹配，核对主包图片与原始图片字节相同后，才使用个人材质。
不读取个人导出的配方，也不重新生成搜索索引。仅更新物品及机器物品的 `iconPath`、
对应的 `dominantColor`，以及独立版本所需的根版本字段、图片和分片路径前缀。
流体、要素及其他图片保留主包字节和颜色，配方 ID、顺序、计算字段、双语名称与搜索排序均不改变。

个人图标原始 PNG 字节保持不变，用内容散列命名；缺失、空白或缺失材质占位图保留主包图标并报告。
同一主包图片匹配到不同的个人图片时失败，不能猜选。输出目录必须不存在，不能位于输入目录内。
全部正文、三个索引及每个分片逐项核对非图像字段，完成图标和分片校验后才将 staging 改名；
失败保留 staging，输入和主包均不改写。

结果包含独立 manifest、版本目录和 `icon-variant-report.json`。报告记录替换数量和保留主图标的条目。
可用下文 `pack-dataset.mjs` 打包，归档只含 manifest 和版本数据；报告单独保留。
个人版也可作为下列增量图包的输入。更换材质后用新的输出目录重新生成个人版。

## 生成 Modernity 增量图包

用验收过的主包和同源个人版生成图包，供网页设置切换或离线镜像打包：

```bash
node tools/local/build-texture-pack.mjs \
  --baseline-dir scratch/rebuilt-bilingual-verified/gtnh/local-2.9.2 \
  --variant-dir scratch/personal-texture-v1/gtnh/local-2.9.2-personal-v1 \
  --output-root scratch/texture-packs-unified
```

输出目录的父目录必须已存在，输出本身必须在两个数据根之外且尚不存在。
工具核对两个输入的 manifest 校验值，逐项比对正文和索引，再校验新增 PNG。
只有通过验证后才生成正式输出，主包和个人版输入都保持只读。图包含独立清单、版本化映射、
旧图纸兼容索引和去重后的替换 PNG。旧图纸索引按原有精确物品身份与 NBT 记录原图，
只有原 PNG 内容与颜色等价时才合并候选。

使用 [Docker 打包工具](../docker/README.md) 的 `--texture-pack scratch/texture-packs-unified`
将图包与主数据一并封入镜像。网页代码更新后可以复用原图包。主数据校验值改变时需要重新生成并验证图包。

## 格式转换与旧入口

```bash
node tools/local/reformat-dataset.mjs input.json output.json.gz
```

支持 UTF-8 JSON、BOM、gzip、紧凑或缩进格式。非法 UTF-8、无效 JSON 和不完整 gzip 均失败，
不会用替换字符伪装成功。旧 `reformat-strip.mjs` 命令保留兼容，但现在只转换格式，**不再剥离字段**。
转换逐项处理；需要完整对象的标准化和索引步骤仍须足够内存，并非整个流水线都有固定内存上限。

## 检查与修图

```bash
node tools/local/validate-dataset.mjs ./scratch/rebuild/gtnh/local-2.9.2
node tools/local/fix-deep.cjs ./scratch/offline-copy/gtnh/local-2.9.2
```

检查正文和分片的一致性、连续范围、版本、索引 ID/数量及图标/atlas 文件。
修图应在**离线副本**上执行并保留原件；它根据资源索引更新所有成品、机器映射和分电压图标，
最后刷新该版本 manifest 校验值。无法映射的旧 rendered 引用会移除并报告数量。
旧 `fix-map-icons.cjs` 现在执行相同的完整修复，避免只改一份索引造成产物不一致。

每个文件先写临时文件，输出流完成后再原子替换；整套多文件修复不是事务。
磁盘或权限错误可能留下部分文件已更新的副本，因此不要对正在提供服务的数据集直接运行。
工具拒绝符号链接目标，并在开始改写前解析全部待处理 JSON。

## 验证后打包

```bash
node tools/local/pack-dataset.mjs ./scratch/rebuild/gtnh ./scratch/gtnh-dataset.tar
```

PowerShell 对应 `pack-dataset.ps1 -DatasetRoot <gtnh目录> -ArchivePath <归档路径>`。
打包前检查所有 manifest 版本、正文、索引、分片、图标与校验值，只包含清单引用的版本。
归档必须放在数据集实际根目录之外，父目录必须已存在；父目录符号链接不能绕过此检查。
需要系统 `tar`。验证或 tar 失败保留既有归档，成功后才替换。
不会在用户主目录生成临时 spotcheck 脚本。

回归验证：

```bash
npx vitest run tools/local/dataset-tools.test.mjs tools/dataset-pipeline/scripts/normalize-fluid-icon-alpha.test.mjs tools/dataset-pipeline/scripts/build-resource-index.test.mjs
```
