import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/account/export/route";

const mocks = vi.hoisted(() => ({ from: vi.fn(), list: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  currentUser: async () => ({ id: "owner", email: "owner@example.invalid" }),
  supabaseServer: async () => ({ from: mocks.from }),
}));
vi.mock("@/lib/storage", () => ({ listAllObjects: mocks.list }));

it("streams an owner-scoped JSON export beyond the fixed response limit", async () => {
  const history = Array.from({ length: 1001 }, (_, id) => ({ id, detail: "drawing ".repeat(610) }));
  mocks.list.mockResolvedValue(["owner/vision/source.png"]);
  mocks.from.mockImplementation((table: string) => {
    const query = {
      select: () => query,
      eq: (field: string, value: string) => {
        expect([field, value]).toEqual([table === "profiles" ? "id" : "user_id", "owner"]);
        return query;
      },
      order: () => query,
      maybeSingle: async () => ({ data: { id: "owner" } }),
      range: async (from: number, to: number) => ({ data: table === "vision_sessions" ? history.slice(from, to + 1) : [] }),
    };
    return query;
  });
  const response = await GET();
  expect(response.headers.get("Content-Length")).toBeNull();
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  const bytes = await response.bytes();
  expect(bytes.length).toBeGreaterThan(4_500_000);
  const data = JSON.parse(new TextDecoder().decode(bytes));
  expect(data.vision_sessions.map(({ id }: { id: number }) => id)).toEqual(history.map(({ id }) => id));
  expect(data.conversations).toEqual([]);
  expect(data.chat_messages).toEqual([]);
  expect(data.artifacts).toEqual([]);
  expect(data.project_model_revisions).toEqual([]);
  expect(data.storageObjects).toEqual(["owner/vision/source.png"]);
});
