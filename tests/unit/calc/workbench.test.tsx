// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { saveCalculation, setCalculatorFavourite } from "@/features/calculators/actions";
import { calculatorBySlug } from "@/features/calculators/registry";
import { Workbench } from "@/features/calculators/workbench";

vi.mock("@/features/calculators/actions", () => ({
  saveCalculation: vi.fn().mockResolvedValue({ ok: true, id: "entry-1" }),
  setCalculatorFavourite: vi.fn().mockResolvedValue({ ok: true }),
}));

afterEach(cleanup);

it("validates a scale calculation, saves it, and attaches the saved entry to a project", async () => {
  render(<Workbench calculator={calculatorBySlug("scale-convert")!} favourite={false} system="metric"
    projects={[{ id: "project-1", name: "Library" }]} />);

  fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
  const length = screen.getByRole("spinbutton", { name: "Length" });
  expect(length.getAttribute("aria-invalid")).toBe("true");
  fireEvent.change(length, { target: { value: "5.5" } });
  fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
  expect(screen.getByText("55 mm", { exact: true })).toBeTruthy();

  fireEvent.change(screen.getByLabelText("Result name (optional)"), { target: { value: "Library bay" } });
  fireEvent.click(screen.getByRole("button", { name: "Save to history" }));
  await screen.findByText("Calculation saved to history.");
  expect(saveCalculation).toHaveBeenLastCalledWith(expect.objectContaining({ calculator: "scale-convert", label: "Library bay", projectId: null }));

  fireEvent.change(screen.getByLabelText("Project", { exact: true }), { target: { value: "project-1" } });
  fireEvent.click(screen.getByRole("button", { name: "Attach to project" }));
  await screen.findByText("Calculation attached to project and saved in history.");
  expect(saveCalculation).toHaveBeenLastCalledWith(expect.objectContaining({ entryId: "entry-1", projectId: "project-1" }));

  const favourite = screen.getByRole("button", { name: "Favourite" });
  fireEvent.click(favourite);
  await waitFor(() => expect(favourite.getAttribute("aria-pressed")).toBe("true"));
  expect(setCalculatorFavourite).toHaveBeenCalledWith("scale-convert", true);

  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  expect(screen.getByText("No result yet")).toBeTruthy();
});
