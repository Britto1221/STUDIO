import { requireUser } from "@/lib/supabase/server";

/**
 * Shell-free layout for `/app/**`.
 * LibreChat at `/librechat-app/` is Studio's sole application frontend — no competing
 * native Studio sidebar, header, or mobile bottom navigation is rendered here.
 * Individual preserved utility views (such as `/app/artifacts/[id]`) still enforce auth.
 */
export default async function AppLayout({ children }: LayoutProps<"/app">) {
  await requireUser();
  return <>{children}</>;
}
