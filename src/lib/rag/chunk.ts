// Chunking parameters are fixed and centralized so every document in the index
// is chunked identically. Changing these requires re-ingesting all documents.
export const CHUNK_SIZE = 1000;
export const CHUNK_OVERLAP = 200;
export const EMBEDDING_MODEL = "openai/text-embedding-3-small";
export const EMBEDDING_DIMENSIONS = 1536;
export const DEFAULT_NAMESPACE = "docs-v1";

/** Extracted text marks page boundaries with this marker. */
const PAGE_MARKER = /<<<PAGE (\d+)>>>/g;

export type PageBlock = { page: number; text: string };

export type Chunk = {
  content: string;
  chunkIndex: number;
  totalChunks: number;
  pageNumber: number;
  paragraphNumber: number;
  sectionTitle: string | null;
};

/** Splits extracted text on its PAGE markers; text without markers is one page. */
export function splitPages(raw: string): PageBlock[] {
  const text = raw.replace(/\r\n/g, "\n");
  const matches = [...text.matchAll(PAGE_MARKER)];
  if (matches.length === 0) {
    const trimmed = text.trim();
    return trimmed ? [{ page: 1, text: trimmed }] : [];
  }

  const pages: PageBlock[] = [];
  matches.forEach((match, index) => {
    const start = (match.index ?? 0) + match[0]!.length;
    const end = index + 1 < matches.length ? (matches[index + 1]!.index ?? text.length) : text.length;
    const body = text.slice(start, end).trim();
    if (body) pages.push({ page: Number(match[1]!), text: body });
  });

  // Text before the first marker (rare) is kept with the first page.
  const head = text.slice(0, matches[0]!.index ?? 0).trim();
  if (head && pages.length > 0) pages[0]!.text = `${head}\n\n${pages[0]!.text}`;
  return pages;
}

/** Human-readable location for a citation, e.g. "Page 4, Paragraph 2". */
export function locationLabel(page: number | null | undefined, paragraph: number | null | undefined): string | null {
  if (page == null) return null;
  if (paragraph == null) return `Page ${page}`;
  return `Page ${page}, Paragraph ${paragraph}`;
}

type Segment = { text: string; page: number; paragraph: number; section: string | null };

function isHeadingLine(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 100) return false;
  if (/^#{1,6}\s+/.test(t)) return true;
  if (/[.!?,;:]$/.test(t)) return false;
  const letters = t.replace(/[^a-zA-Z]/g, "");
  if (letters.length >= 3 && letters === letters.toUpperCase()) return true;
  // Numbered section titles like "2.3 Refund Policy"
  return /^\d+(\.\d+)*[.)]?\s+\S/.test(t) && t.split(/\s+/).length <= 12;
}

/** Splits one long paragraph into sentence-aligned slices. */
function sentenceSlices(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const sentences = text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [text];
  const slices: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (current.length + sentence.length > max && current) {
      slices.push(current.trim());
      current = "";
    }
    if (sentence.length > max) {
      for (let i = 0; i < sentence.length; i += max) slices.push(sentence.slice(i, i + max).trim());
      continue;
    }
    current += sentence;
  }
  if (current.trim()) slices.push(current.trim());
  return slices.filter(Boolean);
}

/** Walks one page's lines and yields paragraph segments with numbering + section title. */
function segmentsOfPage(page: PageBlock): Segment[] {
  const segments: Segment[] = [];
  let section: string | null = null;
  let paragraph = 0;
  let buffer: string[] = [];

  const flush = () => {
    const joined = buffer.join(" ").replace(/\s+/g, " ").trim();
    buffer = [];
    if (!joined) return;
    paragraph += 1;
    for (const slice of sentenceSlices(joined, 900)) {
      segments.push({ text: slice, page: page.page, paragraph, section });
    }
  };

  for (const line of page.text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      flush();
      continue;
    }
    if (isHeadingLine(trimmed)) {
      flush();
      section = trimmed.replace(/^#{1,6}\s+/, "").trim();
      continue;
    }
    buffer.push(trimmed);
    if (buffer.join(" ").length > 1200) flush();
  }
  flush();
  return segments;
}

/** Page-aware chunking: no chunk ever spans two pages, so citations stay precise. */
export function chunkText(
  raw: string,
  size: number = CHUNK_SIZE,
  overlap: number = CHUNK_OVERLAP,
): Chunk[] {
  const segments: Segment[] = [];
  for (const page of splitPages(raw)) segments.push(...segmentsOfPage(page));
  if (segments.length === 0) return [];

  type Draft = { content: string; pageNumber: number; paragraphNumber: number; sectionTitle: string | null };
  const drafts: Draft[] = [];
  let current: Draft | null = null;
  let tail = "";
  let tailPage = -1;

  const flushCurrent = () => {
    const content = current?.content.trim() ?? "";
    if (content) {
      drafts.push({ ...current!, content });
      tail = content;
      tailPage = current!.pageNumber;
    }
    current = null;
  };

  for (const segment of segments) {
    const prefix =
      tail && tailPage === segment.page ? `${tail.slice(-overlap).trim()} ` : "";
    if (!current || current.pageNumber !== segment.page || current.content.length + segment.text.length > size) {
      flushCurrent();
      current = {
        content: prefix,
        pageNumber: segment.page,
        paragraphNumber: segment.paragraph,
        sectionTitle: segment.section,
      };
    }
    current.content += `${segment.text} `;
  }
  flushCurrent();

  return drafts.map((draft, chunkIndex) => ({
    ...draft,
    chunkIndex,
    totalChunks: drafts.length,
  }));
}
