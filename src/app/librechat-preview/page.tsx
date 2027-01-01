import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * Compatibility redirect: Studio now serves the official MIT-licensed LibreChat
 * frontend exclusively at /app.
 */
export default function LibreChatPreviewRedirect() {
  redirect("/app");
}
