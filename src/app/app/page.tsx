import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Studio" };
export const dynamic = "force-dynamic";

/**
 * LibreChat-native entry point: authenticates the user via Studio's Supabase guard
 * and hands the entire full-screen viewport directly to the official MIT-licensed
 * LibreChat v0.9.0 SPA at `/librechat-app/` (zero outer Studio shell, zero iframe).
 *
 * All intelligence, routing, providers, tools, memory, context, and persistence run
 * behind `/api/librechat-fe/**` via the `/librechat-app/api/:path*` rewrite.
 */
export default async function StudioAppPage() {
  await requireUser();
  redirect("/librechat-app/");
}
