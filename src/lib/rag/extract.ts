/**
 * Browser-side text extraction. Runs before upload so the server only ever
 * receives plain text. Scanned/image-only PDFs are out of scope (no OCR).
 */
export type SupportedType = "pdf" | "docx" | "text" | "csv";

export function detectType(fileName: string): SupportedType | null {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (["txt", "md", "markdown", "json", "log"].includes(ext)) return "text";
  if (["csv", "tsv"].includes(ext)) return "csv";
  return null;
}

async function extractPdf(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const workerSrc = (await import("pdfjs-dist/build/pdf.worker.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

  const buffer = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const pages: string[] = [];

  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (text) pages.push(text);
  }

  return pages.join("\n\n");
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

export async function extractText(file: File): Promise<{ type: SupportedType; text: string }> {
  const type = detectType(file.name);
  if (!type) throw new Error(`Unsupported file type: ${file.name}`);

  if (type === "pdf") return { type, text: await extractPdf(file) };
  if (type === "docx") return { type, text: await extractDocx(file) };

  const raw = await file.text();
  if (type === "csv") {
    const delimiter = file.name.toLowerCase().endsWith(".tsv") ? "\t" : ",";
    return { type, text: csvToFacts(raw, delimiter) };
  }
  return { type, text: raw };
}