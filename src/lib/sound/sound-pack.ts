import { BASE_PATH } from "@/lib/base-path";
import { SFX_NAMES, SFX_TAKES } from "./sfx-catalog";

const FORMAT = "gtnh-sound-pack.v1";
const RETRY_MS = 30_000;
const MAX_PACK_BYTES = 4 * 1024 * 1024;
const MAX_TAKE_BASE64 = 256 * 1024;
const keys = SFX_NAMES.flatMap((name) => Array.from({ length: SFX_TAKES }, (_, i) => `${name}:${i + 1}`));
let pack: Record<string, string> | undefined;
let pending: Promise<Record<string, string>> | undefined;
let failedAt = -Infinity;
let failure: unknown;

/** 所有声音共享一次 JSON 请求；失败仅在后续操作且冷却结束后重试。 */
export function loadSoundPack(): Promise<Record<string, string>> {
  if (pack) return Promise.resolve(pack);
  if (pending) return pending;
  if (Date.now() - failedAt < RETRY_MS) return Promise.reject(failure);
  pending = (async () => {
    try {
      const version = process.env.NEXT_PUBLIC_SOUND_PACK_VERSION;
      if (!version || !/^[a-f0-9]{64}$/.test(version)) throw new Error("Missing sound pack content version");
      const response = await fetch(`${BASE_PATH}/api/sounds/${version}/pack.json`);
      if (!response.ok) throw new Error(`Sound pack HTTP ${response.status}`);
      const length = response.headers.get("content-length");
      if (length && Number(length) > MAX_PACK_BYTES) throw new Error("Sound pack exceeds size limit");
      const text = await response.text();
      if (text.length > MAX_PACK_BYTES) throw new Error("Sound pack exceeds size limit");
      const body: unknown = JSON.parse(text);
      if (!body || typeof body !== "object" || !("format" in body) || body.format !== FORMAT ||
          !("version" in body) || body.version !== version || !("sounds" in body) ||
          !body.sounds || typeof body.sounds !== "object" || Array.isArray(body.sounds)) {
        throw new Error("Invalid sound pack format or version");
      }
      const sounds = body.sounds as Record<string, unknown>;
      if (Object.keys(sounds).length !== keys.length || keys.some((key) => {
        const value = sounds[key];
        return typeof value !== "string" || value.length === 0 || value.length > MAX_TAKE_BASE64 ||
          value.length % 4 !== 0 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value);
      })) throw new Error("Invalid sound pack takes");
      pack = sounds as Record<string, string>;
      return pack;
    } catch (error) {
      failedAt = Date.now();
      failure = error;
      console.warn("Unable to load optional board sounds; a later gesture can retry.", error);
      throw error;
    }
  })().finally(() => { pending = undefined; });
  return pending;
}

/** 按需解码单个 take，不创建媒体 URL 或 audio 元素。 */
export async function soundBytes(key: string): Promise<ArrayBuffer> {
  const sounds = await loadSoundPack();
  if (!Object.hasOwn(sounds, key)) throw new Error(`Unknown sound take: ${key}`);
  const binary = atob(sounds[key]);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0)).buffer;
}
