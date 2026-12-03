import type { Metadata } from "next";
import { Download } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { AiSection, DeleteSection, PasswordForm, ProfileForm, ThemePicker } from "@/features/settings/settings-forms";
import { Button } from "@/components/ui/button";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/misc";
import { formatBytes } from "@/lib/utils";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { supabase, user } = await requireUser();
  const [{ data: profile }, usage] = await Promise.all([
    supabase.from("profiles").select("display_name,theme,units,ai_enabled,ai_consent_at,storage_bytes").eq("id", user.id).maybeSingle(),
    supabase.rpc("refresh_storage_usage"),
  ]);
  const bytes = typeof usage.data === "number" ? usage.data : Number(profile?.storage_bytes ?? 0);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader title="Settings" description={user.email ? `Signed in as ${user.email}.` : undefined} />
      <div className="flex flex-col gap-6">
        <Panel>
          <PanelHeader title="Profile" />
          <ProfileForm displayName={profile?.display_name ?? ""} units={profile?.units ?? "metric"} />
        </Panel>

        <Panel>
          <PanelHeader title="Appearance" />
          <div className="flex flex-col gap-3 px-4 py-4">
            <p className="text-sm text-ink-muted">System follows your device. The choice applies immediately.</p>
            <ThemePicker theme={profile?.theme ?? "system"} />
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="AI processing" />
          <AiSection enabled={profile?.ai_enabled ?? false} consentAt={profile?.ai_consent_at ?? null} />
        </Panel>

        <Panel>
          <PanelHeader title="Your data" />
          <div className="flex flex-col divide-y divide-line">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
              <div>
                <p className="text-sm font-medium text-ink">Storage used</p>
                <p className="text-sm text-ink-muted">Uploaded files and Vision images.</p>
              </div>
              <p className="num text-lg text-ink">{formatBytes(bytes)}</p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
              <div>
                <p className="text-sm font-medium text-ink">Export</p>
                <p className="text-sm text-ink-muted">A JSON file with every record you own, plus the list of your stored files.</p>
              </div>
              <Button asChild><a href="/api/account/export" download><Download /> Download export</a></Button>
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Password" />
          <PasswordForm />
        </Panel>

        <Panel className="border-danger/30">
          <PanelHeader title="Delete all my data" />
          <DeleteSection />
        </Panel>
      </div>
    </div>
  );
}
