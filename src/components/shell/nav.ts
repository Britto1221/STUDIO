import { MessageCircle, Folder, Layers, Settings } from "lucide-react";

export const NAV = [
  { href: "/app", label: "Chat", icon: MessageCircle, exact: true },
  { href: "/app/projects", label: "Projects", icon: Folder },
  { href: "/app/artifacts", label: "Artifacts", icon: Layers },
] as const;

export const SETTINGS_NAV = { href: "/app/settings", label: "Settings", icon: Settings } as const;

export function isActive(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}
