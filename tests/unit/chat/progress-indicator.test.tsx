// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatProgressIndicator, describeChatActivity, formatElapsed } from "@/components/chat/progress-indicator";
import { MessageList } from "@/components/chat/message-list";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ChatProgressIndicator", () => {
  it("derives honest context-based activity labels without fake steps or percentages", () => {
    expect(describeChatActivity({ phase: "submitting" })).toBe("Sending your message…");
    expect(describeChatActivity({ phase: "opening" })).toBe("Opening saved conversation…");
    expect(describeChatActivity({ phase: "processing", attachmentCount: 2 })).toBe("Reviewing attached images and preparing a response…");
    expect(describeChatActivity({ phase: "processing", toolPreference: "3d" })).toBe("Working with your architectural model…");
    expect(describeChatActivity({ phase: "processing", toolPreference: "staircase" })).toBe("Running architectural calculation…");
    expect(describeChatActivity({ phase: "processing", toolPreference: "palette" })).toBe("Preparing material palette…");
    expect(describeChatActivity({ phase: "processing", toolPreference: "protect" })).toBe("Checking protected reference geometry…");
    expect(describeChatActivity({ phase: "processing", toolPreference: "library" })).toBe("Searching architectural references…");
    expect(describeChatActivity({ phase: "processing", hasActiveModel: true })).toBe("Processing request with your active model…");
    expect(describeChatActivity({ phase: "processing" })).toBe("Processing your request…");
  });

  it("formats elapsed duration cleanly", () => {
    expect(formatElapsed(0)).toBe("0s");
    expect(formatElapsed(12)).toBe("12s");
    expect(formatElapsed(75)).toBe("1m 15s");
  });

  it("renders nothing for terminal or idle states so loaders cannot get stuck", () => {
    for (const phase of ["idle", "completed", "failed", "cancelled"] as const) {
      const { container } = render(<ChatProgressIndicator phase={phase} label="Working…" startedAtMs={null} />);
      expect(container.firstChild).toBeNull();
    }
  });

  it("shows accessible indeterminate status with honest elapsed time and stop hint on long waits", () => {
    vi.useFakeTimers();
    const start = Date.now();
    render(<ChatProgressIndicator phase="processing" label="Working with your architectural model…" startedAtMs={start} />);

    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(status.textContent).toContain("Working with your architectural model…");
    expect(status.textContent).not.toMatch(/\d+%/);

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(status.textContent).toContain("5s");
    expect(status.textContent).toContain("Still working");
    expect(status.textContent).toContain("Stop");
  });

  it("integrates into MessageList when sending and hides cleanly when finished", () => {
    const props = {
      messages: [{
        id: "u1", role: "user" as const, content: "Hello Studio", attachments: [], blocks: [], toolCalls: [], createdAt: "2026-12-23T00:00:00Z",
      }],
      onOpen3d: () => {},
      onPickPrompt: () => {},
      onRetry: () => {},
    };
    const { rerender } = render(<MessageList {...props} sending={true} chatPhase="processing" progressLabel="Processing your request…" />);
    expect(screen.getByRole("status").textContent).toContain("Processing your request…");

    rerender(<MessageList {...props} sending={false} chatPhase="idle" />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
