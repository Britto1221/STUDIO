/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GenUiRenderer } from "@/components/chat/gen-ui/cards";
import { ChatComposer } from "@/components/chat/composer";
import { StudioMascot } from "@/components/chat/mascot";
import { runCalculatorBlock } from "@/lib/chat/calc-runner";
import { runChatOrchestrator } from "@/lib/chat/orchestrator";
import { compileConstruction } from "@/lib/vision/construction";
import { benchmarks } from "../../fixtures/architecture/benchmarks";
import type { GenUiBlock } from "@/lib/chat/schema";

afterEach(() => {
  cleanup();
});

describe("Chat GenUI Components & Mascot", () => {
  it("renders interactive calculator block and updates results immediately when an input changes", () => {
    const calc = runCalculatorBlock("staircase", { rise: 3200, desiredRiser: 165, tread: 280, width: 1200, layout: "dog-legged" });
    expect(calc).not.toBeNull();
    render(<GenUiRenderer block={calc!} />);
    expect(screen.getByText(/Staircase/i)).toBeTruthy();

    const riseInput = screen.getByLabelText(/Floor height/i) as HTMLInputElement;
    fireEvent.change(riseInput, { target: { value: "4000" } });
    expect(screen.getByText(/24 risers/i)).toBeTruthy();
  });

  it("renders 3D artifact card with static image preview, zero inline canvas, and opens viewer on click", async () => {
    const res = await runChatOrchestrator({
      message: "Design a single-storey courtyard gallery pavilion",
      geminiSynthesis: async ({ toolContext }) => {
        const compiled = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
        if (!compiled.geometry) throw new Error(compiled.issues.join("; "));
        toolContext.model = compiled.geometry;
        return { replyText: "Model compiled.", usedTools: [] };
      },
    });
    const modelBlock = res.blocks.find((b) => b.type === "artifact_3d");
    expect(modelBlock).toBeDefined();

    const onOpen3d = vi.fn();
    const { container } = render(<GenUiRenderer block={modelBlock!} onOpen3d={onOpen3d} />);

    // Confirm zero live WebGL canvas inside chat cards.
    expect(container.querySelectorAll("canvas").length).toBe(0);
    const img = screen.getByRole("img", { name: /3D architectural preview/i });
    expect(img.getAttribute("src")).toMatch(/^data:image\/svg\+xml/);

    fireEvent.click(screen.getByRole("button", { name: /Open .* in interactive 3D viewer/i }));
    expect(onOpen3d).toHaveBeenCalledTimes(1);
  });

  it("handles unknown block types cleanly with a graceful fallback", () => {
    const unknownBlock = { type: "experimental_widget" } as unknown as GenUiBlock;
    render(<GenUiRenderer block={unknownBlock} />);
    expect(screen.getByText(/Unsupported interactive card type/i)).toBeTruthy();
  });

  it("opens attachment & tool sheet from the composer + button", () => {
    const { container } = render(
      <ChatComposer
        value=""
        onChange={vi.fn()}
        attachments={[]}
        onAttachmentsChange={vi.fn()}
        onToolPreferenceChange={vi.fn()}
        sending={false}
        onSend={vi.fn()}
        onStop={vi.fn()}
      />,
    );

    const sheet = container.querySelector("dialog")!;
    sheet.showModal = vi.fn(() => sheet.setAttribute("open", ""));
    expect(screen.getByRole("textbox", { name: "Message Studio" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open attachments and tools" }));
    expect(screen.getByRole("dialog", { name: "Attachments and architectural tools" })).toBeTruthy();
    expect(screen.getByText("Camera")).toBeTruthy();
    expect(screen.getByText("Staircase")).toBeTruthy();
  });

  it("renders mascot SVG cleanly across mood states", () => {
    const { container, rerender } = render(<StudioMascot state="idle" />);
    expect(container.querySelector("svg")).toBeTruthy();
    rerender(<StudioMascot state="thinking" />);
    expect(container.querySelector("svg")).toBeTruthy();
    rerender(<StudioMascot state="error" />);
    expect(container.querySelector("svg")).toBeTruthy();
  });
});
