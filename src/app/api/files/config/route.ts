import { NextResponse } from "next/server";

const SUPPORTED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "model/gltf+json",
  "model/gltf-binary",
  "model/obj",
];

const ENDPOINT_CONFIG = {
  fileLimit: 10,
  fileSizeLimit: 25 * 1024 * 1024,
  totalSizeLimit: 100 * 1024 * 1024,
  supportedMimeTypes: SUPPORTED_MIME_TYPES,
};

export async function GET() {
  return NextResponse.json({
    endpoints: {
      default: ENDPOINT_CONFIG,
      Studio: ENDPOINT_CONFIG,
      openAI: ENDPOINT_CONFIG,
      anthropic: ENDPOINT_CONFIG,
    },
    serverFileSizeLimit: 25 * 1024 * 1024,
    avatarSizeLimit: 5 * 1024 * 1024,
  });
}
