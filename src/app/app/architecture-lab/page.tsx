import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { PascalLab } from "@/features/architecture-lab/pascal-lab";

export const metadata: Metadata = { title: "Architecture lab" };

// Development-only lab for the Pascal viewer. Refused in production.
export default async function ArchitectureLabPage() {
  if (process.env.NODE_ENV === "production") notFound();
  await requireUser();
  return <PascalLab />;
}
