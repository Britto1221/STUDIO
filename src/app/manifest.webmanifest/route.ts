import { serveLibreChatDistFile } from "@/features/librechat-integration/serve-dist";

export async function GET() {
  return serveLibreChatDistFile(["manifest.webmanifest"]);
}
