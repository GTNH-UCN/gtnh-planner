import { writeAtomic } from "./dataset-json-stream.mjs";

export async function writeDatasetJson(filePath, dataset) {
  function* chunks() {
    yield "{\n";
    let first = true;
    for (const [key, value] of Object.entries(dataset)) {
      if (value === undefined) continue;
      yield `${first ? "" : ",\n"}  ${JSON.stringify(key)}: `;
      first = false;
      if (Array.isArray(value)) {
        yield "[";
        for (let index = 0; index < value.length; index++)
          yield `${index ? ",\n" : "\n"}    ${JSON.stringify(value[index])}`;
        yield value.length ? "\n  ]" : "]";
      } else if (value && typeof value === "object" && Object.keys(value).length > 32) {
        yield "{";
        let firstEntry = true;
        for (const [entryKey, entryValue] of Object.entries(value)) {
          yield `${firstEntry ? "\n" : ",\n"}    ${JSON.stringify(entryKey)}: ${JSON.stringify(entryValue)}`;
          firstEntry = false;
        }
        yield "\n  }";
      } else yield JSON.stringify(value);
    }
    yield "\n}\n";
  }
  await writeAtomic(filePath, chunks());
}
