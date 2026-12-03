import { boardCss } from "./board";
import { sheetDimensions, type SheetOrientation, type SheetSize } from "./model";

// Chromium rounds the page box during pagination. Keep the artwork inside it.
const artworkInsetMm = 0.4;

export function sheetPrintDocument(boardMarkup: string, title: string, size: SheetSize, orientation: SheetOrientation) {
  const { width, height } = sheetDimensions(size, orientation);
  const escapedTitle = title.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapedTitle}</title><style>
    ${boardCss}
    @page { size: ${width}mm ${height}mm; margin: 0; }
    html, body { margin: 0; padding: 0; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .vision-sheet-paper { width: ${width - artworkInsetMm}mm; }
    .vision-sheet { min-height: ${height - artworkInsetMm}mm; }
    </style></head><body>${boardMarkup}</body></html>`;
}

export async function printSheet(frame: HTMLIFrameElement, markup: string, size: SheetSize, orientation: SheetOrientation) {
  const { height } = sheetDimensions(size, orientation);
  const signal = AbortSignal.timeout(15_000);
  const loaded = new Promise<void>((resolve, reject) => {
    frame.addEventListener("load", () => resolve(), { once: true, signal });
    signal.addEventListener("abort", () => reject(new Error("The print preview took too long. Check the sheet images and try again.")), { once: true });
  });
  frame.srcdoc = markup;
  document.body.append(frame);
  await loaded;

  const printWindow = frame.contentWindow;
  const printDocument = frame.contentDocument;
  const board = printDocument?.querySelector(".vision-sheet");
  if (!printWindow || !printDocument || !board) throw new Error("The sheet print preview could not open.");
  if ([...printDocument.images].some((image) => !image.naturalWidth)) {
    throw new Error("A sheet image could not load. Replace it and try again.");
  }
  await printDocument.fonts.ready;

  const printableHeight = (height - artworkInsetMm) * (96 / 25.4);
  if (board.getBoundingClientRect().height > printableHeight + 0.05) {
    throw new Error("The sheet content exceeds one page. Shorten the text, remove an image, or rotate the sheet.");
  }
  printWindow.addEventListener("afterprint", () => frame.remove(), { once: true });
  printWindow.focus();
  printWindow.print();
}
