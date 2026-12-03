import type { Metadata } from "next";
import { AuthFrame } from "@/features/auth/auth-frame";
import { LoginForm } from "@/features/auth/auth-forms";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  return (
    <AuthFrame title="Sign in" subtitle="This is a private studio. Accounts are created by invitation only.">
      <LoginForm next={next} linkError={sp.error === "link"} />
    </AuthFrame>
  );
}
