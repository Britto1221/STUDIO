import { serveLibreChatDistFile } from "@/features/librechat-integration/serve-dist";

export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  return serveLibreChatDistFile(["assets", ...path], {
    cacheControl: "public, max-age=31536000, immutable",
  });
}
