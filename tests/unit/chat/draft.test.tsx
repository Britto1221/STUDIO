/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatWorkspace } from "@/components/chat/chat-workspace";

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("chat draft recovery", () => {
  it("restores unsent text for the same user and conversation without exposing it to another user", async () => {
    const first = render(<ChatWorkspace userId="user-a" initialConversationId="conv-a" />);
    fireEvent.change(screen.getByLabelText("Message Studio"), { target: { value: "Keep this design brief" } });
    first.unmount();
    const second = render(<ChatWorkspace userId="user-a" initialConversationId="conv-a" />);
    await waitFor(() => expect((screen.getByLabelText("Message Studio") as HTMLTextAreaElement).value).toBe("Keep this design brief"));
    second.unmount();
    render(<ChatWorkspace userId="user-b" initialConversationId="conv-a" />);
    expect((screen.getByLabelText("Message Studio") as HTMLTextAreaElement).value).toBe("");
  });

  it("restores submitted text after a failed request", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Offline")));
    render(<ChatWorkspace userId="user-a" />);
    fireEvent.change(screen.getByLabelText("Message Studio"), { target: { value: "A museum brief" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect((screen.getByLabelText("Message Studio") as HTMLTextAreaElement).value).toBe("A museum brief"));
    expect(localStorage.getItem("studio:chat-draft:user-a:new")).toBe("A museum brief");
  });

  it("cancels the pending request and restores a multiline draft", async () => {
    const fetchTurn = vi.fn((_url: string, { signal }: RequestInit) => new Promise<Response>((_resolve, reject) => {
      signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
    }));
    vi.stubGlobal("fetch", fetchTurn);
    render(<ChatWorkspace userId="user-a" />);

    const prompt = "Review the north elevation\nPreserve the window rhythm.";
    fireEvent.change(screen.getByRole("textbox", { name: "Message Studio" }), { target: { value: prompt } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop response" }));

    expect(await screen.findByText("Response stopped.")).toBeTruthy();
    expect(fetchTurn).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("studio:chat-draft:user-a:new")).toBe(prompt);
  });
});
