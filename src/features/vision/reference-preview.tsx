"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import type { Region } from "@/lib/vision/schemas";
import { loadVisionImage } from "./browser";
import type { VisionAsset } from "./session";

export function useVisionAsset(asset?: VisionAsset) {
  const [loaded, setLoaded] = useState<{ id: string; url: string; blob: Blob }>();
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    if (!asset) return;
    let active = true;
    let url: string | undefined;
    void loadVisionImage(asset).then((blob) => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setLoaded({ id: asset.id, url, blob });
    }).catch(() => { if (active) setFailed(asset.id); });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [asset]);
  return { reference: loaded?.id === asset?.id ? loaded : undefined, failed: Boolean(asset && failed === asset.id) };
}

export function ReferencePreview({ asset, url, regions }: {
  asset: VisionAsset;
  url: string;
  regions?: { id: string; region: Region; label: string }[];
}) {
  return (
    <div className="relative inline-block max-w-full overflow-hidden rounded bg-surface align-top">
      <Image src={url} alt={asset.name} unoptimized width={asset.width ?? 640} height={asset.height ?? 480} className="h-auto max-h-[520px] max-w-full w-auto" />
      {regions?.map(({ id, region, label }) => (
        <div key={id} aria-hidden className="absolute border-2 border-danger bg-danger/15" title={label}
          style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.w * 100}%`, height: `${region.h * 100}%` }} />
      ))}
    </div>
  );
}
