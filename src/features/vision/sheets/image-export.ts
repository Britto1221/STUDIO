import { signedUrl } from "@/lib/storage";
import { supabaseBrowser } from "@/lib/supabase/client";
import { boardCss } from "./board";
import html2canvas from "html2canvas";
import { sheetDimensions, type SheetOrientation, type SheetSize } from "./model";

/** Rasterise the print board at the requested pixels per inch. */
export async function sheetImage(board: HTMLElement, size: SheetSize, orientation: SheetOrientation, dpi: 150 | 200 | 300 = 150, format: "png" | "jpeg" = "png"): Promise<Blob> {
  const { width, height } = sheetDimensions(size, orientation);
  const cssWidth = width * 96 / 25.4;
  const cssHeight = height * 96 / 25.4;
  const copy = board.cloneNode(true) as HTMLElement;
  copy.className = "";
  const images = [...copy.querySelectorAll("img")];
  await Promise.all(images.map(async (image) => {
    try {
      if (image.src.startsWith("blob:")) {
        const source = new Image();
        source.src = image.src;
        await source.decode();
        const canvas = document.createElement("canvas");
        canvas.width = source.naturalWidth;
        canvas.height = source.naturalHeight;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Image unavailable");
        context.drawImage(source, 0, 0);
        image.src = canvas.toDataURL("image/png");
        return;
      }
      let response = await fetch(image.src);
      if (!response.ok) {
        const match = image.src.match(/\/storage\/v1\/object\/sign\/studio\/([^?]+)/);
        if (match) {
          const fresh = await signedUrl(supabaseBrowser(), decodeURIComponent(match[1]));
          if (fresh) response = await fetch(fresh);
        }
      }
      if (!response.ok) throw new Error("Image unavailable");
      const blob = await response.blob();
      image.src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    } catch {
      throw new Error("A sheet image could not be exported. Download it and add it to the sheet again.");
    }
  }));
  const container = document.createElement("div");
  container.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  container.style.width = `${cssWidth}px`;
  container.style.containerType = "inline-size";
  container.style.color = "#23241e";
  const style = document.createElement("style");
  style.textContent = `${boardCss}\n.vision-sheet { min-height: ${cssHeight}px; }`;
  container.append(style, copy);
  container.style.position = "fixed";
  container.style.left = "-100000px";
  document.body.append(container);
  try {
    await Promise.all(images.map((image) => image.decode()));
    await document.fonts.ready;
    // The canvas renderer scales replaced content to its element box. Size each image to the visible contain rectangle.
    for (const image of images) {
      const { width, height } = image.getBoundingClientRect();
      const aspect = image.naturalWidth / image.naturalHeight;
      if (!width || !height || !Number.isFinite(aspect) || aspect <= 0) continue;
      image.style.width = `${Math.min(width, height * aspect)}px`;
      image.style.height = `${Math.min(height, width / aspect)}px`;
      image.style.alignSelf = "center";
      image.style.justifySelf = "center";
    }
    const content = container.querySelector(".vision-sheet");
    if (!content || content.getBoundingClientRect().height > cssHeight + 0.05) {
      throw new Error("The sheet content exceeds one page. Shorten the text, remove an image, or rotate the sheet.");
    }
    const canvas = await html2canvas(container, {
      width: cssWidth, height: cssHeight, scale: dpi / 96, backgroundColor: "#fbfaf6", logging: false,
    });
    try {
      return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The sheet image could not be created.")),
        format === "jpeg" ? "image/jpeg" : "image/png", format === "jpeg" ? 0.94 : undefined));
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    container.remove();
  }
}
