"use client";

import { useActionState, useState } from "react";
import { requestReset, signIn, updatePassword, type AuthState } from "./actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";

export function LoginForm({ next, linkError }: { next?: string; linkError?: boolean }) {
  const [mode, setMode] = useState<"signin" | "reset">("signin");
  const [state, action, pending] = useActionState<AuthState, FormData>(mode === "signin" ? signIn : requestReset, undefined);

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {linkError && !state && (
        <Notice tone="warn">That link has expired or was already used. Sign in, or request a new reset link.</Notice>
      )}
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      {state?.message && <Notice tone="accent">{state.message}</Notice>}
      <input type="hidden" name="next" value={next ?? "/app"} />
      <Field label="Email">
        {(id, d) => <Input id={id} aria-describedby={d} name="email" type="email" autoComplete="email" required autoFocus />}
      </Field>
      {mode === "signin" && (
        <Field label="Password">
          {(id, d) => <Input id={id} aria-describedby={d} name="password" type="password" autoComplete="current-password" required minLength={8} />}
        </Field>
      )}
      <Button type="submit" variant="primary" size="lg" disabled={pending} className="mt-1">
        {pending ? "Working…" : mode === "signin" ? "Sign in" : "Send reset link"}
      </Button>
      <button
        type="button"
        onClick={() => setMode(mode === "signin" ? "reset" : "signin")}
        className="self-start text-sm text-ink-muted underline-offset-4 hover:text-ink hover:underline"
      >
        {mode === "signin" ? "Forgotten your password?" : "Back to sign in"}
      </button>
    </form>
  );
}

export function NewPasswordForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(updatePassword, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      <Field label="New password" hint="At least 10 characters.">
        {(id, d) => <Input id={id} aria-describedby={d} name="password" type="password" autoComplete="new-password" required minLength={10} autoFocus />}
      </Field>
      <Field label="Repeat password">
        {(id, d) => <Input id={id} aria-describedby={d} name="confirm" type="password" autoComplete="new-password" required minLength={10} />}
      </Field>
      <Button type="submit" variant="primary" size="lg" disabled={pending}>
        {pending ? "Saving…" : "Set password and continue"}
      </Button>
    </form>
  );
}
