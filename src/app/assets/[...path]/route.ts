import { NextResponse, type NextRequest } from "next/server";
import { STUDIO_ASSETS } from "@/lib/geometry/studio-asset-catalog";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  if (path.length !== 1 || !/^[a-z0-9-]+\.glb$/i.test(path[0])) {
    return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  }
  const asset = Object.entries(STUDIO_ASSETS).find(([id]) => `${id}.glb` === path[0]);
  if (!asset) return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  return NextResponse.redirect(new URL(asset[1].url, request.url), 307);
}
