"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "./dialog";
import { ProjectForm } from "./project-form";

export function NewProjectButton({ userId, defaultOpen, defaultStarter, variant = "primary", label = "New project" }: {
  userId: string;
  defaultOpen?: boolean;
  defaultStarter?: boolean;
  variant?: "primary" | "secondary";
  label?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(!!defaultOpen);
  function close() {
    setOpen(false);
    if (defaultOpen) router.replace("/app/projects");
  }
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}><Plus />{label}</Button>
      <Dialog open={open} onClose={close} title="New project" className="w-[min(46rem,calc(100vw-1.5rem))]">
        <ProjectForm userId={userId} defaultStarter={defaultStarter} onDone={close} />
      </Dialog>
    </>
  );
}
