import { describe, expect, it } from "vitest";
import { DataUtils, EquirectangularReflectionMapping, HalfFloatType, LinearSRGBColorSpace } from "three";
import { decodeHdrEnvironment } from "@/lib/geometry/hdr-environment";

function image(width: number, height: number, pixels: number[]) {
  const header = new TextEncoder().encode(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`);
  const buffer = new Uint8Array(header.length + pixels.length);
  buffer.set(header);
  buffer.set(pixels, header.length);
  return buffer.buffer;
}

describe("local HDR environments", () => {
  it("preserves linear scene radiance above 1 for equirectangular lighting", () => {
    const pixels = Array.from({ length: 8 }, () => [255, 128, 64, 130]).flat();
    const texture = decodeHdrEnvironment(image(4, 2, pixels), 2048);
    expect(texture.mapping).toBe(EquirectangularReflectionMapping);
    expect(texture.colorSpace).toBe(LinearSRGBColorSpace);
    expect(texture.type).toBe(HalfFloatType);
    const pixelsDecoded = texture.image.data;
    if (!pixelsDecoded) throw new Error("Expected decoded HDR pixel data.");
    expect(DataUtils.fromHalfFloat(pixelsDecoded[0])).toBeCloseTo(4);
    texture.dispose();
  });

  it("rejects overlarge declarations, invalid aspect ratios and truncated scanlines", () => {
    expect(() => decodeHdrEnvironment(image(8192, 4096, []), 2048)).toThrow(/2048 pixels/);
    expect(() => decodeHdrEnvironment(image(5, 2, []), 2048)).toThrow(/2:1/);
    expect(() => decodeHdrEnvironment(image(8, 4, [2, 2, 0, 8, 136, 255]), 2048)).toThrow(/incomplete/);
  });
});
