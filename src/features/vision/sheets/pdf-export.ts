import { sheetDimensions, type SheetOrientation, type SheetSize } from "./model";

/** A single-page PDF containing the exported sheet at its chosen physical size. */
export async function sheetPdf(image: Blob, size: SheetSize, orientation: SheetOrientation): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const { width, height } = sheetDimensions(size, orientation);
  const document = new jsPDF({ orientation, unit: "mm", format: [width, height], compress: true });
  document.addImage(new Uint8Array(await image.arrayBuffer()), "PNG", 0, 0, width, height, undefined, "FAST");
  return document.output("blob");
}
