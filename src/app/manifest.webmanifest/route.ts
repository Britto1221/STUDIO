import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    name: "Studio",
    short_name: "Studio",
    start_url: "/app",
    display: "standalone",
    background_color: "#f8f6f1",
    theme_color: "#f8f6f1",
  }, { headers: { "Content-Type": "application/manifest+json; charset=utf-8" } });
}
