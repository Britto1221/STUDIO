"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Brain,
  Check,
  Copy,
  Cpu,
  Database,
  Eye,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  AdminSectionId,
  BenchmarksData,
  HealthData,
  InspectorData,
  InspectorSnapshotView,
  MemoryData,
  OverviewData,
  PersonalityState,
  ProvidersData,
  UsageData,
} from "./types";

const NAV_ITEMS: Array<{ id: AdminSectionId; label: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "personality", label: "Personality Studio", icon: Sparkles },
  { id: "memory", label: "Memory Observatory", icon: Brain },
  { id: "inspector", label: "Prompt Inspector", icon: Eye },
  { id: "providers", label: "AI Providers", icon: Cpu },
  { id: "usage", label: "Usage Analytics", icon: BarChart3 },
  { id: "benchmarks", label: "Experiments", icon: FlaskConical },
  { id: "health", label: "System Health", icon: Activity },
];

export function ControlCentre({ ownerEmail }: { ownerEmail: string }) {
  const router = useRouter();
  const [section, setSection] = useState<AdminSectionId>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [personality, setPersonality] = useState<PersonalityState | null>(null);
  const [memory, setMemory] = useState<MemoryData | null>(null);
  const [inspector, setInspector] = useState<InspectorData | null>(null);
  const [providers, setProviders] = useState<ProvidersData | null>(null);
  const [usage, setUsage] = useState<UsageData | null>(null);
  const [benchmarks, setBenchmarks] = useState<BenchmarksData | null>(null);
  const [health, setHealth] = useState<HealthData | null>(null);

  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const loadSection = useCallback(async (id: AdminSectionId, opts?: { conversationId?: string; search?: string; scope?: string; report?: string }) => {
    setLoading(true);
    try {
      if (id === "overview") {
        const res = await fetch("/api/admin/overview");
        if (!res.ok) throw new Error("Failed to load overview metrics.");
        setOverview((await res.json()) as OverviewData);
      } else if (id === "personality") {
        const res = await fetch("/api/admin/personality");
        if (!res.ok) throw new Error("Failed to load personality prompt.");
        setPersonality((await res.json()) as PersonalityState);
      } else if (id === "memory") {
        const qs = new URLSearchParams();
        if (opts?.conversationId) qs.set("conversationId", opts.conversationId);
        if (opts?.search) qs.set("search", opts.search);
        if (opts?.scope) qs.set("scope", opts.scope);
        const res = await fetch(`/api/admin/memory?${qs.toString()}`);
        if (!res.ok) throw new Error("Failed to load memory observatory.");
        setMemory((await res.json()) as MemoryData);
      } else if (id === "inspector") {
        const qs = opts?.conversationId ? `?conversationId=${encodeURIComponent(opts.conversationId)}` : "";
        const res = await fetch(`/api/admin/inspector${qs}`);
        if (!res.ok) throw new Error("Failed to load prompt inspector.");
        setInspector((await res.json()) as InspectorData);
      } else if (id === "providers") {
        const res = await fetch("/api/admin/providers");
        if (!res.ok) throw new Error("Failed to load providers.");
        setProviders((await res.json()) as ProvidersData);
      } else if (id === "usage") {
        const res = await fetch("/api/admin/usage");
        if (!res.ok) throw new Error("Failed to load usage analytics.");
        setUsage((await res.json()) as UsageData);
      } else if (id === "benchmarks") {
        const qs = opts?.report ? `?report=${encodeURIComponent(opts.report)}` : "";
        const res = await fetch(`/api/admin/benchmarks${qs}`);
        if (!res.ok) throw new Error("Failed to load benchmarks.");
        setBenchmarks((await res.json()) as BenchmarksData);
      } else if (id === "health") {
        const res = await fetch("/api/admin/health");
        if (!res.ok) throw new Error("Failed to load system health.");
        setHealth((await res.json()) as HealthData);
      }
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Request failed." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        if (section === "overview") {
          const res = await fetch("/api/admin/overview");
          if (active && res.ok) setOverview((await res.json()) as OverviewData);
        } else if (section === "personality") {
          const res = await fetch("/api/admin/personality");
          if (active && res.ok) setPersonality((await res.json()) as PersonalityState);
        } else if (section === "memory") {
          const res = await fetch("/api/admin/memory");
          if (active && res.ok) setMemory((await res.json()) as MemoryData);
        } else if (section === "inspector") {
          const res = await fetch("/api/admin/inspector");
          if (active && res.ok) setInspector((await res.json()) as InspectorData);
        } else if (section === "providers") {
          const res = await fetch("/api/admin/providers");
          if (active && res.ok) setProviders((await res.json()) as ProvidersData);
        } else if (section === "usage") {
          const res = await fetch("/api/admin/usage");
          if (active && res.ok) setUsage((await res.json()) as UsageData);
        } else if (section === "benchmarks") {
          const res = await fetch("/api/admin/benchmarks");
          if (active && res.ok) setBenchmarks((await res.json()) as BenchmarksData);
        } else if (section === "health") {
          const res = await fetch("/api/admin/health");
          if (active && res.ok) setHealth((await res.json()) as HealthData);
        }
      } catch (err) {
        if (active) setNotice({ kind: "error", text: err instanceof Error ? err.message : "Request failed." });
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [section]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const activeNav = NAV_ITEMS.find((n) => n.id === section) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#F5F4F0] text-[#1D201D] antialiased">
      {/* Mobile Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E5E2DA] bg-[#F5F4F0]/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            className="rounded-lg border border-[#DDD9CF] bg-white p-1.5 text-[#263D32]"
            aria-label="Toggle navigation"
          >
            {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
          <div>
            <p className="font-display text-sm font-medium text-[#263D32]">Studio Control Centre</p>
            <p className="text-[11px] text-[#6B6860]">{activeNav.label}</p>
          </div>
        </div>
        <Link
          href="/app"
          className="inline-flex items-center gap-1 rounded-lg border border-[#DDD9CF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#263D32]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Chat
        </Link>
      </header>

      <div className="mx-auto flex min-h-screen max-w-[1440px]">
        {/* Desktop Sidebar */}
        <aside
          className={`${
            mobileNavOpen ? "fixed inset-y-0 left-0 z-40 block w-64 shadow-xl" : "hidden"
          } border-r border-[#E5E2DA] bg-[#EFEEE9] lg:sticky lg:top-0 lg:block lg:h-screen lg:w-64 lg:shrink-0 lg:shadow-none`}
        >
          <div className="flex h-full flex-col justify-between p-4">
            <div>
              <div className="mb-6 px-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#263D32] text-xs font-semibold text-[#F8F6F0]">
                    S
                  </span>
                  <div>
                    <p className="font-display text-base leading-tight text-[#1D201D]">Control Centre</p>
                    <p className="text-[11px] text-[#6B6860]">Personal AI Room</p>
                  </div>
                </div>
              </div>

              <nav className="space-y-1" aria-label="Control Centre navigation">
                {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                  const active = section === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setSection(id);
                        setMobileNavOpen(false);
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors ${
                        active
                          ? "bg-[#263D32] text-[#F8F6F0] shadow-xs"
                          : "text-[#4A4842] hover:bg-[#E4E2DA] hover:text-[#1D201D]"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="space-y-2 border-t border-[#DFDCD3] pt-4">
              <div className="flex items-center gap-2 px-2 text-xs text-[#5E5B54]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#263D32]" />
                <span className="truncate">{ownerEmail}</span>
              </div>
              <div className="flex gap-2">
                <Link
                  href="/app"
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#D7D3C8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#263D32] hover:bg-[#F8F6F0]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Chat
                </Link>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch("/api/admin/auth/logout", { method: "POST" });
                    router.push("/admin/login");
                    router.refresh();
                  }}
                  className="flex items-center justify-center gap-1 rounded-lg border border-[#E3C1BA] bg-[#F3E4E0] px-2.5 py-1.5 text-xs font-medium text-[#9A483A] hover:bg-[#EDD8D2]"
                  title="Sign out of Control Centre"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:py-8">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E2DA] pb-4">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#6B6860]">
                Studio · Personal Control Room
              </p>
              <h1 className="font-display text-2xl font-normal tracking-tight text-[#1D201D]">
                {activeNav.label}
              </h1>
            </div>
            <div className="flex items-center gap-2">
              {notice && (
                <span
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                    notice.kind === "ok"
                      ? "border border-[#C5D5CA] bg-[#DCE5DF] text-[#263D32]"
                      : "border border-[#E3C1BA] bg-[#F3E4E0] text-[#9A483A]"
                  }`}
                >
                  {notice.text}
                </span>
              )}
              <button
                type="button"
                onClick={() => void loadSection(section)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CF] bg-white px-3 py-1.5 text-xs font-medium text-[#263D32] hover:bg-[#EFEEE9]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>
          </div>

          {section === "overview" && <OverviewView data={overview} />}
          {section === "personality" && (
            <PersonalityView
              key={personality?.activeVersionId ?? "init"}
              data={personality}
              onSaved={(next, msg) => {
                setPersonality(next);
                setNotice({ kind: "ok", text: msg });
              }}
              onError={(msg) => setNotice({ kind: "error", text: msg })}
            />
          )}
          {section === "memory" && (
            <MemoryView
              data={memory}
              onReload={(opts) => void loadSection("memory", opts)}
              onNotice={(kind, text) => setNotice({ kind, text })}
            />
          )}
          {section === "inspector" && <InspectorView data={inspector} />}
          {section === "providers" && <ProvidersView data={providers} />}
          {section === "usage" && <UsageView data={usage} />}
          {section === "benchmarks" && (
            <BenchmarksView
              data={benchmarks}
              onSelectReport={(report) => void loadSection("benchmarks", { report })}
              onNotice={(kind, text) => setNotice({ kind, text })}
            />
          )}
          {section === "health" && <HealthView data={health} />}
        </main>
      </div>
    </div>
  );
}

/* ─────────────────────────── Shared UI Primitives ─────────────────────────── */

function StatCard({
  label,
  value,
  sub,
  tone = "default",
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "default" | "forest" | "terracotta";
}) {
  const accent =
    tone === "forest"
      ? "text-[#263D32]"
      : tone === "terracotta"
        ? "text-[#9A483A]"
        : "text-[#1D201D]";
  return (
    <div className="rounded-xl border border-[#E5E2DA] bg-white p-4 shadow-[0_1px_2px_rgba(23,23,23,0.03)]">
      <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#6B6860]">{label}</p>
      <p className={`mt-1.5 font-display text-xl tabular-nums ${accent}`}>{value}</p>
      {sub && <p className="mt-1 text-[11px] text-[#7A776F]">{sub}</p>}
    </div>
  );
}

function Card({ title, subtitle, right, children }: { title: string; subtitle?: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-[#E5E2DA] bg-white shadow-[0_1px_2px_rgba(23,23,23,0.03)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] px-5 py-3.5">
        <div>
          <h2 className="font-display text-base font-normal text-[#1D201D]">{title}</h2>
          {subtitle && <p className="text-xs text-[#6B6860]">{subtitle}</p>}
        </div>
        {right}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Badge({ children, tone = "sage" }: { children: React.ReactNode; tone?: "sage" | "forest" | "terracotta" | "stone" }) {
  const cls =
    tone === "forest"
      ? "bg-[#263D32] text-[#F8F6F0]"
      : tone === "terracotta"
        ? "bg-[#F3E4E0] text-[#9A483A] border border-[#E3C1BA]"
        : tone === "stone"
          ? "bg-[#EFEEE9] text-[#57544D] border border-[#DFDCD3]"
          : "bg-[#DCE5DF] text-[#263D32] border border-[#C3D3C8]";
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${cls}`}>{children}</span>;
}

/* ─────────────────────────── A. Overview ─────────────────────────── */

function OverviewView({ data }: { data: OverviewData | null }) {
  if (!data) return <EmptyState text="Loading live Studio metrics…" />;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Default Model" value={data.defaultModel.split("/").pop() ?? data.defaultModel} sub={data.defaultModel} tone="forest" />
        <StatCard label="Active Provider" value={data.activeProvider} sub={`${data.providerAvailability.configured}/${data.providerAvailability.total} accounts configured`} />
        <StatCard label="System Health" value={data.systemHealth.databaseOk ? "Healthy" : "Degraded"} sub={`${data.systemHealth.recentErrorCount} runtime errors`} tone={data.systemHealth.databaseOk && data.systemHealth.recentErrorCount === 0 ? "forest" : "terracotta"} />
        <StatCard label="API Expenditure" value={`$${data.metrics.totalSpendUsd.toFixed(4)}`} sub={`${data.metrics.unavailableCostCount} records without cost`} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Input Tokens" value={data.metrics.totalInputTokens.toLocaleString()} />
        <StatCard label="Output Tokens" value={data.metrics.totalOutputTokens.toLocaleString()} />
        <StatCard label="Reasoning" value={data.metrics.reasoningTokens.toLocaleString()} />
        <StatCard label="Avg Latency" value={data.metrics.avgLatencyMs !== null ? `${data.metrics.avgLatencyMs}ms` : "—"} />
        <StatCard label="Memory Records" value={data.metrics.memoryRecords.toLocaleString()} />
        <StatCard label="Conversations" value={data.metrics.conversationCount.toLocaleString()} />
      </div>

      <Card title="Recent Execution & Control Activity" subtitle="Real audit trail and runtime events">
        {data.recentActivity.length === 0 ? (
          <p className="text-sm text-[#6B6860]">No administrative or runtime events recorded yet in this session.</p>
        ) : (
          <div className="divide-y divide-[#EFECE4]">
            {data.recentActivity.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div className="flex items-center gap-2.5">
                  <Badge tone={item.kind === "health" ? "terracotta" : "sage"}>{item.label}</Badge>
                  <span className="text-[#2E2C27]">{item.detail}</span>
                </div>
                <span className="font-mono text-[11px] text-[#7A776F]">
                  {new Date(item.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

/* ─────────────────────────── B. Personality Studio ─────────────────────────── */

function PersonalityView({
  data,
  onSaved,
  onError,
}: {
  data: PersonalityState | null;
  onSaved: (state: PersonalityState, msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [draft, setDraft] = useState(data?.activePrompt ?? "");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [showCompiled, setShowCompiled] = useState(false);

  if (!data) return <EmptyState text="Loading central personality prompt…" />;

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/personality", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: draft, note }),
      });
      const json = (await res.json()) as PersonalityState & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to save personality.");
      setNote("");
      onSaved(json, "Saved and activated live personality prompt.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  const rollback = async (versionId: string, versionNumber: number) => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/personality", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rollback", versionId }),
      });
      const json = (await res.json()) as PersonalityState & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to rollback.");
      onSaved(json, `Rolled back to v${versionNumber}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Rollback failed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card
        title="Central Personality Prompt"
        subtitle="Edits apply directly to getChatAgentSystem() — inherent traits only, no intensity sliders or presets."
        right={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowCompiled((v) => !v)}
              className="rounded-lg border border-[#DDD9CF] bg-[#F5F4F0] px-3 py-1.5 text-xs font-medium text-[#263D32]"
            >
              {showCompiled ? "Edit Prompt" : "Inspect Compiled System Prompt"}
            </button>
          </div>
        }
      >
        {showCompiled ? (
          <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-lg border border-[#E5E2DA] bg-[#F8F7F3] p-4 font-mono text-xs leading-relaxed text-[#2C2A25]">
            {data.compiledAgentSystem}
          </pre>
        ) : (
          <div className="space-y-3">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={14}
              className="w-full rounded-lg border border-[#D7D3C8] bg-[#FCFBF8] p-3.5 font-mono text-xs leading-relaxed text-[#1D201D] focus:border-[#263D32] focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Change note (e.g. tightened sarcasm balance)"
                className="min-w-[240px] flex-1 rounded-lg border border-[#D7D3C8] bg-white px-3 py-2 text-xs text-[#1D201D]"
              />
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-[#6B6860] tabular-nums">{draft.length} chars</span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void save()}
                  className="rounded-lg bg-[#263D32] px-4 py-2 text-xs font-medium text-[#F8F6F0] hover:bg-[#1E3128] disabled:opacity-60"
                >
                  {saving ? "Saving…" : "Save & Activate"}
                </button>
              </div>
            </div>
          </div>
        )}
      </Card>

      <Card title="Version History" subtitle="Every update is versioned; rollback creates a new active revision safely.">
        <div className="divide-y divide-[#EFECE4]">
          {data.versions.map((v) => {
            const isActive = v.id === data.activeVersionId;
            return (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#263D32]">v{v.version}</span>
                    {isActive && <Badge tone="forest">Active</Badge>}
                    {v.isDefault && <Badge tone="stone">Baseline</Badge>}
                    <span className="truncate text-sm text-[#1D201D]">{v.note}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#7A776F]">
                    {v.author} · {new Date(v.createdAt).toLocaleString()} · {v.content.length} chars
                  </p>
                </div>
                {!isActive && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void rollback(v.id, v.version)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E3C1BA] bg-[#F3E4E0] px-2.5 py-1 text-xs font-medium text-[#9A483A] hover:bg-[#EDD8D2]"
                  >
                    <RotateCcw className="h-3 w-3" /> Rollback
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

/* ─────────────────────────── C. Memory Observatory ─────────────────────────── */

function MemoryView({
  data,
  onReload,
  onNotice,
}: {
  data: MemoryData | null;
  onReload: (opts: { conversationId?: string; search?: string; scope?: string }) => void;
  onNotice: (kind: "ok" | "error", text: string) => void;
}) {
  const [tab, setTab] = useState<"global" | "conversation" | "runtime">("global");
  const [search, setSearch] = useState("");
  const [selectedConvo, setSelectedConvo] = useState("");

  if (!data) return <EmptyState text="Loading three-layer memory observatory…" />;

  const deleteMem = async (memoryId: string) => {
    const res = await fetch(`/api/admin/memory?memoryId=${encodeURIComponent(memoryId)}`, { method: "DELETE" });
    if (!res.ok) {
      onNotice("error", "Could not delete memory record.");
      return;
    }
    onNotice("ok", "Deleted memory record.");
    onReload({ conversationId: selectedConvo || undefined, search: search || undefined, scope: tab === "runtime" ? "all" : tab });
  };

  const toggleRuntime = async (conversationId: string, action: "close_runtime" | "restore_runtime") => {
    const res = await fetch("/api/admin/memory", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, conversationId }),
    });
    if (!res.ok) {
      onNotice("error", "Failed to update runtime namespace.");
      return;
    }
    onNotice("ok", action === "close_runtime" ? "Cleared transient runtime cache (persisted memory preserved)." : "Restored runtime namespace.");
    onReload({ conversationId: selectedConvo || undefined, search: search || undefined });
  };

  const rows = tab === "global" ? data.globalMemories : data.conversationMemories;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Total Records" value={String(data.counts.total)} />
        <StatCard label="Global Memory" value={String(data.counts.global)} tone="forest" />
        <StatCard label="Conversation Memory" value={String(data.counts.conversation)} />
        <StatCard label="Active Namespaces" value={String(data.counts.activeNamespaces)} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-[#DDD9CF] bg-[#EFEEE9] p-1">
          {(["global", "conversation", "runtime"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize ${
                tab === t ? "bg-[#263D32] text-[#F8F6F0]" : "text-[#4A4842] hover:text-[#1D201D]"
              }`}
            >
              {t === "global" ? "Global Personal" : t === "conversation" ? "Conversation Memory" : "Active Runtime"}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search memories…"
            className="rounded-lg border border-[#D7D3C8] bg-white px-3 py-1.5 text-xs"
          />
          {tab === "conversation" && (
            <select
              value={selectedConvo}
              onChange={(e) => {
                setSelectedConvo(e.target.value);
                onReload({ conversationId: e.target.value || undefined, search: search || undefined, scope: "conversation" });
              }}
              className="rounded-lg border border-[#D7D3C8] bg-white px-3 py-1.5 text-xs"
            >
              <option value="">All conversations</option>
              {data.conversations.map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => onReload({ conversationId: selectedConvo || undefined, search: search || undefined, scope: tab === "runtime" ? "all" : tab })}
            className="rounded-lg bg-[#263D32] px-3 py-1.5 text-xs font-medium text-[#F8F6F0]"
          >
            Apply
          </button>
        </div>
      </div>

      {tab === "runtime" ? (
        <Card title="Active Runtime Memory Namespaces" subtitle="Closing a conversation clears transient runtime cache ONLY — persisted memory stays intact.">
          {data.conversations.length === 0 ? (
            <p className="text-sm text-[#6B6860]">No conversations found.</p>
          ) : (
            <div className="divide-y divide-[#EFECE4]">
              {data.conversations.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#1D201D]">{c.title}</p>
                    <p className="font-mono text-[11px] text-[#6B6860]">{c.cacheNamespace}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={c.runtimeState === "active" ? "sage" : "stone"}>
                      {c.runtimeState === "active" ? "Active Cache" : "Cleared"}
                    </Badge>
                    <button
                      type="button"
                      onClick={() => void toggleRuntime(c.id, c.runtimeState === "active" ? "close_runtime" : "restore_runtime")}
                      className="rounded-lg border border-[#DDD9CF] bg-white px-2.5 py-1 text-xs font-medium text-[#263D32] hover:bg-[#EFEEE9]"
                    >
                      {c.runtimeState === "active" ? "Clear Runtime" : "Restore"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : (
        <Card
          title={tab === "global" ? "Global Personal Memory" : "Isolated Conversation Memory"}
          subtitle={tab === "global" ? "Shared across conversations owned by this user only." : "Strictly scoped per conversationId — never mixed across conversations."}
        >
          {rows.length === 0 ? (
            <p className="text-sm text-[#6B6860]">No matching memory records.</p>
          ) : (
            <div className="divide-y divide-[#EFECE4]">
              {rows.map((m) => (
                <div key={m.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <Badge tone="sage">{m.category}</Badge>
                      <Badge tone="stone">{m.status}</Badge>
                      {m.sourceConversationId && (
                        <span className="font-mono text-[11px] text-[#6B6860]">
                          conv:{m.sourceConversationId.slice(0, 8)}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[#1D201D]">{m.content}</p>
                    <p className="mt-1 text-[11px] text-[#7A776F]">
                      Importance {m.importance} · Confidence {m.confidence} · Updated {new Date(m.updatedAt).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteMem(m.id)}
                    className="rounded-lg border border-[#E3C1BA] bg-[#F3E4E0] p-1.5 text-[#9A483A] hover:bg-[#EDD8D2]"
                    title="Delete memory record"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

/* ─────────────────────────── D. Prompt Inspector ─────────────────────────── */

function InspectorView({ data }: { data: InspectorData | null }) {
  const [selectedIdx, setSelectedIdx] = useState<number>(-1);
  const [copied, setCopied] = useState(false);

  if (!data) return <EmptyState text="Loading prompt inspector…" />;

  const snap: InspectorSnapshotView =
    selectedIdx >= 0 && data.snapshots[selectedIdx] ? data.snapshots[selectedIdx] : data.localPreview;

  const copyPayload = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(snap.finalMessages, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={snap.source === "live_provider_payload" ? "forest" : "terracotta"}>
            {snap.source === "live_provider_payload" ? "Actual Provider Payload" : "Local Reconstructed Preview"}
          </Badge>
          <Badge tone="stone">Env Flag: {data.inspectorEnvEnabled ? "Enabled" : "Off"}</Badge>
          <span className="text-xs text-[#6B6860]">{data.liveSnapshotCount} captured live payloads</span>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedIdx}
            onChange={(e) => setSelectedIdx(Number(e.target.value))}
            className="rounded-lg border border-[#D7D3C8] bg-white px-3 py-1.5 text-xs"
          >
            <option value={-1}>Local Reconstructed Preview</option>
            {data.snapshots.map((s, i) => (
              <option key={s.id} value={i}>
                Live · {s.provider}/{s.modelId} · {new Date(s.capturedAt).toLocaleTimeString()}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void copyPayload()}
            className="inline-flex items-center gap-1 rounded-lg bg-[#263D32] px-3 py-1.5 text-xs font-medium text-[#F8F6F0]"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy Messages"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <StatCard label="Prompt Tokens" value={snap.usage.promptTokens !== null ? String(snap.usage.promptTokens) : "—"} />
        <StatCard label="Completion" value={snap.usage.completionTokens !== null ? String(snap.usage.completionTokens) : "—"} />
        <StatCard label="Reasoning" value={snap.usage.reasoningTokens !== null ? String(snap.usage.reasoningTokens) : "—"} />
        <StatCard label="Cached" value={snap.usage.cachedTokens !== null ? String(snap.usage.cachedTokens) : "—"} />
        <StatCard label="Excluded Memories" value={String(snap.excludedMemoryCount)} />
      </div>

      <Card title={`Ordered Provider Messages (${snap.provider} · ${snap.modelId})`} subtitle="Secret-free inspection payload. API keys, cookies, and auth headers are never captured.">
        <div className="space-y-3">
          {snap.finalMessages.map((m, idx) => (
            <div key={idx} className="rounded-lg border border-[#E5E2DA] bg-[#F8F7F3] p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <Badge tone={m.role === "system" ? "forest" : m.role === "user" ? "sage" : "stone"}>
                  #{idx + 1} · {m.role}
                </Badge>
                <span className="font-mono text-[11px] text-[#7A776F]">{m.content.length} chars</span>
              </div>
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-[#2C2A25]">
                {m.content}
              </pre>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/* ─────────────────────────── E. AI Providers ─────────────────────────── */

function ProvidersView({ data }: { data: ProvidersData | null }) {
  if (!data) return <EmptyState text="Loading provider configuration…" />;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <StatCard label="Default Chat Model" value={data.defaultChatModelId} tone="forest" />
        <StatCard label="Default Vision Model" value={data.defaultVisionModelId} />
      </div>

      <Card title="Provider Routing & Masked Key Status" subtitle={data.fallbackPolicy}>
        <div className="divide-y divide-[#EFECE4]">
          {data.providers.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-[#6B6860]">#{p.routingOrder}</span>
                  <span className="text-sm font-medium text-[#1D201D]">{p.label}</span>
                  <Badge tone={p.configured ? "sage" : "terracotta"}>
                    {p.configured ? "Configured" : "Missing"}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-[#6B6860]">{p.notes}</p>
              </div>
              <div className="text-right">
                <p className="font-mono text-xs text-[#1D201D]">{p.maskedHint ?? "Not set"}</p>
                <p className="font-mono text-[10px] text-[#7A776F]">{p.envVar}</p>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Model Registry" subtitle="Read-only reflection of OPENROUTER_MODEL_REGISTRY">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5E2DA] text-[11px] uppercase tracking-wider text-[#6B6860]">
                <th className="py-2 pr-4">Model</th>
                <th className="py-2 pr-4">Provider ID</th>
                <th className="py-2 pr-4">Tier</th>
                <th className="py-2 pr-4">Efforts</th>
                <th className="py-2">Capabilities</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE4]">
              {data.models.map((m) => (
                <tr key={m.internalId}>
                  <td className="py-2.5 pr-4 font-medium text-[#1D201D]">{m.displayName}</td>
                  <td className="py-2.5 pr-4 font-mono text-[11px] text-[#5E5B54]">{m.openrouterModelId ?? "preview"}</td>
                  <td className="py-2.5 pr-4">
                    <Badge tone={m.isFree ? "sage" : "stone"}>{m.isFree ? "FREE" : m.availability}</Badge>
                  </td>
                  <td className="py-2.5 pr-4 text-[#5E5B54]">{m.supportedEfforts.join(", ")}</td>
                  <td className="py-2.5 text-[#5E5B54]">
                    {[m.supportsTools ? "tools" : null, m.vision ? "vision" : null].filter(Boolean).join(", ") || "text"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ─────────────────────────── F. Usage Analytics ─────────────────────────── */

function UsageView({ data }: { data: UsageData | null }) {
  if (!data) return <EmptyState text="Loading usage telemetry…" />;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Requests" value={String(data.summary.requestCount)} />
        <StatCard label="Input Tokens" value={data.summary.inputTokens.toLocaleString()} />
        <StatCard label="Output Tokens" value={data.summary.outputTokens.toLocaleString()} />
        <StatCard label="Reasoning" value={data.summary.reasoningTokens.toLocaleString()} />
        <StatCard label="Cached" value={data.summary.cachedTokens.toLocaleString()} />
        <StatCard label="Total Cost" value={`$${data.summary.totalUserCostUsd.toFixed(4)}`} tone="forest" />
      </div>

      <Card
        title="Cost Provenance Breakdown"
        subtitle="Confirmed provider-reported records are strictly separated from estimated or unavailable entries."
      >
        <div className="flex flex-wrap gap-3">
          <Badge tone="forest">Confirmed: {data.summary.costBreakdownCounts.confirmed}</Badge>
          <Badge tone="sage">Estimated: {data.summary.costBreakdownCounts.estimated}</Badge>
          <Badge tone="terracotta">Unavailable: {data.summary.costBreakdownCounts.unavailable}</Badge>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="By Model" subtitle="Token & latency comparison">
          {data.byModel.length === 0 ? (
            <p className="text-sm text-[#6B6860]">No recorded model usage yet.</p>
          ) : (
            <div className="divide-y divide-[#EFECE4] text-xs">
              {data.byModel.map((m) => (
                <div key={`${m.provider}:${m.model}`} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-medium text-[#1D201D]">{m.model}</p>
                    <p className="text-[#6B6860]">{m.provider} · {m.requests} req</p>
                  </div>
                  <div className="text-right font-mono text-[#263D32]">
                    <p>{(m.inputTokens + m.outputTokens).toLocaleString()} tok</p>
                    <p className="text-[11px] text-[#7A776F]">${m.costUsd.toFixed(4)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Daily Rollup" subtitle="Recorded usage by UTC date">
          {data.daily.length === 0 ? (
            <p className="text-sm text-[#6B6860]">No daily usage records yet.</p>
          ) : (
            <div className="divide-y divide-[#EFECE4] text-xs">
              {data.daily.map((d) => (
                <div key={d.date} className="flex items-center justify-between py-2.5">
                  <span className="font-mono text-[#1D201D]">{d.date}</span>
                  <span className="text-[#5E5B54]">{d.requests} req</span>
                  <span className="font-mono text-[#263D32]">{(d.inputTokens + d.outputTokens).toLocaleString()} tok</span>
                  <span className="font-mono text-[#6B6860]">${d.costUsd.toFixed(4)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

/* ─────────────────────────── G. Experiments & Benchmarks ─────────────────────────── */

function BenchmarksView({
  data,
  onSelectReport,
  onNotice,
}: {
  data: BenchmarksData | null;
  onSelectReport: (name: string) => void;
  onNotice: (kind: "ok" | "error", text: string) => void;
}) {
  const [running, setRunning] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const [confirmLive, setConfirmLive] = useState(false);

  if (!data) return <EmptyState text="Loading benchmark archive…" />;

  const runLocal = async () => {
    setRunning(true);
    try {
      const res = await fetch("/api/admin/benchmarks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "local_prompt_memory_check" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Benchmark failed.");
      setLastResult(JSON.stringify(json, null, 2));
      onNotice("ok", "Completed $0 local prompt & memory isolation benchmark.");
    } catch (err) {
      onNotice("error", err instanceof Error ? err.message : "Benchmark error.");
    } finally {
      setRunning(false);
    }
  };

  const runLiveGated = async () => {
    if (!confirmLive) return;
    setRunning(true);
    try {
      const res = await fetch("/api/admin/benchmarks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "live_api_test", confirmPaidOrLive: true }),
      });
      const json = await res.json();
      setLastResult(JSON.stringify(json, null, 2));
      onNotice("ok", json.message ?? "Live test gated safely.");
      setConfirmLive(false);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card title="Run Experiment" subtitle="Local benchmarks are $0 and safe. Live or potentially paid runs require explicit confirmation.">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={running}
            onClick={() => void runLocal()}
            className="rounded-lg bg-[#263D32] px-4 py-2 text-xs font-medium text-[#F8F6F0] hover:bg-[#1E3128] disabled:opacity-60"
          >
            Run Local Prompt & Memory Benchmark ($0)
          </button>

          <label className="flex items-center gap-2 text-xs text-[#5E5B54]">
            <input type="checkbox" checked={confirmLive} onChange={(e) => setConfirmLive(e.target.checked)} />
            Confirm live API experiment
          </label>
          <button
            type="button"
            disabled={!confirmLive || running}
            onClick={() => void runLiveGated()}
            className="rounded-lg border border-[#E3C1BA] bg-[#F3E4E0] px-3.5 py-2 text-xs font-medium text-[#9A483A] disabled:opacity-40"
          >
            Trigger Live Test (Gated)
          </button>
        </div>

        {lastResult && (
          <pre className="mt-4 overflow-auto rounded-lg border border-[#E5E2DA] bg-[#F8F7F3] p-3 font-mono text-xs text-[#263D32]">
            {lastResult}
          </pre>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card title="Historical Reports" subtitle="Preserved docs/reports/*.md archive">
          <div className="space-y-1">
            {data.reports.map((r) => (
              <button
                key={r.name}
                type="button"
                onClick={() => onSelectReport(r.name)}
                className={`block w-full rounded-lg px-2.5 py-2 text-left text-xs ${
                  data.selectedReport === r.name
                    ? "bg-[#263D32] text-[#F8F6F0]"
                    : "text-[#3A3832] hover:bg-[#EFEEE9]"
                }`}
              >
                <p className="truncate font-mono">{r.name}</p>
                <p className="text-[10px] opacity-70">{(r.bytes / 1024).toFixed(1)} KB</p>
              </button>
            ))}
          </div>
        </Card>

        <div className="lg:col-span-2">
          <Card title={data.selectedReport ?? "Select a benchmark report"} subtitle="Raw report viewer">
            {data.reportContent ? (
              <pre className="max-h-[480px] overflow-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-[#2C2A25]">
                {data.reportContent}
              </pre>
            ) : (
              <p className="text-sm text-[#6B6860]">Choose a report on the left to inspect its recorded metrics.</p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────── H. System Health ─────────────────────────── */

function HealthView({ data }: { data: HealthData | null }) {
  if (!data) return <EmptyState text="Running live system health check…" />;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          label="Database Connectivity"
          value={data.database.connected ? "Connected" : "Error"}
          sub={`${data.database.latencyMs}ms ping`}
          tone={data.database.connected ? "forest" : "terracotta"}
        />
        <StatCard label="Supabase Config" value={data.database.configured ? "Configured" : "Missing"} />
        <StatCard label="Audit Entries" value={String(data.auditLog.length)} />
      </div>

      <Card title="Error Buckets" subtitle="Bounded in-memory runtime failure counters">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Object.entries(data.errorBuckets).map(([key, count]) => (
            <div key={key} className="rounded-lg border border-[#E5E2DA] bg-[#F8F7F3] px-3 py-2.5">
              <p className="font-mono text-[11px] text-[#6B6860]">{key}</p>
              <p className={`mt-1 font-display text-lg tabular-nums ${count > 0 ? "text-[#9A483A]" : "text-[#263D32]"}`}>{count}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Sensitive Administrative Audit Log" subtitle="Recent Control Centre mutations (secret-free)">
        {data.auditLog.length === 0 ? (
          <p className="text-sm text-[#6B6860]">No administrative actions recorded yet.</p>
        ) : (
          <div className="divide-y divide-[#EFECE4] text-xs">
            {data.auditLog.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="flex items-center gap-2">
                  <Badge tone="sage">{a.action}</Badge>
                  <span className="text-[#1D201D]">{a.summary}</span>
                </div>
                <span className="font-mono text-[11px] text-[#7A776F]">
                  {a.actor} · {new Date(a.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-[#E5E2DA] bg-white px-5 py-8 text-sm text-[#6B6860]">
      <Database className="h-4 w-4 text-[#263D32]" />
      <span>{text}</span>
    </div>
  );
}
