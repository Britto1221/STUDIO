import type { Metadata } from "next";
import Link from "next/link";
import { Notice, PageHeader, Panel, PanelHeader } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Privacy Notice" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-4xl bg-canvas px-4 py-10 text-ink sm:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link href="/app" className="font-medium text-accent hover:underline">Back to Studio</Link>
        <div className="flex flex-wrap gap-4 text-ink-muted">
          <Link href="/about" className="hover:text-ink hover:underline">About &amp; licenses</Link>
          <Link href="/terms" className="hover:text-ink hover:underline">Terms of use</Link>
        </div>
      </div>

      <PageHeader
        title="Privacy Notice"
        description="How Studio handles accounts, architectural project files, and optional AI processing."
      />

      <Notice tone="warn" title="Owner Review Required Before Publication" className="mb-6">
        This disclosure accurately describes the application’s current technical behaviour and must be reviewed and finalised by the product owner or legal counsel prior to general public release.
      </Notice>

      <div className="flex flex-col gap-5">
        <Panel>
          <PanelHeader title="1. Account & Project Data Storage" />
          <div className="space-y-2 p-4 text-sm leading-relaxed text-ink-muted">
            <p>
              Studio runs on Supabase authentication, PostgreSQL with owner-enforced Row-Level Security (RLS), and a private file storage bucket (<code className="text-ink">studio</code>) partitioned by user ID.
            </p>
            <p>
              Only authenticated invited users can access their own projects, tasks, milestones, notes, faculty corrections, calculator entries, Vision sessions, chat conversations, 3D models, and uploaded files.
            </p>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="2. Optional AI Processing (Gemini API)" />
          <div className="space-y-2 p-4 text-sm leading-relaxed text-ink-muted">
            <p>
              AI features are disabled by default until you explicitly enable AI processing and accept the Gemini data-use notice in <Link href="/app/settings" className="underline">Settings</Link>. Disabling AI revokes active AI consent without removing your manual calculators, workspace projects, or local Vision workflows.
            </p>
            <p>
              When AI is enabled, prompts, selected confirmed specifications, and explicitly attached drawings or model snapshots are transmitted server-side to the configured Gemini model for analysis and tool responses. Do not submit confidential personal data or proprietary third-party client materials when operating on free-tier API terms.
            </p>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="3. Generated Content, Data Retention & Infrastructure" />
          <div className="space-y-2 p-4 text-sm leading-relaxed text-ink-muted">
            <p>
              Generated 3D models, model revisions, chat messages, prompt versions, and saved sheets are stored under your account and linked projects until you delete them or clear your account data. Studio meters token counts and estimated AI costs in <code className="text-ink">ai_requests</code> for operational accounting.
            </p>
            <p>
              Studio uses third-party infrastructure providers: <strong>Vercel</strong> for web hosting and serverless compute, <strong>Supabase</strong> for authentication, PostgreSQL database, and private file storage, and optionally the <strong>Google Gemini API</strong> when you explicitly opt in. No personal compliance certification (such as GDPR/CCPA legal certification) is claimed until reviewed by the workspace owner.
            </p>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="4. Export & Deletion Rights" />
          <div className="space-y-2 p-4 text-sm leading-relaxed text-ink-muted">
            <p>
              You can download a complete JSON archive of your owned database records and storage paths at any time from Settings → Export data (<code className="text-ink">/api/account/export</code>).
            </p>
            <p>
              Deleting your data in Settings permanently removes your storage files, projects, calculator history, Vision sessions, chat conversations, artifacts, and AI request logs via <code className="text-ink">delete_my_data()</code>. To delete the underlying Supabase authentication login, contact the workspace administrator.
            </p>
          </div>
        </Panel>
      </div>
    </main>
  );
}
