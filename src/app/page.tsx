import { BASE_PATH, HOME_PATH, PORTAL_MODE } from "@/lib/base-path";
import type { Metadata } from "next";
import { FactoryPlannerApp } from "@/components/FactoryPlannerApp";
import { describePlanRow, getPublicPlanRow } from "@/lib/server/plan-preview";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * A shared link unfurls as the plan it carries: its name, the author's words
 * (or the plan's numbers), and a card drawn from its inputs and outputs -
 * instead of the site's one generic face. Any other visit, and any plan a
 * crawler may not see, falls through to the layout's metadata untouched.
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  // 内部链接由登录后的客户端加载，页面元数据不导出成员发布的内容。
  if (PORTAL_MODE) return {};
  const params = await searchParams;
  const planId = typeof params.plan === "string" ? params.plan : undefined;
  const row = planId ? await getPublicPlanRow(planId) : undefined;
  if (!row) {
    return {};
  }

  const description = describePlanRow(row);
  const planUrl = `${HOME_PATH}?plan=${encodeURIComponent(row.id)}`;
  const image = {
    url: `${BASE_PATH}/api/community/plans/${encodeURIComponent(row.id)}/card`,
    width: 1200,
    height: 630,
    alt: `${row.name} on GTNH Planner`,
  };

  return {
    title: `${row.name} | GTNH Planner`,
    description,
    alternates: { canonical: planUrl },
    openGraph: {
      title: row.name,
      description,
      siteName: "GTNH Planner",
      type: "website",
      url: planUrl,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: row.name,
      description,
      images: [image.url],
    },
  };
}

export default function Home() {
  return (
    <>
      <FactoryPlannerApp />
      {/* The one paragraph a JS-less visitor (or crawler) gets. Renders
          nothing at all when the app itself is going to. */}
      <noscript>
        <h1>GTNH Planner</h1>
        <p>
          免费的 GregTech: New Horizons 工厂规划与配方计算工具。使用 GTNH 2.9
          完整配方数据，在交互式流程图上规划生产链、平衡机器比例、计算电力与吞吐量，
          并与社区分享计划。规划器需要启用 JavaScript。
        </p>
      </noscript>
    </>
  );
}
