import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function RetiredSettingsPage() {
  await requireUser();
  redirect("/app");
}
