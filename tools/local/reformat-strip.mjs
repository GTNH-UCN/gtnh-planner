// Stream-convert a compact single-line dataset JSON into writeDatasetJson
// line format, dropping the per-recipe "runtimeCalculation" key (recipes array only).
// Usage: node reformat-strip.mjs <in.json> <out.json>
import fs from "node:fs";
import { once } from "node:events";

const [inPath, outPath] = process.argv.slice(2);
if (!inPath || !outPath) throw new Error("usage: reformat-strip.mjs <in> <out>");

const out = fs.createWriteStream(outPath, { encoding: "utf8" });
async function write(s) {
  if (!out.write(s)) await once(out, "drain");
}

// Character stream over the input file.
const rs = fs.createReadStream(inPath, { highWaterMark: 1 << 20 });
let buf = "";
let bufPos = 0; // absolute index of buf[0]
let idx = 0; // absolute read position
let eof = false;
const iter = rs[Symbol.asyncIterator]();
async function fill() {
  if (eof) return false;
  const { value, done } = await iter.next();
  if (done) { eof = true; return false; }
  if (idx > bufPos) { buf = buf.slice(idx - bufPos); bufPos = idx; }
  buf += value.toString("utf8");
  return true;
}
async function peek() {
  while (idx - bufPos >= buf.length) { if (!(await fill())) return ""; }
  return buf[idx - bufPos];
}
async function next() { const c = await peek(); idx++; return c; }
async function skipWs() { let c; while ((c = await peek()) === " " || c === "\n" || c === "\r" || c === "\t") idx++; }

// Read a JSON string starting at the opening quote; returns raw text incl quotes.
async function readStringRaw() {
  let raw = await next(); // opening "
  while (true) {
    const c = await next();
    if (c === "") throw new Error("eof in string");
    raw += c;
    if (c === "\\") { raw += await next(); continue; }
    if (c === '"') return raw;
  }
}

// Capture a complete JSON value as raw text (balanced, string-aware).
async function readValueRaw() {
  await skipWs();
  const c = await peek();
  if (c === '"') return await readStringRaw();
  if (c === "{" || c === "[") {
    let raw = "", depth = 0;
    while (true) {
      const ch = await next();
      if (ch === "") throw new Error("eof in value");
      raw += ch;
      if (ch === '"') {
        // consume rest of string
        while (true) {
          const s = await next();
          if (s === "") throw new Error("eof in string");
          raw += s;
          if (s === "\\") { raw += await next(); continue; }
          if (s === '"') break;
        }
        continue;
      }
      if (ch === "{" || ch === "[") depth++;
      else if (ch === "}" || ch === "]") { depth--; if (depth === 0) return raw; }
    }
  }
  // scalar: read until , } ] or whitespace
  let raw = "";
  while (true) {
    const ch = await peek();
    if (ch === "" || ch === "," || ch === "}" || ch === "]" || ch === " " || ch === "\n" || ch === "\r" || ch === "\t") return raw;
    raw += await next();
  }
}

// Excise a top-level (depth-1 within the object) "runtimeCalculation": value from a
// raw object text. Returns the object text without that property.
function stripRuntimeCalc(rawObj) {
  const marker = '"runtimeCalculation"';
  let i = 0, depth = 0, inStr = false;
  while (i < rawObj.length) {
    const c = rawObj[i];
    if (inStr) {
      if (c === "\\") { i += 2; continue; }
      if (c === '"') inStr = false;
      i++; continue;
    }
    if (c === '"') {
      if (depth === 1 && rawObj.startsWith(marker, i)) {
        // find colon
        let j = i + marker.length;
        while (rawObj[j] === " " || rawObj[j] === ":") j++;
        // value span [j, k)
        let k = j, d = 0, s2 = false;
        while (k < rawObj.length) {
          const ch = rawObj[k];
          if (s2) { if (ch === "\\") { k += 2; continue; } if (ch === '"') s2 = false; k++; continue; }
          if (ch === '"') { s2 = true; k++; continue; }
          if (ch === "{" || ch === "[") d++;
          else if (ch === "}" || ch === "]") { if (d === 0) break; d--; if (d === 0) { k++; break; } }
          else if (ch === "," && d === 0) break;
          k++;
        }
        // remove property plus one adjacent comma (skip whitespace)
        let start = i, end = k;
        let e = end;
        while (rawObj[e] === " " || rawObj[e] === "\n") e++;
        if (rawObj[e] === ",") { end = e + 1; }
        else {
          let s = start - 1;
          while (rawObj[s] === " " || rawObj[s] === "\n") s--;
          if (rawObj[s] === ",") start = s;
        }
        return rawObj.slice(0, start) + rawObj.slice(end);
      }
      inStr = true; i++; continue;
    }
    if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") depth--;
    i++;
  }
  return rawObj;
}

await skipWs();
if ((await next()) !== "{") throw new Error("expected top-level object");
await write("{\n");
let first = true;
while (true) {
  await skipWs();
  if ((await peek()) === "}") { await next(); break; }
  if (!first) { if ((await next()) !== ",") throw new Error("expected ,"); await skipWs(); }
  const keyRaw = await readStringRaw();
  const key = JSON.parse(keyRaw);
  await skipWs();
  if ((await next()) !== ":") throw new Error("expected :");
  await skipWs();
  const lead = await peek();
  await write(`${first ? "" : ",\n"}  ${keyRaw}: `);
  first = false;
  if (lead === "[") {
    await next(); // [
    await write("[");
    let elFirst = true;
    while (true) {
      await skipWs();
      if ((await peek()) === "]") { await next(); break; }
      if (!elFirst) { if ((await next()) !== ",") throw new Error("expected , in array"); }
      let el = await readValueRaw();
      if (key === "recipes") el = stripRuntimeCalc(el);
      await write(`${elFirst ? "\n" : ",\n"}    ${el}`);
      elFirst = false;
    }
    await write(elFirst ? "]" : "\n  ]");
  } else if (lead === "{") {
    // Mirror writeDatasetJson: objects with >32 keys are streamed one entry
    // per line; smaller objects are written compact.
    await next(); // {
    const entries = [];
    let streamed = false;
    await write("{");
    while (true) {
      await skipWs();
      if ((await peek()) === "}") { await next(); break; }
      if (entries.length > 0 || streamed) { if ((await next()) !== ",") throw new Error("expected , in object"); await skipWs(); }
      const ek = await readStringRaw();
      await skipWs();
      if ((await next()) !== ":") throw new Error("expected : in object");
      const ev = await readValueRaw();
      const entry = `${ek}: ${ev}`;
      if (!streamed && entries.length < 33) { entries.push(entry); continue; }
      if (!streamed) {
        // 34th entry arrived: switch to streamed layout, flush buffer.
        streamed = true;
        for (let n = 0; n < entries.length; n++) await write(`${n === 0 ? "\n" : ",\n"}    ${entries[n]}`);
        entries.length = 0;
      }
      await write(`,\n    ${entry}`);
    }
    if (!streamed) {
      if (entries.length === 0) await write("}");
      else if (entries.length > 32) await write("\n  }");
      else {
        // compact: rewrite from the opening brace we already emitted
        // (entries were buffered, nothing written yet after "{")
        for (let n = 0; n < entries.length; n++) await write(`${n === 0 ? "" : ","}${entries[n]}`);
        await write("}");
      }
    } else {
      await write("\n  }");
    }
  } else {
    await write(await readValueRaw());
  }
}
await write("\n}\n");
out.end();
await once(out, "finish");
console.log("done");
