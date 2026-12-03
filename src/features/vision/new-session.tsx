"use client";

import { ArrowRight } from "lucide-react";
import { useActionState } from "react";
import { unstable_rethrow } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { createVisionSession } from "./actions";

export function NewVisionForm({ projects, initialProject }: {
  projects: { id: string; name: string }[];
  initialProject?: string;
}) {
  const [error, submit, pending] = useActionState(async (_previous: string, data: FormData) => {
    try {
      await createVisionSession(data);
      return "";
    } catch (reason) {
      unstable_rethrow(reason);
      return "Could not create this session. Check the title and try again.";
    }
  }, "");
  return (
    <form action={submit} className="grid gap-4 p-4">
      <Field label="Session name">
        {(id) => <Input id={id} name="title" placeholder="Courtyard elevation" required maxLength={160} />}
      </Field>
      {projects.length > 0 ? (
        <Field label="Project (optional)">
          {(id) => <Select id={id} name="projectId" defaultValue={initialProject ?? ""}>
            <option value="">Independent session</option>
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </Select>}
        </Field>
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button type="submit" variant="primary" disabled={pending} className="justify-self-start">
        {pending ? "Creating…" : "Start session"} <ArrowRight aria-hidden />
      </Button>
    </form>
  );
}
