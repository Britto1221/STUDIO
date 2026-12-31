import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  STUDIO_PERSONALITY_SYSTEM,
  getChatAgentSystem,
  getEffectiveStudioPersonalitySystem,
  setEffectiveStudioPersonalityOverride,
} from "@/lib/chat/system-prompts";
import { persistAdminAudit, recordAdminAudit } from "./audit-log";

export interface PersonalityVersion {
  id: string;
  version: number;
  content: string;
  note: string;
  author: string;
  createdAt: string;
  isDefault?: boolean;
  rolledBackFromVersion?: number;
}

export interface PersonalityState {
  activeVersionId: string;
  activeVersionNumber: number;
  activePrompt: string;
  defaultPrompt: string;
  compiledAgentSystem: string;
  versions: PersonalityVersion[];
  storageBackend?: "supabase" | "local-json" | "memory";
}

interface PersonalityStoreFile {
  activeVersionId: string;
  versions: PersonalityVersion[];
}

const DEFAULT_VERSION_ID = "v1-default";
const STORE_PATH = path.join(process.cwd(), "data", "studio-personality-versions.json");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PersonalityVersionConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PersonalityVersionConflictError";
  }
}

const g = globalThis as unknown as {
  __studioPersonalityStore?: PersonalityStoreFile;
};

function makeInitialStore(): PersonalityStoreFile {
  return {
    activeVersionId: DEFAULT_VERSION_ID,
    versions: [
      {
        id: DEFAULT_VERSION_ID,
        version: 1,
        content: STUDIO_PERSONALITY_SYSTEM,
        note: "Built-in Studio personality baseline",
        author: "system",
        createdAt: new Date().toISOString(),
        isDefault: true,
      },
    ],
  };
}

function loadStore(): PersonalityStoreFile {
  if (g.__studioPersonalityStore) return g.__studioPersonalityStore;

  try {
    if (existsSync(STORE_PATH)) {
      const parsed = JSON.parse(readFileSync(STORE_PATH, "utf8")) as PersonalityStoreFile;
      if (parsed && Array.isArray(parsed.versions) && parsed.versions.length > 0) {
        g.__studioPersonalityStore = parsed;
        const active = parsed.versions.find((v) => v.id === parsed.activeVersionId);
        if (active) {
          setEffectiveStudioPersonalityOverride(active.isDefault ? null : active.content);
        }
        return parsed;
      }
    }
  } catch {
    // Fall back to in-memory default store if disk is unavailable
  }

  const initial = makeInitialStore();
  g.__studioPersonalityStore = initial;
  return initial;
}

function persistStore(store: PersonalityStoreFile): void {
  g.__studioPersonalityStore = store;
  if (process.env.VITEST || process.env.VITEST_WORKER_ID) return;
  try {
    const dir = path.dirname(STORE_PATH);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
  } catch {
    // Read-only deployment environments keep the runtime override in memory
  }
}

function validatePromptContent(content: string): string {
  const trimmed = content.trim();
  if (trimmed.length < 40) {
    throw new Error("Personality prompt must be at least 40 characters.");
  }
  if (trimmed.length > 16000) {
    throw new Error("Personality prompt must not exceed 16,000 characters.");
  }
  return trimmed;
}

function toState(
  activeVersion: PersonalityVersion,
  versions: PersonalityVersion[],
  storageBackend: PersonalityState["storageBackend"],
): PersonalityState {
  setEffectiveStudioPersonalityOverride(activeVersion.isDefault ? null : activeVersion.content);
  return {
    activeVersionId: activeVersion.id,
    activeVersionNumber: activeVersion.version,
    activePrompt: getEffectiveStudioPersonalitySystem(),
    defaultPrompt: STUDIO_PERSONALITY_SYSTEM,
    compiledAgentSystem: getChatAgentSystem(),
    versions: [...versions].sort((a, b) => b.version - a.version),
    storageBackend,
  };
}

export function getPersonalityState(): PersonalityState {
  const store = loadStore();
  const activeVersion =
    store.versions.find((v) => v.id === store.activeVersionId) ?? store.versions[0];
  return toState(
    activeVersion,
    store.versions,
    existsSync(STORE_PATH) ? "local-json" : "memory",
  );
}

/**
 * Durable read backed by Supabase `admin_personality_versions` when an authenticated
 * RLS-bound client + UUID ownerId are available; seamlessly falls back to local JSON/memory.
 */
export async function getPersonalityStateDurable(
  supabase: SupabaseClient | null,
  ownerId: string | null,
): Promise<PersonalityState> {
  if (!supabase || !ownerId || !UUID_RE.test(ownerId)) {
    return getPersonalityState();
  }

  try {
    const { data, error } = await supabase
      .from("admin_personality_versions")
      .select("id,version,content,note,author,is_active,is_default,rolled_back_from_version,created_at")
      .eq("owner_id", ownerId)
      .order("version", { ascending: false });

    if (!error && Array.isArray(data) && data.length > 0) {
      const versions: PersonalityVersion[] = data.map((row) => {
        const r = row as {
          id: string;
          version: number;
          content: string;
          note: string;
          author: string;
          is_active: boolean;
          is_default: boolean;
          rolled_back_from_version: number | null;
          created_at: string;
        };
        return {
          id: r.id,
          version: r.version,
          content: r.content,
          note: r.note,
          author: r.author,
          createdAt: r.created_at,
          isDefault: r.is_default,
          ...(r.rolled_back_from_version !== null
            ? { rolledBackFromVersion: r.rolled_back_from_version }
            : {}),
        };
      });
      const activeRow = (data as Array<{ id: string; is_active: boolean }>).find((r) => r.is_active);
      const activeVersion = versions.find((v) => v.id === activeRow?.id) ?? versions[0];
      return toState(activeVersion, versions, "supabase");
    }
  } catch {
    // Table not migrated yet or unreachable — fall back safely.
  }
  return getPersonalityState();
}

export function savePersonalityVersion(input: {
  content: string;
  note?: string;
  author: string;
  expectedVersion?: number;
}): PersonalityState {
  const trimmed = validatePromptContent(input.content);
  const store = loadStore();
  const latestVersion = store.versions.reduce((max, v) => Math.max(max, v.version), 0);

  if (
    typeof input.expectedVersion === "number" &&
    input.expectedVersion !== latestVersion
  ) {
    throw new PersonalityVersionConflictError(
      `Concurrent update conflict: expected v${input.expectedVersion}, latest is v${latestVersion}. Refresh and retry.`,
    );
  }

  const nextNumber = latestVersion + 1;
  const entry: PersonalityVersion = {
    id: `v${nextNumber}-${Date.now().toString(36)}`,
    version: nextNumber,
    content: trimmed,
    note: (input.note ?? "").trim() || `Updated to v${nextNumber}`,
    author: input.author,
    createdAt: new Date().toISOString(),
  };

  store.versions.push(entry);
  store.activeVersionId = entry.id;
  setEffectiveStudioPersonalityOverride(trimmed);
  persistStore(store);

  recordAdminAudit({
    actor: input.author,
    action: "personality.update",
    target: entry.id,
    summary: `Saved personality v${entry.version}: ${entry.note}`,
    metadata: { version: entry.version, chars: trimmed.length },
  });

  return getPersonalityState();
}

/**
 * Durable save with optimistic concurrency check against Supabase `admin_personality_versions`.
 * Falls back to local store when Supabase table or UUID owner session is unavailable.
 */
export async function savePersonalityVersionDurable(
  supabase: SupabaseClient | null,
  ownerId: string | null,
  input: {
    content: string;
    note?: string;
    author: string;
    expectedVersion?: number;
  },
): Promise<PersonalityState> {
  if (!supabase || !ownerId || !UUID_RE.test(ownerId)) {
    return savePersonalityVersion(input);
  }

  const trimmed = validatePromptContent(input.content);
  try {
    const current = await getPersonalityStateDurable(supabase, ownerId);
    if (current.storageBackend === "supabase") {
      const latestVersion = current.versions.reduce((max, v) => Math.max(max, v.version), 0);
      if (
        typeof input.expectedVersion === "number" &&
        input.expectedVersion !== latestVersion
      ) {
        throw new PersonalityVersionConflictError(
          `Concurrent update conflict: expected v${input.expectedVersion}, latest is v${latestVersion}. Refresh and retry.`,
        );
      }

      const entryId = `v${latestVersion + 1}-${Date.now().toString(36)}`;
      const note = (input.note ?? "").trim() || `Updated to v${latestVersion + 1}`;

      const { data: rpcRow, error: rpcErr } = await supabase.rpc(
        "save_admin_personality_version",
        {
          p_id: entryId,
          p_content: trimmed,
          p_note: note,
          p_author: input.author,
          p_expected_version: typeof input.expectedVersion === "number" ? input.expectedVersion : null,
        },
      );

      if (rpcErr) {
        if (
          rpcErr.code === "40001" ||
          rpcErr.code === "23505" ||
          (rpcErr.message ?? "").includes("personality_version_conflict")
        ) {
          throw new PersonalityVersionConflictError(
            "Concurrent update conflict detected atomically by database. Refresh and retry.",
          );
        }
        throw rpcErr;
      }

      const savedVersion =
        (rpcRow as { version?: number } | null)?.version ?? latestVersion + 1;
      setEffectiveStudioPersonalityOverride(trimmed);
      await persistAdminAudit(supabase, ownerId, {
        actor: input.author,
        action: "personality.update",
        target: entryId,
        summary: `Saved personality v${savedVersion}: ${note}`,
        metadata: { version: savedVersion, chars: trimmed.length, atomicRpc: true },
      });

      return await getPersonalityStateDurable(supabase, ownerId);
    }
  } catch (err) {
    if (err instanceof PersonalityVersionConflictError) throw err;
    // Fallback to local JSON store if table isn't migrated yet
  }

  return savePersonalityVersion(input);
}

export function rollbackPersonalityVersion(input: {
  versionId: string;
  author: string;
}): PersonalityState {
  const store = loadStore();
  const target = store.versions.find((v) => v.id === input.versionId);
  if (!target) {
    throw new Error("Target personality version was not found.");
  }

  const nextNumber = store.versions.reduce((max, v) => Math.max(max, v.version), 0) + 1;
  const entry: PersonalityVersion = {
    id: `v${nextNumber}-rb-${Date.now().toString(36)}`,
    version: nextNumber,
    content: target.content,
    note: `Rolled back to v${target.version}`,
    author: input.author,
    createdAt: new Date().toISOString(),
    isDefault: target.isDefault,
    rolledBackFromVersion: target.version,
  };

  store.versions.push(entry);
  store.activeVersionId = entry.id;
  setEffectiveStudioPersonalityOverride(target.isDefault ? null : target.content);
  persistStore(store);

  recordAdminAudit({
    actor: input.author,
    action: "personality.rollback",
    target: entry.id,
    summary: `Rolled back personality to v${target.version} (created v${entry.version})`,
    metadata: { version: entry.version, rolledBackFromVersion: target.version },
  });

  return getPersonalityState();
}

export async function rollbackPersonalityVersionDurable(
  supabase: SupabaseClient | null,
  ownerId: string | null,
  input: { versionId: string; author: string },
): Promise<PersonalityState> {
  if (!supabase || !ownerId || !UUID_RE.test(ownerId)) {
    return rollbackPersonalityVersion(input);
  }

  try {
    const current = await getPersonalityStateDurable(supabase, ownerId);
    if (current.storageBackend === "supabase") {
      const target = current.versions.find((v) => v.id === input.versionId);
      if (!target) throw new Error("Target personality version was not found.");

      const nextNumber = current.versions.reduce((max, v) => Math.max(max, v.version), 0) + 1;
      const entryId = `v${nextNumber}-rb-${Date.now().toString(36)}`;

      const { data: rpcRow, error: rpcErr } = await supabase.rpc(
        "rollback_admin_personality_version",
        {
          p_new_id: entryId,
          p_target_version_id: target.id,
          p_author: input.author,
        },
      );
      if (rpcErr) throw rpcErr;

      const savedVersion =
        (rpcRow as { version?: number } | null)?.version ?? nextNumber;
      setEffectiveStudioPersonalityOverride(target.isDefault ? null : target.content);
      await persistAdminAudit(supabase, ownerId, {
        actor: input.author,
        action: "personality.rollback",
        target: entryId,
        summary: `Rolled back personality to v${target.version} (created v${savedVersion})`,
        metadata: { version: savedVersion, rolledBackFromVersion: target.version, atomicRpc: true },
      });

      return await getPersonalityStateDurable(supabase, ownerId);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("not found")) throw err;
  }

  return rollbackPersonalityVersion(input);
}

/** Test-only helper to clear in-memory personality state between tests. */
export function resetPersonalityStoreForTests(): void {
  g.__studioPersonalityStore = undefined;
  setEffectiveStudioPersonalityOverride(null);
}
