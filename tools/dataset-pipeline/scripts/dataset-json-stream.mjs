import { createReadStream, createWriteStream } from "node:fs";
import { lstat, rename, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";

// 分块解码并逐个值解析，避免大数据集超过单个 JavaScript 字符串上限。
class JsonReader {
  constructor(input) {
    this.iterator = input[Symbol.asyncIterator]();
    this.chunk = "";
    this.offset = 0;
  }

  async peek() {
    while (this.offset === this.chunk.length) {
      const next = await this.iterator.next();
      if (next.done) return "";
      this.chunk = next.value;
      this.offset = 0;
    }
    return this.chunk[this.offset];
  }

  async whitespace() {
    while (true) {
      const character = await this.peek();
      if (!character) return;
      while (this.offset < this.chunk.length && /[\t\r\n ]/.test(this.chunk[this.offset]))
        this.offset++;
      if (this.offset < this.chunk.length) return;
    }
  }

  async expect(character) {
    await this.whitespace();
    if ((await this.peek()) !== character)
      throw new SyntaxError(`Expected ${character} in dataset JSON.`);
    this.offset++;
  }

  async string() {
    await this.expect('"');
    const parts = ['"'];
    let escaped = false;
    while (await this.peek()) {
      const start = this.offset;
      while (this.offset < this.chunk.length) {
        const character = this.chunk[this.offset++];
        if (escaped) {
          escaped = false;
          continue;
        }
        if (character === "\\") {
          escaped = true;
          continue;
        }
        if (character === '"') {
          parts.push(this.chunk.slice(start, this.offset));
          return JSON.parse(parts.join(""));
        }
      }
      parts.push(this.chunk.slice(start, this.offset));
    }
    throw new SyntaxError("Unexpected EOF in JSON string.");
  }

  async value() {
    await this.whitespace();
    const character = await this.peek();
    if (character !== "{" && character !== "[") return this.slowValue();
    const parts = [];
    let length = 0;
    let depth = 0;
    let quoted = false;
    let escaped = false;
    while (await this.peek()) {
      const start = this.offset;
      while (this.offset < this.chunk.length) {
        const current = this.chunk[this.offset++];
        if (quoted) {
          if (escaped) escaped = false;
          else if (current === "\\") escaped = true;
          else if (current === '"') quoted = false;
        } else if (current === '"') quoted = true;
        else if (current === "{" || current === "[") depth++;
        else if (current === "}" || current === "]") {
          depth--;
          if (depth === 0) {
            parts.push(this.chunk.slice(start, this.offset));
            return JSON.parse(parts.join(""));
          }
        }
      }
      const part = this.chunk.slice(start, this.offset);
      parts.push(part);
      length += part.length;
      if (length >= 4 * 1024 * 1024) {
        // 大 domain/数组继续递归拆分，普通配方直接交给原生 JSON.parse。
        this.chunk = parts.join("") + this.chunk.slice(this.offset);
        this.offset = 0;
        return this.slowValue();
      }
    }
    throw new SyntaxError("Unexpected EOF in JSON value.");
  }

  async slowValue() {
    await this.whitespace();
    const character = await this.peek();
    if (character === '"') return this.string();
    if (character === "{" || character === "[") {
      this.offset++;
      const object = character === "{";
      const result = object ? {} : [];
      const close = object ? "}" : "]";
      await this.whitespace();
      if ((await this.peek()) === close) {
        this.offset++;
        return result;
      }
      while (true) {
        if (object) {
          const key = await this.string();
          await this.expect(":");
          Object.defineProperty(result, key, {
            value: await this.value(),
            enumerable: true,
            writable: true,
            configurable: true,
          });
        } else result.push(await this.value());
        await this.whitespace();
        if ((await this.peek()) === close) {
          this.offset++;
          return result;
        }
        await this.expect(",");
      }
    }
    const parts = [];
    while (await this.peek()) {
      const start = this.offset;
      while (this.offset < this.chunk.length && !/[\s,\]}]/u.test(this.chunk[this.offset]))
        this.offset++;
      parts.push(this.chunk.slice(start, this.offset));
      if (this.offset < this.chunk.length) break;
    }
    return JSON.parse(parts.join(""));
  }
}

/** 逐项读取根对象；容器值不拼接成整份 JSON 字符串。 */
export async function* datasetEntries(filePath, { highWaterMark = 64 * 1024 } = {}) {
  const source = createReadStream(filePath, { highWaterMark });
  const decoded = filePath.endsWith(".gz") ? createGunzip() : source;
  const completion = decoded === source ? undefined : pipeline(source, decoded);
  // pipeline 的错误由迭代器和最终 await 处理，避免异步拒绝无人接收。
  completion?.catch(() => {});
  const text = (async function* () {
    const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    for await (const chunk of decoded) {
      const part = decoder.decode(chunk, { stream: true });
      if (part) yield part;
    }
    const tail = decoder.decode();
    if (tail) yield tail;
  })();
  const reader = new JsonReader(text);
  try {
    await reader.whitespace();
    if ((await reader.peek()) === "\uFEFF") reader.offset++;
    await reader.expect("{");
    await reader.whitespace();
    if ((await reader.peek()) !== "}") {
      while (true) {
        const key = await reader.string();
        await reader.expect(":");
        await reader.whitespace();
        const character = await reader.peek();
        const kind = character === "[" ? "array" : character === "{" ? "object" : "scalar";
        yield { type: "start", key, kind };
        if (kind === "scalar") yield { type: "value", key, kind, value: await reader.value() };
        else {
          reader.offset++;
          const close = kind === "array" ? "]" : "}";
          await reader.whitespace();
          if ((await reader.peek()) !== close) {
            while (true) {
              let entryKey;
              if (kind === "object") {
                entryKey = await reader.string();
                await reader.expect(":");
              }
              yield { type: "value", key, kind, entryKey, value: await reader.value() };
              await reader.whitespace();
              if ((await reader.peek()) === close) break;
              await reader.expect(",");
            }
          }
          await reader.expect(close);
        }
        yield { type: "end", key, kind };
        await reader.whitespace();
        if ((await reader.peek()) === "}") break;
        await reader.expect(",");
      }
    }
    await reader.expect("}");
    await reader.whitespace();
    if (await reader.peek()) throw new SyntaxError("Trailing content after dataset JSON.");
    if (completion) await completion;
  } finally {
    source.destroy();
    decoded.destroy();
    if (completion) await completion.catch(() => {});
  }
}

export async function readDatasetJson(filePath) {
  const result = {};
  for await (const entry of datasetEntries(filePath)) {
    if (entry.type === "start" && entry.kind !== "scalar") {
      Object.defineProperty(result, entry.key, {
        value: entry.kind === "array" ? [] : {},
        enumerable: true,
        configurable: true,
        writable: true,
      });
    } else if (entry.type === "value") {
      if (entry.kind === "array") result[entry.key].push(entry.value);
      else if (entry.kind === "object")
        Object.defineProperty(result[entry.key], entry.entryKey, {
          value: entry.value,
          enumerable: true,
          configurable: true,
          writable: true,
        });
      else
        Object.defineProperty(result, entry.key, {
          value: entry.value,
          enumerable: true,
          configurable: true,
          writable: true,
        });
    }
  }
  return result;
}

/** 完成输出及错误检查后再替换目标；任何失败均保留原文件。 */
export async function writeAtomic(filePath, chunks) {
  try {
    if ((await lstat(filePath)).isSymbolicLink())
      throw new Error(`Refusing symbolic link: ${filePath}`);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const temporary = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${randomUUID()}.tmp`,
  );
  try {
    const streams = [Readable.from(chunks)];
    if (filePath.endsWith(".gz")) streams.push(createGzip({ level: 6 }));
    streams.push(createWriteStream(temporary, { flags: "wx" }));
    await pipeline(...streams);
    await rename(temporary, filePath);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function rewriteDatasetJson(
  inputPath,
  outputPath,
  transform = (value) => value,
  options,
) {
  async function* chunks() {
    yield "{\n";
    let first = true;
    let firstEntry = true;
    for await (const entry of datasetEntries(inputPath, options)) {
      if (entry.type === "start") {
        yield `${first ? "" : ",\n"}  ${JSON.stringify(entry.key)}: `;
        first = false;
        firstEntry = true;
        if (entry.kind !== "scalar") yield entry.kind === "array" ? "[" : "{";
      } else if (entry.type === "value") {
        const value = await transform(entry.value, entry);
        if (entry.kind !== "scalar") {
          yield `${firstEntry ? "\n" : ",\n"}    ${entry.kind === "object" ? `${JSON.stringify(entry.entryKey)}: ` : ""}`;
          firstEntry = false;
        }
        yield JSON.stringify(value);
      } else if (entry.kind !== "scalar")
        yield `${firstEntry ? "" : "\n  "}${entry.kind === "array" ? "]" : "}"}`;
    }
    yield "\n}\n";
  }
  await writeAtomic(outputPath, chunks());
}
