"use client";

import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import type { PreparedAsset } from "@/lib/image-processing/structural";

export const REFERENCE_LABELS: Record<PreparedAsset["role"], string> = {
  sketch_clean: "Cleaned sketch",
  cleaned: "Cleaned reference",
  line_art: "Line-art reference",
  edge_map: "Edge map",
  straight_lines: "Straight-line reference",
  annotated: "Annotated reference",
  constraint_map: "Geometry overlay",
  mask_editable: "Editable-region mask",
  mask_protected: "Protected-region mask",
  depth_map: "Relative depth map",
  styled_plan: "Styled plan",
};

export function PreparedAssetCard({ asset }: { asset: PreparedAsset }) {
  const [preview, setPreview] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    const url = URL.createObjectURL(asset.blob);
    queueMicrotask(() => setPreview({ blob: asset.blob, url }));
    return () => URL.revokeObjectURL(url);
  }, [asset.blob]);
  if (preview?.blob !== asset.blob) return null;
  return (
    <figure className="space-y-2 rounded-md border border-line bg-raised p-2">
      {/* Locally generated Blob URLs are rendered directly. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={preview.url} alt={REFERENCE_LABELS[asset.role]} width={asset.width} height={asset.height}
        className="aspect-video w-full rounded-sm bg-surface object-contain" />
      <figcaption>
        <a href={preview.url} download={`studio-${asset.role.replaceAll("_", "-")}.png`}
          className={buttonVariants({ size: "sm", variant: "secondary" })}>
          Download {REFERENCE_LABELS[asset.role].toLowerCase()}
        </a>
      </figcaption>
    </figure>
  );
}
