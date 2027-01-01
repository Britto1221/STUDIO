"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { changePassword, deleteAllData, setAiEnabled, setMemoryEnabled, updateProfile, updateTheme, type ActionResult } from "./actions";
import { signOut } from "@/features/auth/actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { cn, formatDate } from "@/lib/utils";

type Theme = "system" | "light" | "dark";

/** Runs a server action, surfaces its error as a toast and reports success. */
function useRun() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>, success?: string, onOk?: () => void) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        if (success) toast.success(success);
        onOk?.();
      } else toast.error(res.error);
    });
  return [pending, run] as const;
}

export function ProfileForm({ displayName, units }: { displayName: string; units: "metric" | "imperial" }) {
  const [pending, run] = useRun();
  return (
    <form
      className="flex flex-col gap-4 px-5 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(() => updateProfile({ displayName: String(f.get("name") ?? ""), units: String(f.get("units")) }), "Profile saved");
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Display name" hint="Used in the greeting">
          {(id, d) => <Input id={id} aria-describedby={d} name="name" defaultValue={displayName} maxLength={80} autoComplete="name" />}
        </Field>
        <Field label="Preferred units" hint="Default for calculators that offer both">
          {(id, d) => (
            <Select id={id} aria-describedby={d} name="units" defaultValue={units}>
              <option value="metric">Metric (mm, m)</option>
              <option value="imperial">Imperial (in, ft)</option>
            </Select>
          )}
        </Field>
      </div>
      <Button type="submit" variant="primary" disabled={pending} className="self-start">{pending ? "Saving…" : "Save profile"}</Button>
    </form>
  );
}

export function ThemePicker({ theme }: { theme: Theme }) {
  const [current, setCurrent] = useState<Theme>(theme);
  const [, run] = useRun();
  const choose = (t: Theme) => {
    setCurrent(t);
    try {
      localStorage.setItem("sk-theme", t);
    } catch {
      // Private mode: the server copy still applies on next sign-in.
    }
    const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    run(() => updateTheme(t));
  };
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex rounded-md border border-line bg-surface p-0.5">
      {(["system", "light", "dark"] as const).map((t) => (
        <button
          key={t}
          type="button"
          role="radio"
          aria-checked={current === t}
          onClick={() => choose(t)}
          className={cn(
            "h-9 min-w-20 rounded-[5px] px-3 text-sm capitalize transition-colors duration-150",
            current === t ? "bg-raised font-medium text-ink shadow-sm" : "text-ink-muted hover:text-ink",
          )}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

export function AiSection({ enabled, consentAt }: { enabled: boolean; consentAt: string | null }) {
  const [pending, run] = useRun();
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <div className="flex flex-col gap-3 px-5 py-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p id="ai-label" className="text-sm font-medium text-ink">AI processing</p>
          <p className="text-sm text-ink-muted">
            {enabled ? `On${consentAt ? `, consent given ${formatDate(consentAt)}` : ""}` : "Off — AI requests are disabled"}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-labelledby="ai-label"
          disabled={pending}
          onClick={() => (enabled ? run(() => setAiEnabled(false), "AI processing turned off") : dialog.current?.showModal())}
          className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors duration-150 before:absolute before:-inset-2 before:content-['']", enabled ? "bg-accent" : "bg-line-strong")}
        >
          <span className={cn("absolute left-0.5 top-0.5 size-5 rounded-full bg-raised transition-transform duration-150 ease-[var(--ease-out)]", enabled && "translate-x-5")} />
        </button>
      </div>
      <p className="max-w-[65ch] text-sm text-ink-muted">
        Turning AI off keeps every other feature working: projects, calculators, image preparation, geometry and prompt export all run without it.
      </p>

      <dialog
        ref={dialog}
        aria-labelledby="ai-dialog-title"
        className="m-auto w-[min(92vw,34rem)] rounded-lg border border-line bg-raised p-0 text-ink backdrop:bg-ink/40"
      >
        <form method="dialog" className="flex flex-col gap-4 p-5">
          <h3 id="ai-dialog-title" className="font-display text-xl">Before you turn AI on</h3>
          <div className="flex flex-col gap-2 text-sm leading-relaxed text-ink-muted">
            <p>
              Native Studio chat, Vision, and agent actions send AI requests, selected project context, and attached or referenced images through OpenRouter to the selected model provider.
            </p>
            <p className="font-medium text-ink">Use only non-confidential material without sensitive or personal data. Prepare private drawings with the manual tools.</p>
            <p>
              Check OpenRouter&apos;s current terms and the selected model provider&apos;s data policy before sending sensitive material.
              You can turn AI off at any time here; consent is cleared when you do.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="submit" variant="ghost">Cancel</Button>
            <Button
              type="submit"
              variant="primary"
              onClick={() => run(() => setAiEnabled(true), "AI processing turned on.")}
            >
              I understand, turn on
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}

export function ConversationalMemorySetting({ enabled }: { enabled: boolean }) {
  const [current, setCurrent] = useState(enabled);
  const [pending, run] = useRun();
  return (
    <div className="flex flex-col gap-3 px-5 py-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p id="memory-label" className="text-sm font-medium text-ink">Automatic conversational memory</p>
          <p className="text-sm text-ink-muted">{current ? "On — useful preferences can be retained and recalled" : "Off — saved memories remain available for review"}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={current}
          aria-labelledby="memory-label"
          disabled={pending}
          onClick={() => run(() => setMemoryEnabled(!current), `Conversational memory turned ${current ? "off" : "on"}`, () => setCurrent(!current))}
          className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors duration-150 before:absolute before:-inset-2 before:content-['']", current ? "bg-accent" : "bg-line-strong")}
        >
          <span className={cn("absolute left-0.5 top-0.5 size-5 rounded-full bg-raised transition-transform duration-150 ease-[var(--ease-out)]", current && "translate-x-5")} />
        </button>
      </div>
      <p className="max-w-[65ch] text-sm text-ink-muted">When disabled, Studio stops extracting and retrieving memories. Existing memories remain until you delete them in <a className="text-accent underline" href="/app/memory">Memory management</a>.</p>
    </div>
  );
}

export function PasswordForm() {
  const [pending, run] = useRun();
  return (
    <form
      className="flex flex-col gap-4 px-4 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        run(() => changePassword({ password: String(f.get("password")), confirm: String(f.get("confirm")) }), "Password changed.", () => form.reset());
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="New password" hint="At least 10 characters.">
          {(id, d) => <Input id={id} aria-describedby={d} name="password" type="password" autoComplete="new-password" required minLength={10} />}
        </Field>
        <Field label="Repeat new password">
          {(id, d) => <Input id={id} aria-describedby={d} name="confirm" type="password" autoComplete="new-password" required minLength={10} />}
        </Field>
      </div>
      <Button type="submit" disabled={pending} className="self-start">{pending ? "Changing…" : "Change password"}</Button>
    </form>
  );
}

export function DeleteSection() {
  const [pending, run] = useRun();
  const [text, setText] = useState("");
  const [deleted, setDeleted] = useState(false);

  if (deleted) {
    return (
      <div className="flex flex-col gap-3 px-4 py-4">
        <Notice tone="accent" title="Your data has been deleted">
          Projects, files, calculator history, Vision sessions and the AI usage record are gone. Your login still exists: ask the owner to
          remove it in the Supabase dashboard if you want it gone too. Sign out now.
        </Notice>
        <form action={signOut}><Button type="submit" variant="primary">Sign out</Button></form>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-3 px-4 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => deleteAllData(text), undefined, () => setDeleted(true));
      }}
    >
      <p className="max-w-[65ch] text-sm text-ink-muted">
        Permanently deletes every project, file, note, calculator entry, Vision session and the AI usage record. This cannot be undone.
        Export your data first if you may want it. Your login is not removed by this.
      </p>
      <Field label={<>Type <span className="font-mono text-danger">DELETE</span> to confirm</>}>
        {(id) => <Input id={id} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" className="max-w-56" />}
      </Field>
      <Button type="submit" variant="danger" disabled={pending || text !== "DELETE"} className="self-start">
        {pending ? "Deleting…" : "Delete all my data"}
      </Button>
    </form>
  );
}
