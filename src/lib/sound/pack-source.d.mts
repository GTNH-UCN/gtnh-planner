/** 原始声音包；base64 解码后与源文件字节相同。 */
export interface SoundPack {
  format: string;
  version: string;
  sounds: Record<string, string>;
}
export function readSoundPack(root: string): SoundPack;
