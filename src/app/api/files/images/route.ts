import { handleFileUpload } from "@/lib/files/upload-handler";

export async function POST(request: Request) {
  return handleFileUpload(request);
}
