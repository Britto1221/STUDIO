import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";

export async function GET() {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await supabaseServer();
  const [{ data: profile }, usageRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name, theme, units, ai_enabled, ai_consent_at, storage_bytes")
      .eq("id", user.id)
      .maybeSingle(),
    supabase.rpc("refresh_storage_usage"),
  ]);

  const storageBytes =
    typeof usageRes.data === "number" ? usageRes.data : Number(profile?.storage_bytes ?? 0);

  return NextResponse.json({
    email: user.email ?? "",
    displayName: profile?.display_name ?? "",
    theme: profile?.theme ?? "system",
    units: profile?.units ?? "metric",
    aiEnabled: profile?.ai_enabled ?? true,
    aiConsentAt: profile?.ai_consent_at ?? null,
    storageBytes,
  });
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { displayName?: string; units?: string; theme?: string; aiEnabled?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const update: Record<string, unknown> = {};
  if (typeof body.displayName === "string") {
    update.display_name = body.displayName.trim().slice(0, 80);
  }
  if (body.units === "metric" || body.units === "imperial") {
    update.units = body.units;
  }
  if (body.theme === "light" || body.theme === "dark" || body.theme === "system") {
    update.theme = body.theme;
  }
  if (typeof body.aiEnabled === "boolean") {
    update.ai_enabled = body.aiEnabled;
    if (body.aiEnabled) {
      update.ai_consent_at = new Date().toISOString();
    }
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: "No valid settings provided" }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const { error } = await supabase.from("profiles").update(update).eq("id", user.id);
  if (error) {
    return NextResponse.json({ error: "Failed to save settings" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
