import { BASE_PATH, HOME_PATH, SITE_URL } from "@/lib/base-path";
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = SITE_URL;
  return {
    rules: [
      {
        userAgent: "*",
        // The card route stays crawlable: Twitterbot honours robots.txt, and
        // blocking it would strip the image off every shared plan's unfurl.
        allow: [HOME_PATH, `${BASE_PATH}/api/community/plans/*/card`],
        // JSON endpoints and dataset shards have no place in an index.
        disallow: [`${BASE_PATH}/api/`, `${BASE_PATH}/datasets/`],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
