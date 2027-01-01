import { NextResponse, type NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const target = request.nextUrl.clone();
  target.pathname = "/app";
  return NextResponse.redirect(target);
}
