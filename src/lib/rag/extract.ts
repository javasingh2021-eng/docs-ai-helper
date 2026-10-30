/**
 * Browser-side text extraction. Runs before upload so the server only ever
 * receives plain text. PDFs are extracted page by page with <<<PAGE n>>>
 * markers so chunks keep their page number; scanned/image-only PDFs fall back
 * to vision OCR.
 */
export type SupportedType = "pdf" | "docx" | "text" | "csv" | "image";

export function detectType(fileName: string): SupportedType | null {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (["txt", "md", "markdown", "json", "log"].includes(ext)) return "text";
  if (["csv", "tsv"].includes(ext)) return "csv";
  if (["jpg", "jpeg", "png", "webp"].includes(ext)) return "image";
  return null;
}

const MIN_TEXT_PER_PAGE = 40;
const MAX_OCR_PAGES = 20;

const PAGE_MARKER = (pageNumber: number) => `\n\n<<<PAGE ${pageNumber}>>>\n\n`;

/** Joins extracted pages with their markers; empty pages are skipped. */
function joinPages(pages: Array<{ page: number; text: string }>): string {
  return pages.map(({ page, text }) => `${PAGE_MARKER(page)}${text}`).join("");
}

async function extractPdf(file: File, onOcr?: () => void): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const workerSrc = (await import("pdfjs-dist/build/pdf.worker.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

  const buffer = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const pages: Array<{ page: number; text: string }> = [];

  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    // Keep line structure so section headings survive extraction.
    let line = "";
    const lines: string[] = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      line += item.str;
      if (item.hasEOL) {
        lines.push(line);
        line = "";
      }
    }
    if (line) lines.push(line);
    const text = lines
      .map((value) => value.replace(/[ \t]+/g, " ").trim())
      .filter(Boolean)
      .join("\n");
    if (text) pages.push({ page: pageNumber, text });
  }

  const embedded = joinPages(pages);
  if (embedded.length >= doc.numPages * MIN_TEXT_PER_PAGE) return embedded;

  // Scanned / image-only PDF: render pages and read them with vision OCR.
  onOcr?.();
  const images: string[] = [];
  const pageCount = Math.min(doc.numPages, MAX_OCR_PAGES);
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1.6 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const context = canvas.getContext("2d");
    if (!context) continue;
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    images.push(canvas.toDataURL("image/jpeg", 0.8));
  }

  if (images.length === 0) return embedded;
  const { ocrPages } = await import("@/lib/rag.functions");
  const { pages: ocrPageTexts } = await ocrPages({ data: { images } });
  const ocrText = joinPages(
    ocrPageTexts
      .map((text, index) => ({ page: index + 1, text: text.trim() }))
      .filter(({ text }) => text.length > 0),
  );
  return ocrText || embedded;
}

/** Photos / screenshots: downscale in the browser, then read with vision OCR. */
async function extractImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const { ocrPages } = await import("@/lib/rag.functions");
  const { pages: ocrPageTexts } = await ocrPages({ data: { images: [canvas.toDataURL("image/jpeg", 0.85)] } });
  const text = ocrPageTexts[0]?.trim() ?? "";
  if (text.length < 10) {
    throw new Error("We couldn't read text from this image. Try a clearer photo.");
  }
  return text;
}

async function extractDocx(file: File): Promise<string> {
  const mammoth = await import("mammoth/mammoth.browser.js");
  const buffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer: buffer });
  return result.value;
}

/** Turns tabular rows into readable fact-strings so each row embeds meaningfully. */
function csvToFacts(raw: string, delimiter: string): string {
  const lines = raw.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) return "";

  const split = (line: string) =>
    line.split(delimiter).map((cell) => cell.trim().replace(/^"|"$/g, ""));

  const headers = split(lines[0]!);
  return lines
    .slice(1)
    .map((line, index) => {
      const cells = split(line);
      const facts = headers
        .map((header, i) => (cells[i] ? `${header}: ${cells[i]}` : null))
        .filter(Boolean)
        .join("; ");
      return `Row ${index + 1} — ${facts}`;
    })
    .join("\n");
}

export async function extractText(
  file: File,
  onOcr?: () => void,
): Promise<{ type: SupportedType; text: string }> {
  const type = detectType(file.name);
  if (!type) throw new Error(`Unsupported file type: ${file.name}`);

  if (type === "pdf") return { type, text: await extractPdf(file, onOcr) };
  if (type === "docx") return { type, text: await extractDocx(file) };
  if (type === "image") {
    onOcr?.();
    return { type, text: await extractImage(file) };
  }

  const raw = await file.text();
  if (type === "csv") {
    const delimiter = file.name.toLowerCase().endsWith(".tsv") ? "\t" : ",";
    return { type, text: csvToFacts(raw, delimiter) };
  }
  return { type, text: raw };
}