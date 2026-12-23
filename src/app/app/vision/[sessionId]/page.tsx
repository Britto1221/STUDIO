import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { aiConfig } from "@/lib/env";
import { visionAnalysisConfig } from "@/lib/vision/analysis-provider";
import { PROJECT_GEOMETRY_KEY } from "@/lib/vision/deliverables";
import { signedUrls } from "@/lib/storage";
import { requireUser } from "@/lib/supabase/server";
import { Depth, Geometry, SessionState, TaskMode, VerificationReport } from "@/lib/vision/schemas";
import { getAgentSummary } from "@/lib/agent/agent-service";
import { VisionStudio } from "@/features/vision/studio";
import { visionInput, type VisionAsset, type VisionVersion } from "@/features/vision/session";

export const metadata: Metadata = { title: "Vision session" };

export default async function VisionSessionPage({ params }: PageProps<"/app/vision/[sessionId]">) {
  const { sessionId } = await params;
  if (!z.uuid().safeParse(sessionId).success) notFound();
  const { user, supabase } = await requireUser();
  const [session, assets, projects, profile, versions, reports] = await Promise.all([
    supabase.from("vision_sessions").select("*").eq("id", sessionId).eq("user_id", user.id).maybeSingle(),
    supabase.from("vision_assets").select("id,role,storage_path,name,mime,size_bytes,width,height")
      .eq("session_id", sessionId).in("role", ["source", "render", "reference"]).order("created_at"),
    supabase.from("projects").select("id,name").neq("status", "archived").order("name"),
    supabase.from("profiles").select("ai_enabled,ai_consent_at").eq("id", user.id).maybeSingle(),
    supabase.from("vision_prompt_versions").select("id,target,label,concise,detailed,constraints_text,negative,edited,created_at")
      .eq("session_id", sessionId).order("created_at", { ascending: false }).limit(30),
    supabase.from("vision_verifications").select("report,render_asset_id").eq("session_id", sessionId)
      .order("created_at", { ascending: false }).limit(6),
  ]);
  if (session.error || assets.error || projects.error || profile.error || versions.error || reports.error) throw new Error("Could not load this Vision session.");
  if (!session.data) notFound();
  const row = session.data;
  const projectFacts = row.project_id
    ? await supabase.from("project_specs").select("key,label,category,value,unit,source,protected,updated_at")
      .eq("project_id", row.project_id).eq("provenance", "confirmed").order("protected", { ascending: false }).order("key").limit(80)
    : null;
  if (projectFacts?.error) throw new Error("Could not load the confirmed project specifications.");
  const validPaths = assets.data.filter((asset) => asset.storage_path.startsWith(`${user.id}/vision/${sessionId}/`));
  const urls = await signedUrls(supabase, validPaths.map((asset) => asset.storage_path));
  const parsedReports = reports.data.flatMap((row) => {
    const parsed = VerificationReport.safeParse(row.report);
    return parsed.success ? [{ report: parsed.data, assetId: row.render_asset_id ?? null }] : [];
  });
  const savedModel = projectFacts?.data.find((fact) => fact.key === PROJECT_GEOMETRY_KEY);
  const projectModel = Geometry.safeParse(savedModel?.value);

  const analysisConfig = visionAnalysisConfig();
  const geminiConfig = aiConfig();
  const hasAiConsent = Boolean(profile.data?.ai_enabled && profile.data.ai_consent_at);
  const synthetic = process.env.STUDIO_SYNTHETIC_E2E === "1";
  const agentSummary = await getAgentSummary(supabase, user.id, sessionId);
  const agentReady = !synthetic && hasAiConsent && geminiConfig.enabled && analysisConfig.enabled;
  const agentBlockedReason = synthetic ? "Live AI is disabled in synthetic tests."
    : !hasAiConsent ? "Enable AI and record AI consent in your account."
      : !analysisConfig.enabled ? analysisConfig.reason ?? "Drawing interpretation is not configured on this server."
        : !geminiConfig.enabled ? geminiConfig.reason ?? "Gemini reasoning is not configured on this server."
          : null;
  return <VisionStudio
    key={sessionId}
    id={sessionId}
    ownerId={user.id}
    initial={visionInput.parse({
      title: row.title, projectId: row.project_id, instruction: row.instruction,
      mode: TaskMode.catch("custom").parse(row.task_mode), depth: Depth.catch("guided").parse(row.depth),
      stage: row.stage, state: SessionState.catch({}).parse(row.state),
    })}
    updatedAt={row.updated_at}
    assets={validPaths.map((asset) => ({ ...asset, url: urls.get(asset.storage_path) ?? null })) as VisionAsset[]}
    projects={projects.data}
    projectFacts={(projectFacts?.data ?? []).flatMap((fact) => {
      if (fact.value == null || fact.key === PROJECT_GEOMETRY_KEY) return [];
      return [{
        key: String(fact.key).slice(0, 80), label: String(fact.label).slice(0, 120),
        category: String(fact.category).slice(0, 40), value: (typeof fact.value === "string" ? fact.value : JSON.stringify(fact.value)).slice(0, 2000),
        unit: fact.unit?.slice(0, 20) ?? null, source: fact.source?.slice(0, 200) ?? "Project specifications",
        provenance: "confirmed" as const,
      }];
    })}
    sharedModel={projectModel.success && savedModel ? { geometry: projectModel.data, updatedAt: savedModel.updated_at } : null}
    analysisProvider={synthetic ? "gemini" : analysisConfig.provider}
    analysisAvailable={(analysisConfig.enabled || synthetic) && hasAiConsent}
    aiAvailable={(synthetic || (analysisConfig.provider === "gemini" && aiConfig().enabled)) && hasAiConsent}
    aiBlocked={!analysisConfig.enabled && !synthetic ? "server" : !profile.data?.ai_enabled ? "off" : !profile.data.ai_consent_at ? "consent" : null}
    agentSummary={agentSummary}
    agentReady={agentReady}
    agentBlockedReason={agentBlockedReason}
    versions={versions.data as VisionVersion[]}
    initialReport={parsedReports[0] ?? null}
    reportHistory={parsedReports.slice(1).map(({ report }) => report)}
  />;
}
