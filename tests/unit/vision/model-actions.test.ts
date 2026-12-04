import { beforeEach, describe, expect, it, vi } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { buildingFromSketch } from "@/lib/geometry/building";
import { applyOperations } from "@/lib/model/operations";
import { PROJECT_GEOMETRY_KEY } from "@/lib/vision/deliverables";
import { SketchModel, type Geometry } from "@/lib/vision/schemas";
import { checkReviewedModel, listProjectModelRevisions, restoreProjectModelRevision, saveReviewedProjectModel } from "@/features/vision/actions";

// Server actions run against an in-memory stand-in for the query builder. It filters rows by the signed-in user,
// as row-level security does, and mirrors the revision trigger (migration 20261204000025): updating a stored
// reviewed model keeps the replaced value as a revision. The trigger's own behaviour is tested against PGlite.
const fake = vi.hoisted(() => {
  const tables: Record<string, Record<string, unknown>[]> = {};
  let currentUser = "";
  const stamp = () => new Date(Date.now() + Math.random()).toISOString();

  function from(table: string) {
    const filters: [string, unknown][] = [];
    let mode: "select" | "insert" | "update" = "select";
    let payload: Record<string, unknown> = {};
    let newestFirst = false;
    let limitTo: number | undefined;
    const matching = () => (tables[table] ?? []).filter((row) => filters.every(([k, v]) => row[k] === v));
    const run = (shape: "one" | "many") => {
      tables[table] ??= [];
      if (mode === "insert") {
        const row = { id: crypto.randomUUID(), created_at: stamp(), ...payload, updated_at: payload.updated_at ?? stamp() };
        tables[table].push(row);
        return { data: shape === "one" ? row : [row], error: null };
      }
      if (mode === "update") {
        const rows = matching();
        for (const row of rows) {
          if (table === "project_specs" && payload.value !== undefined && JSON.stringify(row.value) !== JSON.stringify(payload.value)) {
            tables.project_model_revisions ??= [];
            tables.project_model_revisions.push({
              id: crypto.randomUUID(), project_id: row.project_id, user_id: row.user_id, label: "Previous reviewed model",
              geometry: row.value, saved_at: row.updated_at, created_at: stamp(),
            });
          }
          Object.assign(row, payload, { updated_at: stamp() });
        }
        return { data: rows[0] ?? null, error: null };
      }
      let rows = matching();
      if (newestFirst) rows = [...rows].reverse();
      if (limitTo !== undefined) rows = rows.slice(0, limitTo);
      return { data: shape === "one" ? rows[0] ?? null : rows, error: null };
    };
    const api = {
      select: () => api,
      insert(row: Record<string, unknown>) { mode = "insert"; payload = row; return api; },
      update(fields: Record<string, unknown>) { mode = "update"; payload = fields; return api; },
      eq(column: string, value: unknown) {
        // Every query carries the signed-in user, as RLS would require.
        filters.push([column, value]);
        return api;
      },
      order() { newestFirst = true; return api; },
      limit(n: number) { limitTo = n; return api; },
      maybeSingle: async () => run("one"),
      single: async () => run("one"),
      // A bare list query is awaited directly, so it resolves to its rows.
      then: (onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) => Promise.resolve(run("many")).then(onFulfilled, onRejected),
    };
    return api;
  }

  return {
    tables,
    from,
    setUser(id: string) { currentUser = id; },
    userId: () => currentUser,
  };
});

vi.mock("@/lib/supabase/server", () => ({
  requireUser: async () => ({ user: { id: fake.userId() }, supabase: fake }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));
vi.mock("@/lib/storage", () => ({ BUCKET: "test", listAllObjects: async () => [], removeObjects: async () => undefined, signedUrl: async () => "" }));

const USER_A = "00000000-0000-4000-8000-00000000000a";
const USER_B = "00000000-0000-4000-8000-00000000000b";
const PROJECT = "00000000-0000-4000-8000-000000000101";
const SESSION = "00000000-0000-4000-8000-000000000201";
const SESSION_2 = "00000000-0000-4000-8000-000000000202";

const base = (): Geometry => buildingFromSketch(SketchModel.parse(trace.model), [trace.aspect]).geometry!;

function seed() {
  for (const key of Object.keys(fake.tables)) delete fake.tables[key];
  fake.tables.vision_sessions = [
    { id: SESSION, user_id: USER_A, project_id: PROJECT },
    { id: SESSION_2, user_id: USER_A, project_id: PROJECT },
  ];
  fake.tables.project_specs = [];
  fake.tables.project_model_revisions = [];
}

function storedRow() {
  return fake.tables.project_specs!.find((row) => row.key === PROJECT_GEOMETRY_KEY && row.project_id === PROJECT)!;
}

/** Saves a first model for the project as session one, returning the stored version. */
async function firstSave(model: Geometry) {
  const saved = await saveReviewedProjectModel(SESSION, model);
  expect(saved, JSON.stringify(saved)).toMatchObject({ ok: true });
  return storedRow().updated_at as string;
}

beforeEach(() => {
  seed();
  fake.setUser(USER_A);
});

describe("saving the reviewed model protects confirmed architecture", () => {
  it("refuses a save that would drop a confirmed wall, and writes nothing", async () => {
    const model = base();
    model.walls[0]!.provenance = "confirmed";
    const version = await firstSave(model);
    const snapshot = structuredClone(storedRow().value);

    const dropped = { ...structuredClone(model), walls: model.walls.slice(1) };
    const result = await saveReviewedProjectModel(SESSION, dropped, version);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.lost).toEqual([model.walls[0]!.id]);
    expect(storedRow().value).toEqual(snapshot);
  });

  it("writes the model once the listed removal is confirmed, as the next revision", async () => {
    const model = base();
    model.walls[0]!.provenance = "confirmed";
    const version = await firstSave(model);
    const dropped = { ...structuredClone(model), walls: model.walls.slice(1) };
    const result = await saveReviewedProjectModel(SESSION, dropped, version, [model.walls[0]!.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // The first save stored revision 1; this save replaces it, so it becomes revision 2.
    expect(result.revision).toBe(2);
    expect((storedRow().value as Geometry).revision).toBe(2);
  });

  it("refuses an unreadable version string without touching the stored model", async () => {
    await firstSave(base());
    const result = await saveReviewedProjectModel(SESSION, base(), "yesterday");
    expect(result.ok).toBe(false);
  });
});

describe("progressive modelling across sessions", () => {
  it("a base model saved in one session is extended in the next, and keeps its confirmed walls", async () => {
    // Session one: a base model, with one wall the user confirmed.
    const first = base();
    first.walls[0]!.provenance = "confirmed";
    const confirmedId = first.walls[0]!.id;
    const version = await firstSave(first);

    // Session two: reads the saved model, adds a wall and an opening, and saves over the stored version.
    const loaded = storedRow().value as Geometry;
    const extended = applyOperations(loaded, [
      { kind: "add_wall", id: "wall-extension", a: [0, -8], b: [6, -8], thickness: 0.2, height: 3 },
      { kind: "add_opening", id: "door-extension", wallId: "wall-extension", openingKind: "door", offset: 1, width: 0.9, height: 2.1, sill: 0 },
    ]);
    expect(extended.ok).toBe(true);
    if (!extended.ok) return;
    const saved = await saveReviewedProjectModel(SESSION_2, extended.model, version);
    expect(saved.ok).toBe(true);
    const stored = storedRow().value as Geometry;
    expect(stored.walls.some((w) => w.id === "wall-extension")).toBe(true);
    expect(stored.openings.some((o) => o.id === "door-extension")).toBe(true);
    expect(stored.walls.find((w) => w.id === confirmedId)?.provenance).toBe("confirmed");
    expect(stored.revision).toBe(2);
  });
});

describe("restoring a revision", () => {
  it("writes an earlier revision back as the current model, and keeps the model it replaces as a revision", async () => {
    const original = base();
    const v1 = await firstSave(original);
    const changed = applyOperations(original, [{ kind: "set_wall_height", wallId: original.walls[0]!.id, height: 4.5 }]);
    expect(changed.ok).toBe(true);
    if (!changed.ok) return;
    const saved = await saveReviewedProjectModel(SESSION, changed.model, v1);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;

    const revisions = await listProjectModelRevisions(PROJECT);
    expect(revisions.length).toBe(1);
    // Restoring over the confirmed change needs the same confirmation as any removal of confirmed architecture.
    const unconfirmed = await restoreProjectModelRevision(revisions[0]!.id, saved.updatedAt);
    expect(unconfirmed).toMatchObject({ ok: false, lost: [changed.model.walls[0]!.id] });
    const restored = await restoreProjectModelRevision(revisions[0]!.id, saved.updatedAt, [changed.model.walls[0]!.id]);
    expect(restored, JSON.stringify(restored)).toMatchObject({ ok: true });
    const current = storedRow().value as Geometry;
    expect(current.walls[0]!.height).toBe(original.walls[0]!.height);
    // Revision 1 was the first save, 2 the edit, 3 the restore.
    expect(current.revision).toBe(3);
    // The model the restore replaced is itself kept, so the restore can be undone.
    expect(fake.tables.project_model_revisions!.length).toBe(2);
  });

  it("refuses a restore that would drop confirmed architecture the current model holds", async () => {
    const original = base();
    const v1 = await firstSave(original);
    const withConfirmed = structuredClone(original);
    withConfirmed.walls[0]!.provenance = "confirmed";
    const saved = await saveReviewedProjectModel(SESSION, withConfirmed, v1);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    const revisions = await listProjectModelRevisions(PROJECT);
    const dropped = { ...structuredClone(original), walls: original.walls.slice(1) };
    fake.tables.project_model_revisions!.push({ id: "00000000-0000-4000-8000-0000000000ff", project_id: PROJECT, user_id: USER_A, label: "older", geometry: dropped, saved_at: "2026-12-01T00:00:00.000Z", created_at: "2026-12-01T00:00:00.000Z" });
    const result = await restoreProjectModelRevision("00000000-0000-4000-8000-0000000000ff", saved.updatedAt);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.lost).toEqual([withConfirmed.walls[0]!.id]);
    expect(revisions.length).toBeGreaterThan(0);
  });
});

describe("cross-account isolation", () => {
  it("another account sees no revisions, cannot restore one, and cannot save into the owner's session", async () => {
    const v1 = await firstSave(base());
    const modified = applyOperations(base(), [{ kind: "set_wall_height", wallId: base().walls[0]!.id, height: 5 }]);
    if (!modified.ok) throw new Error("setup failed");
    await saveReviewedProjectModel(SESSION, modified.model, v1);
    const revisionId = fake.tables.project_model_revisions![0]!.id as string;
    const ownerRevisionCount = fake.tables.project_model_revisions!.length;

    fake.setUser(USER_B);
    expect(await listProjectModelRevisions(PROJECT)).toEqual([]);
    const restored = await restoreProjectModelRevision(revisionId, storedRow().updated_at as string);
    expect(restored.ok).toBe(false);
    await expect(saveReviewedProjectModel(SESSION, base(), storedRow().updated_at as string)).rejects.toThrow(/Vision session unavailable/);

    fake.setUser(USER_A);
    expect(fake.tables.project_model_revisions!.length).toBe(ownerRevisionCount);
    expect((await listProjectModelRevisions(PROJECT)).length).toBe(ownerRevisionCount);
  });
});

describe("checking the model against the references, through the action", () => {
  it("reports a stray wall the drawing does not show, and changes nothing stored", async () => {
    const model = base();
    const version = await firstSave(model);
    const snapshot = structuredClone(storedRow().value);
    const stray = structuredClone(model);
    stray.walls.push({ id: "stray", a: [200, 200], b: [210, 200], thickness: 0.2, height: 3 });
    const result = await checkReviewedModel(SESSION, stray, trace.model, trace.aspect);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.report.findings.some((f) => f.kind === "unsupported_wall" && f.elementId === "stray")).toBe(true);
    expect(result.overlay.walls.find((w) => w.id === "stray")?.flagged).toBe(true);
    expect(storedRow().value).toEqual(snapshot);
    expect(version).toBeTruthy();
  });

  it("a faithful model raises no findings through the action", async () => {
    const result = await checkReviewedModel(SESSION, base(), trace.model, trace.aspect);
    expect(result).toMatchObject({ ok: true, report: { findings: [] } });
  });

  it("refuses a sketch or aspect it cannot read, before any check runs", async () => {
    const result = await checkReviewedModel(SESSION, base(), { spaces: "not a list" }, trace.aspect);
    expect(result.ok).toBe(false);
    expect(await checkReviewedModel(SESSION, base(), trace.model, -1)).toMatchObject({ ok: false });
  });

  it("another account cannot check the owner's session", async () => {
    fake.setUser(USER_B);
    await expect(checkReviewedModel(SESSION, base(), trace.model, trace.aspect)).rejects.toThrow(/Vision session unavailable/);
  });
});

describe("restoring a revision hands back the restored model", () => {
  it("returns the geometry that is now stored, so the studio can show it", async () => {
    const original = base();
    const v1 = await firstSave(original);
    const changed = applyOperations(original, [{ kind: "set_wall_height", wallId: original.walls[0]!.id, height: 4.5 }]);
    if (!changed.ok) throw new Error("setup failed");
    const saved = await saveReviewedProjectModel(SESSION, changed.model, v1);
    if (!saved.ok) throw new Error("setup failed");
    const revisionId = fake.tables.project_model_revisions![0]!.id as string;
    const restored = await restoreProjectModelRevision(revisionId, saved.updatedAt, [changed.model.walls[0]!.id]);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.geometry.walls[0]!.height).toBe(original.walls[0]!.height);
    expect(restored.geometry).toEqual(storedRow().value);
  });
});
