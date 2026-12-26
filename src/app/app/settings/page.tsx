import type { Metadata } from "next";
import Link from "next/link";
import { Download, LogOut } from "lucide-react";
import { signOut } from "@/features/auth/actions";
import { requireUser } from "@/lib/supabase/server";
import { AiSection, DeleteSection, PasswordForm, ProfileForm, ThemePicker } from "@/features/settings/settings-forms";
import { ClaudeConfigPanel } from "@/components/ai/claude-config-controls";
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
      <PageHeader title="Settings" />
      <div className="flex flex-col gap-6">
        <Panel>
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">Account</p>
              <p className="truncate text-sm text-ink-muted">{user.email ?? "Signed in"}</p>
            </div>
            <form action={signOut}><Button type="submit"><LogOut /> Sign out</Button></form>
          </div>
        </Panel>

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
          <div className="px-4 pb-4">
            <ClaudeConfigPanel />
          </div>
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

        <Panel>
          <PanelHeader title="About, Legal & Third-Party Notices" />
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
            <p className="text-sm text-ink-muted">
              Open-source library attributions, engineering limits, privacy disclosure, and terms of use.
            </p>
            <div className="flex flex-wrap gap-3 text-sm font-medium">
              <Link href="/about" className="text-accent hover:underline">About &amp; licenses</Link>
              <Link href="/privacy" className="text-accent hover:underline">Privacy</Link>
              <Link href="/terms" className="text-accent hover:underline">Terms</Link>
            </div>
          </div>
        </Panel>

        <Panel className="border-danger/30">
          <PanelHeader title="Delete all my data" />
          <DeleteSection />
        </Panel>
      </div>
    </div>
  );
}
