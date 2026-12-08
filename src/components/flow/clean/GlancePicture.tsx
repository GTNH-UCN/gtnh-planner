"use client";

import { useTextureIconPath } from "@/lib/textures/texture-pack";
import { glanceFace, type GlanceBar } from "./glance";

/** 缩略图材质就绪时只刷新这一层，避免重绘整个卡片。 */
export function GlancePicture({ art, staticImage, bar, count, name, visible = true }: {
  art?: string;
  staticImage?: string;
  bar?: GlanceBar;
  count: string;
  name?: string;
  visible?: boolean;
}) {
  const source = useTextureIconPath(art, visible);
  const face = glanceFace(staticImage ?? (source ? `url(${source})` : undefined), bar);
  return (
    <div
      className="cc-glance"
      data-node-detail="glance"
      data-count={count}
      data-name={name}
      data-bar={face["data-bar"]}
      data-tone={face["data-tone"]}
      data-texture-source={art}
      aria-hidden
      style={face.style}
    >
      {face.text}
    </div>
  );
}
