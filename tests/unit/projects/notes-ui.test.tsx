/** @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NotesPanel } from "@/features/projects/ui/notes";

const mocks = vi.hoisted(() => ({ save: vi.fn(), create: vi.fn(), remove: vi.fn() }));

vi.mock("@/features/projects/actions", () => ({
  saveNote: mocks.save,
  createNote: mocks.create,
  deleteNote: mocks.remove,
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("debounces edits and saves a change typed during an in-flight autosave against the new version", async () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const original = "2026-12-03T10:00:00+00:00";
  const first = "2026-12-03T10:00:03+00:00";
  const second = "2026-12-03T10:00:05+00:00";
  let finishFirst: ((result: { ok: true; updated_at: string }) => void) | undefined;
  mocks.save.mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve; }))
    .mockResolvedValueOnce({ ok: true, updated_at: second });
  render(<NotesPanel projectId={id} initialNotes={[{ id, title: "Site", body: "Concept sketch", updated_at: original }]} />);

  const field = screen.getByRole("textbox", { name: /^Note$/ });
  fireEvent.change(field, { target: { value: "A" } });
  fireEvent.change(field, { target: { value: "East entrance" } });
  expect(mocks.save).not.toHaveBeenCalled();
  await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
  expect(mocks.save).toHaveBeenNthCalledWith(1, id, { title: "Site", body: "East entrance" }, original);

  fireEvent.change(field, { target: { value: "West entrance" } });
  await act(async () => { finishFirst?.({ ok: true, updated_at: first }); });
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2));
  expect(mocks.save).toHaveBeenNthCalledWith(2, id, { title: "Site", body: "West entrance" }, first);
  expect((field as HTMLTextAreaElement).value).toBe("West entrance");
  await waitFor(() => expect(screen.getByText("All changes saved")).toBeTruthy());
});
