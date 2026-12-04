import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

/** 原始 OGG 字节仅作 base64 封装；文件名与内容共同决定不可变 URL。 */
export function readSoundPack(root) {
  const format = "gtnh-sound-pack.v1";
  const hash = createHash("sha256").update(format);
  const sounds = {};
  const files = readdirSync(root, { recursive: true }).filter((file) => file.endsWith(".ogg")).sort();
  for (const file of files) {
    const relative = file.split(path.sep).join("/");
    const match = /^([a-z]+)\/([a-z_]+)([1-5])\.ogg$/.exec(relative);
    if (!match) throw new Error(`Unexpected sound file: ${relative}`);
    const bytes = readFileSync(path.join(root, file));
    hash.update(relative).update("\0").update(createHash("sha256").update(bytes).digest());
    sounds[`${match[1]}.${match[2]}:${match[3]}`] = bytes.toString("base64");
  }
  return { format, version: hash.digest("hex"), sounds };
}
