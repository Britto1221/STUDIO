import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Studio" };
export const dynamic = "force-dynamic";

/**
 * LibreChat-native entry point: `/app/layout.tsx` enforces Studio's Supabase auth guard,
 * so this route hands the viewport directly to `/librechat-app/` without a redundant check.
 */
export default function StudioAppPage() {
  redirect("/librechat-app/");
}
