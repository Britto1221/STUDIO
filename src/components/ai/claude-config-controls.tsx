"use client";

import { useCallback, useState } from "react";
import {
  CLAUDE_MODEL_REGISTRY,
  listClaudeModels,
  reconcileEffortOnModelSwitch,
  type ClaudeModelId,
  type ReasoningEffort,
} from "@/lib/claude/registry";
import { resolveEffectiveClaudeConfig, type ClaudeConfigPreference } from "@/lib/claude/config";

const GLOBAL_STORAGE_KEY = "studio:claude:global-config";
const SESSION_STORAGE_PREFIX = "studio:claude:session-config:";

function readStoredPref(key: string): Partial<ClaudeConfigPreference> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Partial<ClaudeConfigPreference>) : null;
  } catch {
    return null;
  }
}

export function useClaudeConfig(sessionId?: string) {
  const [userPref, setUserPref] = useState<ClaudeConfigPreference>(() => {
    const resolved = resolveEffectiveClaudeConfig({ userPreference: readStoredPref(GLOBAL_STORAGE_KEY) });
    return { modelId: resolved.modelId, effort: resolved.effort };
  });
  const [sessionOverride, setSessionOverride] = useState<ClaudeConfigPreference | null>(() => {
    if (!sessionId) return null;
    const raw = readStoredPref(`${SESSION_STORAGE_PREFIX}${sessionId}`);
    if (!raw) return null;
    const resolved = resolveEffectiveClaudeConfig({ sessionOverride: raw });
    return { modelId: resolved.modelId, effort: resolved.effort };
  });
  const [notice, setNotice] = useState<string | null>(null);

  const effective = resolveEffectiveClaudeConfig({ sessionOverride, userPreference: userPref });

  const updateConfig = useCallback(
    (next: { modelId?: ClaudeModelId; effort?: ReasoningEffort }, scope: "global" | "session" = sessionId ? "session" : "global") => {
      const targetModel = next.modelId ?? effective.modelId;
      const targetEffort = next.effort ?? effective.effort;
      const reconciled = reconcileEffortOnModelSwitch(targetModel, targetEffort);
      setNotice(reconciled.adjusted ? (reconciled.reason ?? null) : null);

      const value: ClaudeConfigPreference = { modelId: targetModel, effort: reconciled.effort };
      try {
        if (scope === "session" && sessionId) {
          localStorage.setItem(`${SESSION_STORAGE_PREFIX}${sessionId}`, JSON.stringify(value));
          setSessionOverride(value);
        } else {
          localStorage.setItem(GLOBAL_STORAGE_KEY, JSON.stringify(value));
          setUserPref(value);
        }
      } catch {
        if (scope === "session" && sessionId) setSessionOverride(value);
        else setUserPref(value);
      }
    },
    [effective.effort, effective.modelId, sessionId],
  );

  const clearSessionOverride = useCallback(() => {
    if (!sessionId) return;
    try {
      localStorage.removeItem(`${SESSION_STORAGE_PREFIX}${sessionId}`);
    } catch { /* ignore */ }
    setSessionOverride(null);
    setNotice(null);
  }, [sessionId]);

  return {
    models: listClaudeModels(),
    activeSpec: CLAUDE_MODEL_REGISTRY[effective.modelId],
    effective,
    notice,
    updateConfig,
    clearSessionOverride,
  };
}

export function ClaudeConfigPanel({ sessionId }: { sessionId?: string }) {
  const { models, activeSpec, effective, notice, updateConfig } = useClaudeConfig(sessionId);

  return (
    <section className="grid gap-3 rounded-lg border border-line bg-raised p-4" aria-label="OpenRouter model configuration">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-base text-ink">Studio Intelligence</h3>
        <span className="text-xs text-ink-muted">Source: {effective.source}</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="grid gap-1 text-xs text-ink-muted">
          Model
          <select
            aria-label="OpenRouter model"
            className="rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-ink"
            value={effective.modelId}
            onChange={(e) => updateConfig({ modelId: e.target.value as ClaudeModelId }, sessionId ? "session" : "global")}
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>{m.displayName}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-ink-muted">
          Reasoning effort
          <select
            aria-label="Reasoning effort"
            className="rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-ink"
            value={effective.effort}
            onChange={(e) => updateConfig({ effort: e.target.value as ReasoningEffort }, sessionId ? "session" : "global")}
          >
            {activeSpec.supportedEfforts.map((eff) => (
              <option key={eff} value={eff}>{eff[0].toUpperCase() + eff.slice(1)}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-xs text-ink-muted">{activeSpec.description}</p>
      {notice ? <p className="text-xs text-amber-600" role="status">{notice}</p> : null}
    </section>
  );
}

export function ClaudeWorkspaceToolbar({ sessionId, isRunning = false }: { sessionId?: string; isRunning?: boolean }) {
  const { models, activeSpec, effective, updateConfig } = useClaudeConfig(sessionId);

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" role="toolbar" aria-label="Active OpenRouter model">
      <select
        aria-label="Workspace OpenRouter model"
        className="rounded border border-line bg-raised px-2 py-1 text-xs text-ink"
        value={effective.modelId}
        onChange={(e) => updateConfig({ modelId: e.target.value as ClaudeModelId }, sessionId ? "session" : "global")}
      >
        {models.map((m) => (
          <option key={m.id} value={m.id}>{m.displayName}</option>
        ))}
      </select>
      <select
        aria-label="Workspace reasoning effort"
        className="rounded border border-line bg-raised px-2 py-1 text-xs text-ink"
        value={effective.effort}
        onChange={(e) => updateConfig({ effort: e.target.value as ReasoningEffort }, sessionId ? "session" : "global")}
      >
        {activeSpec.supportedEfforts.map((eff) => (
          <option key={eff} value={eff}>{eff[0].toUpperCase() + eff.slice(1)}</option>
        ))}
      </select>
      {isRunning ? <span className="text-ink-muted">Running… changes apply to next request</span> : null}
    </div>
  );
}
