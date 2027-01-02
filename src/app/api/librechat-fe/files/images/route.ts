import { handleFileUpload } from "@/lib/files/upload-handler";
import { DELETE as deleteFiles, GET as getFiles } from "@/app/api/librechat-fe/files/route";

export async function GET(request: Request) {
  return getFiles(request);
}

export async function POST(request: Request) {
  return handleFileUpload(request);
}

export async function DELETE(request: Request) {
  return deleteFiles(request);
}
