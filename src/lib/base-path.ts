// Next 仅为框架路由和构建产物补前缀。浏览器自行发出的请求也要留在当前站点下。
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const HOME_PATH = BASE_PATH || "/";
export const SITE_ORIGIN = process.env.NEXT_PUBLIC_SITE_URL ?? "https://gtnhplanner.com";
export const SITE_URL = SITE_ORIGIN + BASE_PATH;

// 数据集、图纸和材质映射持久化的是原始路径，仅在显示时转换。
export function textureUrl(path: string): string {
  return path.startsWith("/datasets/") || path.startsWith("/nei/") ? BASE_PATH + path : path;
}
