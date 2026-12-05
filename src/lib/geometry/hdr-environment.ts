import { DataTexture, EquirectangularReflectionMapping, LinearFilter, LinearSRGBColorSpace, RGBAFormat } from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

export const MAX_HDR_BYTES = 24 * 1024 * 1024;

function hasCompleteScanlines(data: Uint8Array, width: number, height: number) {
  let offset = 0;
  for (let y = 0; y < height; y++) {
    if (data[offset++] !== 2 || data[offset++] !== 2 || data[offset++] * 256 + data[offset++] !== width) return false;
    for (let channel = 0; channel < 4; channel++) {
      let remaining = width;
      while (remaining > 0) {
        const marker = data[offset++];
        const count = marker > 128 ? marker - 128 : marker;
        if (!count || count > remaining) return false;
        offset += marker > 128 ? 1 : count;
        if (offset > data.length) return false;
        remaining -= count;
      }
    }
  }
  return offset === data.length;
}

/** Validate allocation limits before passing an untrusted local image to the RGBE decoder. */
export function decodeHdrEnvironment(buffer: ArrayBuffer, maxEdge: number) {
  if (buffer.byteLength > MAX_HDR_BYTES) throw new Error("Choose a Radiance HDR environment under 24 MB.");
  const header = new TextDecoder("iso-8859-1").decode(buffer.slice(0, 4096));
  const match = header.match(/^-Y[ \t]+(\d+)[ \t]+\+X[ \t]+(\d+)[ \t]*\r?\n/m);
  if (!/^#\?(RADIANCE|RGBE)\r?\n/.test(header) || !/^FORMAT=32-bit_rle_rgbe\r?$/m.test(header) || !match) {
    throw new Error("Choose an equirectangular Radiance .hdr image.");
  }
  const height = Number(match[1]), width = Number(match[2]);
  if (width !== 2 * height || height < 2 || width > maxEdge) {
    throw new Error(`Choose a 2:1 HDR image no wider than ${maxEdge} pixels on this device.`);
  }
  const payload = new Uint8Array(buffer, (match.index ?? 0) + match[0].length);
  const rle = width >= 8 && payload[0] === 2 && payload[1] === 2 && !(payload[2] & 0x80);
  if (rle ? !hasCompleteScanlines(payload, width, height) : payload.length !== width * height * 4) {
    throw new Error("The HDR pixel data is incomplete.");
  }
  const image = new HDRLoader().parse(buffer);
  if (image.width !== width || image.height !== height || image.data?.length !== width * height * 4) {
    throw new Error("The HDR pixel data did not match its declared size.");
  }
  const texture = new DataTexture(image.data, width, height, RGBAFormat, image.type);
  texture.mapping = EquirectangularReflectionMapping;
  texture.colorSpace = LinearSRGBColorSpace;
  texture.flipY = true;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
