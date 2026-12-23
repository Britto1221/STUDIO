"use client";

import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { FolderKanban, MessageSquare, Plus, Ruler, ScanEye } from "lucide-react";
import { NAV, SETTINGS_NAV } from "./nav";
import { CALCULATORS } from "@/features/calculators/registry";
import { supabaseBrowser } from "@/lib/supabase/client";

const EVENT = "sk:command-palette";
export const openCommandPalette = () => window.dispatchEvent(new Event(EVENT));

type Recent = {
  projects: { id: string; name: string }[];
  sessions: { id: string; title: string }[];
  conversations: { id: string; title: string }[];
};

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [recent, setRecent] = useState<Recent>({ projects: [], sessions: [], conversations: [] });
  const [loadState, setLoadState] = useState<{ loading: boolean; error: boolean }>({ loading: false, error: false });

  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => {
          const next = !o;
          if (next) setLoadState({ loading: true, error: false });
          return next;
        });
      }
    };
    const onOpen = () => {
      setLoadState({ loading: true, error: false });
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const sb = supabaseBrowser();
    Promise.all([
      sb.from("projects").select("id,name").neq("status", "archived").order("updated_at", { ascending: false }).limit(8),
      sb.from("vision_sessions").select("id,title").order("updated_at", { ascending: false }).limit(5),
      sb.from("conversations").select("id,title").eq("archived", false).order("updated_at", { ascending: false }).limit(8),
    ]).then(([p, s, c]) => {
      if (cancelled) return;
      setRecent({ projects: p.data ?? [], sessions: s.data ?? [], conversations: c.data ?? [] });
      setLoadState({ loading: false, error: Boolean(p.error || s.error || c.error) });
    }).catch(() => {
      if (!cancelled) setLoadState({ loading: false, error: true });
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const go = useCallback(
    (href: string) => {
      setOpen(false);
      router.push(href);
    },
    [router],
  );

  if (!open) return null;

  const item = "flex h-10 cursor-pointer items-center gap-3 rounded-md px-3 text-sm text-ink data-[selected=true]:bg-surface";
  const group = "px-1 pb-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-ink-faint";

  return (
    <dialog ref={dialog} aria-label="Jump to" onClose={() => setOpen(false)}
      onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}
      className="fixed inset-x-0 top-[12vh] mx-auto w-[calc(100%-2rem)] max-w-lg overflow-visible border-0 bg-transparent p-0 backdrop:bg-ink/30">
      <Command
        label="Jump to"
        className="rise-in w-full max-w-lg overflow-hidden rounded-lg border border-line bg-raised shadow-[0_16px_48px_-12px_rgb(0_0_0/0.25)]"
      >
        <Command.Input autoFocus placeholder="Search pages, calculators, projects…" className="h-12 w-full border-b border-line bg-transparent px-4 text-[15px] outline-none placeholder:text-ink-faint" />
        <Command.List className="max-h-[50vh] overflow-y-auto p-1">
          {loadState.loading ? <p className="px-4 py-2 text-xs text-ink-muted" role="status">Loading recent workspace items…</p> : null}
          {loadState.error ? <p className="px-4 py-2 text-xs text-danger" role="status">Some workspace items could not be loaded.</p> : null}
          <Command.Empty className="px-4 py-6 text-sm text-ink-muted">Nothing matches.</Command.Empty>
          <Command.Group heading="Go to" className={group}>
            {[...NAV, SETTINGS_NAV].map((n) => (
              <Command.Item key={n.href} value={`go ${n.label}`} onSelect={() => go(n.href)} className={item}>
                <n.icon className="size-4 text-ink-faint" /> {n.label}
              </Command.Item>
            ))}
            <Command.Item value="new project create" onSelect={() => go("/app/projects?new=1")} className={item}>
              <Plus className="size-4 text-ink-faint" /> New project
            </Command.Item>
            <Command.Item value="new vision session upload image" onSelect={() => go("/app/vision?new=1")} className={item}>
              <Plus className="size-4 text-ink-faint" /> New Vision session
            </Command.Item>
          </Command.Group>
          {recent.conversations.length > 0 && (
            <Command.Group heading="Conversations" className={group}>
              {recent.conversations.map((c) => (
                <Command.Item key={c.id} value={`chat conversation ${c.title} ${c.id}`} onSelect={() => go(`/app?c=${c.id}`)} className={item}>
                  <MessageSquare className="size-4 text-ink-faint" /> {c.title}
                </Command.Item>
              ))}
            </Command.Group>
          )}
          {recent.projects.length > 0 && (
            <Command.Group heading="Projects" className={group}>
              {recent.projects.map((p) => (
                <Command.Item key={p.id} value={`project ${p.name} ${p.id}`} onSelect={() => go(`/app/projects/${p.id}`)} className={item}>
                  <FolderKanban className="size-4 text-ink-faint" /> {p.name}
                </Command.Item>
              ))}
            </Command.Group>
          )}
          {recent.sessions.length > 0 && (
            <Command.Group heading="Vision sessions" className={group}>
              {recent.sessions.map((s) => (
                <Command.Item key={s.id} value={`vision ${s.title} ${s.id}`} onSelect={() => go(`/app/vision/${s.id}`)} className={item}>
                  <ScanEye className="size-4 text-ink-faint" /> {s.title}
                </Command.Item>
              ))}
            </Command.Group>
          )}
          <Command.Group heading="Calculators" className={group}>
            {CALCULATORS.map((c) => (
              <Command.Item key={c.slug} value={`calc ${c.name} ${c.keywords.join(" ")}`} onSelect={() => go(`/app/measure/${c.slug}`)} className={item}>
                <Ruler className="size-4 text-ink-faint" /> {c.name}
                <span className="ml-auto text-xs text-ink-faint">{c.group}</span>
              </Command.Item>
            ))}
          </Command.Group>
        </Command.List>
      </Command>
    </dialog>
  );
}
