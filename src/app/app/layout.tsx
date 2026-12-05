import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { requireUser } from "@/lib/supabase/server";
import { signOut } from "@/features/auth/actions";
import { listConversations } from "@/features/chat/store";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const { user, supabase } = await requireUser();
  const [{ data: profile }, conversations] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    listConversations(supabase, 24),
  ]);

  return (
    <Suspense fallback={null}>
      <AppShell
        displayName={profile?.display_name ?? user.email ?? "Signed in"}
        signOut={signOut}
        conversations={conversations}
      >
        {children}
      </AppShell>
    </Suspense>
  );
}
