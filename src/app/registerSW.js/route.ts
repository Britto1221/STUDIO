export async function GET() {
  return new Response("// Service worker disabled in Studio integration mount\n", {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
