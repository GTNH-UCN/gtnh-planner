// 旧命令入口统一修复全部产物和分电压图标，最后刷新 manifest。
const directory = process.argv[2];
if (!directory) throw new Error("Usage: node fix-map-icons.cjs <dataset-version-directory>");
import("./dataset-artifacts.mjs")
  .then(({ repairDatasetIcons }) => repairDatasetIcons(directory))
  .then((result) => console.log(JSON.stringify(result)))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
