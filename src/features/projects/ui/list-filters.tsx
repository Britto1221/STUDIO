"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Select } from "@/components/ui/field";
import { PROJECT_STATUSES } from "@/types/db";
import { STATUS_LABEL } from "./bits";

export function ListFilters() {
  const router = useRouter();
  const sp = useSearchParams();
  function set(key: string, value: string) {
    const next = new URLSearchParams(sp.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    next.delete("new");
    router.replace(`/app/projects${next.size ? `?${next}` : ""}`);
  }
  return (
    <div className="flex flex-wrap items-center gap-3 pb-4">
      <label className="flex items-center gap-2 text-sm text-ink-muted">
        Sort
        <Select className="w-44" value={sp.get("sort") ?? "updated"} onChange={(e) => set("sort", e.target.value === "updated" ? "" : e.target.value)}>
          <option value="updated">Recently updated</option>
          <option value="submission">Submission date</option>
        </Select>
      </label>
      <label className="flex items-center gap-2 text-sm text-ink-muted">
        Status
        <Select className="w-40" value={sp.get("status") ?? ""} onChange={(e) => set("status", e.target.value)}>
          <option value="">All active</option>
          {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </Select>
      </label>
      <label className="flex min-h-10 items-center gap-2 text-sm text-ink-muted">
        <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={sp.get("archived") === "1"} onChange={(e) => set("archived", e.target.checked ? "1" : "")} />
        Show archived
      </label>
    </div>
  );
}
