import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { readSoundPack } from "./pack-source.mjs";
import { SFX_NAMES, SFX_TAKES, sfxUrl } from "./sfx-catalog";

it("160 个 take 的封装解码后逐字节等于原始 OGG", () => {
  const pack = readSoundPack(path.join(process.cwd(), "public/sounds"));
  expect(Object.keys(pack.sounds)).toHaveLength(SFX_NAMES.length * SFX_TAKES);
  for (const name of SFX_NAMES) for (let take = 1; take <= SFX_TAKES; take++) {
    expect(Buffer.from(pack.sounds[`${name}:${take}`], "base64")).toEqual(
      readFileSync(path.join(process.cwd(), "public", sfxUrl(name, take))),
    );
  }
});

it("同内容版本稳定，同大小的字节变化也会更新版本", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "gtnh-sound-pack-test-"));
  try {
    mkdirSync(path.join(root, "ui"));
    const file = path.join(root, "ui/click1.ogg");
    writeFileSync(file, "take-one");
    const first = readSoundPack(root).version;
    expect(readSoundPack(root).version).toBe(first);
    writeFileSync(file, "take-two");
    expect(readSoundPack(root).version).not.toBe(first);
  } finally { rmSync(root, { recursive: true }); }
});
