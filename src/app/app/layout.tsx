import { AppShell } from "@/components/shell/app-shell";
import { requireUser } from "@/lib/supabase/server";
import { signOut } from "@/features/auth/actions";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const { user, supabase } = await requireUser();
  const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
  return (
    <AppShell displayName={profile?.display_name ?? user.email ?? "Signed in"} signOut={signOut}>
      {children}
    </AppShell>
  );
}
