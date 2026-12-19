import { BASE_PATH, HOME_PATH } from "@/lib/base-path";
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "GTNH Planner",
    short_name: "GTNH Planner",
    description:
      "GregTech: New Horizons 工厂规划与配方计算器。",
    lang: "zh-CN",
    start_url: HOME_PATH,
    display: "standalone",
    background_color: "#1b1d21",
    theme_color: "#1b1d21",
    icons: [
      { src: `${BASE_PATH}/icon-192.png`, sizes: "192x192", type: "image/png" },
      { src: `${BASE_PATH}/icon-512.png`, sizes: "512x512", type: "image/png" },
      {
        src: `${BASE_PATH}/icon-maskable-512.png`,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
