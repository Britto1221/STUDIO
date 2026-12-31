import { NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionToken,
  isAdminEnvConfigured,
  verifyAdminCredentials,
} from "@/lib/admin/auth";
import { recordAdminAudit } from "@/lib/admin/audit-log";

export async function POST(request: Request) {
  if (!isAdminEnvConfigured()) {
    return NextResponse.json(
      { error: "Admin auth is not configured. Set STUDIO_ADMIN_EMAIL and STUDIO_ADMIN_PASSWORD." },
      { status: 503 },
    );
  }

  let body: { email?: string; password?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const email = (body.email ?? "").trim();
  const password = body.password ?? "";
  if (!email || !password) {
    return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
  }

  if (!verifyAdminCredentials(email, password)) {
    return NextResponse.json({ error: "Invalid admin credentials." }, { status: 401 });
  }

  const token = createAdminSessionToken(email);
  if (!token) {
    return NextResponse.json({ error: "Could not issue admin session." }, { status: 500 });
  }

  recordAdminAudit({
    actor: email.toLowerCase(),
    action: "admin.login",
    target: "/admin",
    summary: "Authenticated via environment-configured admin credentials.",
  });

  const res = NextResponse.json({ ok: true, email: email.toLowerCase() });
  res.cookies.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 12 * 60 * 60,
  });
  return res;
}
