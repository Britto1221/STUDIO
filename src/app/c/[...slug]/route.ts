import { NextResponse, type NextRequest } from "next/server";

export async function GET(request: NextRequest, context: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await context.params;
  const target = request.nextUrl.clone();
  target.pathname = "/app";
  target.search = "";
  if (slug[0] === "artifacts" && slug[1]) {
    target.pathname = `/app/artifacts/${encodeURIComponent(slug[1])}`;
  } else if (slug[0] && /^[0-9a-f-]{36}$/i.test(slug[0])) {
    target.searchParams.set("c", slug[0]);
  }
  return NextResponse.redirect(target, 307);
}
