/** Shared upload limits and advertised MIME types for every Studio upload surface. */
export const SUPPORTED_UPLOAD_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "model/gltf+json",
  "model/gltf-binary",
  "model/obj",
] as const;

export const UPLOAD_FILE_LIMIT = 10;
export const UPLOAD_FILE_SIZE_LIMIT = 25 * 1024 * 1024;
export const UPLOAD_TOTAL_SIZE_LIMIT = 100 * 1024 * 1024;
export const UPLOAD_AVATAR_SIZE_LIMIT = 5 * 1024 * 1024;

export const uploadEndpointConfig = {
  fileLimit: UPLOAD_FILE_LIMIT,
  fileSizeLimit: UPLOAD_FILE_SIZE_LIMIT,
  totalSizeLimit: UPLOAD_TOTAL_SIZE_LIMIT,
  supportedMimeTypes: [...SUPPORTED_UPLOAD_MIME_TYPES],
};
