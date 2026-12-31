import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function RetiredCreationsPage() {
  await requireUser();
  redirect("/app");
}
