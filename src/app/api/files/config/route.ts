import { NextResponse } from "next/server";
import {
  UPLOAD_AVATAR_SIZE_LIMIT,
  UPLOAD_FILE_SIZE_LIMIT,
  uploadEndpointConfig,
} from "@/lib/files/config";

export function GET() {
  return NextResponse.json({
    endpoints: {
      default: uploadEndpointConfig,
      Studio: uploadEndpointConfig,
      openAI: uploadEndpointConfig,
      anthropic: uploadEndpointConfig,
    },
    serverFileSizeLimit: UPLOAD_FILE_SIZE_LIMIT,
    avatarSizeLimit: UPLOAD_AVATAR_SIZE_LIMIT,
  });
}
