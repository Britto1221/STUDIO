"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Lock, ArrowLeft } from "lucide-react";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setError(json.error ?? "Sign-in failed.");
        return;
      }
      router.push("/admin");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F5F4F0] px-4 py-12 text-[#1D201D]">
      <div className="w-full max-w-sm rounded-2xl border border-[#E5E2DA] bg-white p-7 shadow-[0_2px_10px_rgba(23,23,23,0.04)]">
        <div className="mb-6 flex items-center gap-3">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#263D32] text-[#F8F6F0]">
            <Lock className="h-4 w-4" />
          </span>
          <div>
            <h1 className="font-display text-lg font-normal text-[#1D201D]">Control Centre</h1>
            <p className="text-xs text-[#6B6860]">Owner authentication required</p>
          </div>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="admin-email" className="mb-1 block text-xs font-medium text-[#4A4842]">
              Admin Email
            </label>
            <input
              id="admin-email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@example.com"
              className="w-full rounded-lg border border-[#D7D3C8] bg-[#FCFBF8] px-3 py-2 text-sm text-[#1D201D] focus:border-[#263D32] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="admin-password" className="mb-1 block text-xs font-medium text-[#4A4842]">
              Admin Password
            </label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full rounded-lg border border-[#D7D3C8] bg-[#FCFBF8] px-3 py-2 text-sm text-[#1D201D] focus:border-[#263D32] focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-[#E3C1BA] bg-[#F3E4E0] px-3 py-2 text-xs text-[#9A483A]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#263D32] px-4 py-2.5 text-sm font-medium text-[#F8F6F0] hover:bg-[#1E3128] disabled:opacity-60"
          >
            {submitting ? "Verifying…" : "Sign in to Control Centre"}
          </button>
        </form>

        <div className="mt-5 border-t border-[#EFECE4] pt-4 text-center">
          <Link
            href="/app"
            className="inline-flex items-center gap-1.5 text-xs text-[#6B6860] hover:text-[#263D32]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Return to Studio Chat
          </Link>
        </div>
      </div>
    </div>
  );
}
