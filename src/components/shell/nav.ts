import { LayoutGrid, Ruler, FolderKanban, ScanEye, Settings } from "lucide-react";

export const NAV = [
  { href: "/app", label: "Studio", icon: LayoutGrid, exact: true },
  { href: "/app/measure", label: "Measure", icon: Ruler },
  { href: "/app/projects", label: "Workspace", icon: FolderKanban },
  { href: "/app/vision", label: "Vision", icon: ScanEye },
] as const;

export const SETTINGS_NAV = { href: "/app/settings", label: "Settings", icon: Settings } as const;

export function isActive(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}
