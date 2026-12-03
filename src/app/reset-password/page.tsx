import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/features/auth/auth-frame";
import { NewPasswordForm } from "@/features/auth/auth-forms";
import { currentUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Set password" };

export default async function ResetPasswordPage() {
  if (!(await currentUser())) redirect("/login?error=link");
  return (
    <AuthFrame title="Set a password" subtitle="Choose the password you will use to sign in to Studio K.">
      <NewPasswordForm />
    </AuthFrame>
  );
}
