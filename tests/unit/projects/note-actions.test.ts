import { expect, it, vi } from "vitest";
import { saveNote } from "@/features/projects/actions";

const query = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  maybeSingle: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  requireUser: async () => ({ user: { id: "00000000-0000-4000-8000-000000000001" }, supabase: query }),
}));

it("guards autosaves by note owner and exact version and reports a stale save", async () => {
  const id = "00000000-0000-4000-8000-000000000002";
  const expected = "2026-12-03T10:00:02.123456+00:00";
  query.maybeSingle.mockResolvedValue({ data: null, error: null });
  await expect(saveNote(id, { title: "Site", body: "New detail" }, expected)).resolves.toEqual({
    ok: false, error: "This note changed elsewhere or was deleted. Reload it before saving.",
  });
  expect(query.from).toHaveBeenCalledWith("project_notes");
  expect(query.eq.mock.calls).toEqual([
    ["id", id], ["user_id", "00000000-0000-4000-8000-000000000001"], ["updated_at", expected],
  ]);
  expect(query.maybeSingle).toHaveBeenCalledOnce();
});
