import zlib from "node:zlib";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { extractDocxText, extractPdfText } from "@/lib/files/ai-context";

describe("AI file content extraction", () => {
  it("extracts text including verification code from DOCX", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      '<?xml version="1.0" encoding="UTF-8"?><w:document><w:body><w:p><w:r><w:t>Verification: STUDIO-DOCX-5914</w:t></w:r></w:p></w:body></w:document>',
    );
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const text = await extractDocxText(bytes);
    expect(text).toContain("STUDIO-DOCX-5914");
  });

  it("extracts text including verification code from uncompressed PDF stream", () => {
    const pdf = `%PDF-1.4
1 0 obj << /Length 48 >> stream
BT /F1 12 Tf (STUDIO-PDF-4826) Tj ET
endstream endobj
%%EOF`;
    const text = extractPdfText(Buffer.from(pdf, "latin1"));
    expect(text).toContain("STUDIO-PDF-4826");
  });

  it("extracts text including verification code from FlateDecode PDF stream", () => {
    const content = "BT /F1 12 Tf (Code: STUDIO-PDF-4826) Tj ET";
    const compressed = zlib.deflateSync(Buffer.from(content, "latin1"));
    const header = Buffer.from("%PDF-1.4\n1 0 obj << /Filter /FlateDecode >> stream\n", "latin1");
    const footer = Buffer.from("\nendstream endobj\n%%EOF", "latin1");
    const pdfBytes = Buffer.concat([header, compressed, footer]);
    const text = extractPdfText(pdfBytes);
    expect(text).toContain("STUDIO-PDF-4826");
  });
});
