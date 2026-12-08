"use client";
import { resourceName } from "@/lib/i18n";
import { markTextureImageFailed, useTextureIconPath } from "@/lib/textures/texture-pack";

import { ResourceIcon } from "@/components/nei/ResourceIcon";

/**
 * An item or block picture at a hard size, zoomed INTO the sprite: the rendered sprites are 256 px canvases whose
 * block fills only the middle ~45%, so the image is drawn at 220% of its window and the margin cropped away.
 */
export function ArtBox({
  src,
  atlas,
  size = 20,
  alt = "",
}: {
  src?: string;
  atlas?: { id: string; displayName?: string; iconAtlas?: unknown; dominantColor?: string };
  size?: number;
  alt?: string;
}) {
  const icon = useTextureIconPath(src);
  return (
    <span className="cm-icon" style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", width: size, height: size }}>
      {icon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={icon}
          data-texture-source={src}
          onError={() => markTextureImageFailed(icon)}
          alt={alt}
          draggable={false}
          className="minecraft-pixel-art"
          style={{ width: "220%", height: "220%", maxWidth: "none", flex: "none", objectFit: "contain" }}
        />
      ) : atlas ? (
        <ResourceIcon
          resource={{ kind: "item", amount: 1, displayName: resourceName(atlas), ...(atlas as object) } as never}
          bare
          tooltip={false}
          showAmount={false}
          showConsumedState={false}
          iconPixelSize={size * 2.2}
        />
      ) : null}
    </span>
  );
}
