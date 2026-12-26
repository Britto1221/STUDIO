import { handleLibreChatCompletions } from "@/features/librechat-integration/completions-handler";

export async function POST(request: Request) {
  return handleLibreChatCompletions(request);
}
