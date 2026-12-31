import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin/auth";
import { ControlCentre } from "@/components/admin/control-centre";

export const metadata: Metadata = {
  title: "Control Centre · Studio",
  description: "Personal engineering control room for Studio's personality, memory, prompts, providers, and telemetry.",
};

export const dynamic = "force-dynamic";

export default async function AdminControlCentrePage() {
  const { user } = await requireAdminPage();
  return <ControlCentre ownerEmail={user.email ?? "Studio Owner"} />;
}
