import { chatJson, chatText } from "../ai-gateway.server";

/**
 * Turns a vague or context-dependent question into a standalone search query.
 * Returns the original question when rewriting fails or adds nothing.
 */
export async function rewriteQuery(question: string, history: string[]): Promise<string> {
  if (question.length > 300) return question;
  const result = await chatJson<{ query: string }>(
    [
      "You rewrite a user's question into one standalone search query for a document search engine.",
      "Resolve pronouns and follow-ups using the conversation history.",
      "Keep domain terms verbatim. Do not answer the question.",
      'Reply as JSON: {"query": "..."}',
    ].join("\n"),
    JSON.stringify({ history: history.slice(-6), question }),
  );
  const query = result?.query?.trim();
  return query && query.length > 2 ? query : question;
}

export type Candidate = { content: string; similarity: number };

/**
 * Second-pass LLM reranking: cosine similarity alone often buries the best
 * passage. Returns indices ordered best-first; falls back to the input order.
 */
export async function rerank(query: string, candidates: Candidate[], keep: number): Promise<number[]> {
  const fallback = candidates.map((_, index) => index).slice(0, keep);
  if (candidates.length <= 1) return fallback;

  const result = await chatJson<{ ranking: number[] }>(
    [
      "You rank passages by how well they answer a question.",
      "Return only the indices of genuinely relevant passages, best first.",
      'Reply as JSON: {"ranking": [2, 0, 5]}',
    ].join("\n"),
    JSON.stringify({
      question: query,
      passages: candidates.map((candidate, index) => ({
        index,
        text: candidate.content.slice(0, 900),
      })),
    }),
  );

  const ranking = (result?.ranking ?? []).filter(
    (index) => Number.isInteger(index) && index >= 0 && index < candidates.length,
  );
  if (ranking.length === 0) return fallback;
  return [...new Set(ranking)].slice(0, keep);
}

export type DocMeta = { summary: string; tags: string[]; category: string };

/** Generates a one-paragraph summary plus tags/category for a freshly ingested document. */
export async function describeDocument(source: string, text: string): Promise<DocMeta> {
  const result = await chatJson<DocMeta>(
    [
      "You catalogue documents for a knowledge base.",
      "Write a one-paragraph summary (max 60 words), 2-5 lowercase topic tags, and one category.",
      "Category is one of: hr, finance, legal, product, engineering, sales, support, research, personal, other.",
      'Reply as JSON: {"summary": "...", "tags": ["..."], "category": "..."}',
    ].join("\n"),
    JSON.stringify({ filename: source, excerpt: text.slice(0, 6000) }),
  );

  return {
    summary: result?.summary?.trim() ?? "",
    tags: Array.isArray(result?.tags)
      ? result.tags.map((tag) => String(tag).toLowerCase().trim()).filter(Boolean).slice(0, 5)
      : [],
    category: result?.category?.toLowerCase().trim() || "other",
  };
}

/** Reads text out of page images for scanned/image-only PDFs. */
export async function ocrImages(images: string[]): Promise<string[]> {
  const pages: string[] = [];
  for (const image of images) {
    const text = await chatText(
      "You transcribe document images. Output only the text you can read, preserving reading order. If the page is blank, output nothing.",
      [
        { type: "text" as const, text: "Transcribe this page." },
        { type: "image_url" as const, image_url: { url: image } },
      ],
    );
    pages.push(text.trim());
  }
  return pages;
}

export type SectionSummary = { title: string; summary: string };
export type KeyTerm = { term: string; definition: string };

export type RichSummary = {
  overall: string;
  sections: SectionSummary[];
  takeaways: string[];
  terms: KeyTerm[];
  tags: string[];
  category: string;
};

const SUMMARY_SCHEMA_HINT =
  'Reply as JSON: {"overall":"...","sections":[{"title":"","summary":""}],"takeaways":["..."],"terms":[{"term":"","definition":""}],"tags":["..."],"category":"..."}';

const CATEGORIES = "hr, finance, legal, product, engineering, sales, support, research, personal, other";

function normalizeSummary(
  result: Partial<RichSummary> | null,
  fallbackTags: string[],
): RichSummary | null {
  if (!result?.overall?.trim()) return null;
  return {
    overall: result.overall.trim(),
    sections: (result.sections ?? [])
      .filter((section) => section?.title?.trim() && section?.summary?.trim())
      .map((section) => ({ title: section.title!.trim(), summary: section.summary!.trim() })),
    takeaways: (result.takeaways ?? []).map((item) => String(item).trim()).filter(Boolean),
    terms: (result.terms ?? [])
      .filter((item) => item?.term?.trim() && item?.definition?.trim())
      .map((item) => ({ term: item.term!.trim(), definition: item.definition!.trim() })),
    tags: Array.isArray(result.tags)
      ? result.tags.map((tag) => String(tag).toLowerCase().trim()).filter(Boolean).slice(0, 5)
      : fallbackTags,
    category: result.category?.toLowerCase().trim() || "other",
  };
}

/** Splits long text on page markers so summarization can cite page ranges. */
function summarizationSegments(text: string, max = 12000, limit = 8): string[] {
  if (text.length <= max) return [text];
  const parts = text.split(/\n\n(?=<<<PAGE \d+>>>\n\n)/).filter(Boolean);
  const segments: string[] = [];
  let current = "";
  for (const part of parts) {
    if (part.length > max) {
      if (current) segments.push(current);
      current = "";
      for (let i = 0; i < part.length; i += max) segments.push(part.slice(i, i + max));
      continue;
    }
    if (current.length + part.length > max) {
      segments.push(current);
      current = "";
    }
    current += current ? "\n\n" : "" + part;
    if (!current) current = part;
  }
  if (current) segments.push(current);
  return segments.slice(0, limit);
}

/**
 * Comprehensive, structured summary: purpose, main ideas, methods, results and
 * takeaways, with section-wise summaries for long documents. Long documents are
 * summarized per segment, then combined — no invented facts.
 */
export async function comprehensiveSummary(source: string, text: string): Promise<RichSummary | null> {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length < 200) return null;
  const segments = summarizationSegments(text);

  const system = [
    "You summarise documents for a knowledge base. Use ONLY the provided text.",
    "Cover the document's purpose, main ideas, important concepts, definitions, arguments, methods, results, statistics, examples and conclusions, whenever present.",
    "Use headings, bullet points and numbered lists where appropriate. Never invent information that is absent from the source.",
    "Category is one of: " + CATEGORIES + ".",
    SUMMARY_SCHEMA_HINT,
  ].join("\n");

  if (segments.length === 1) {
    const result = await chatJson<Partial<RichSummary>>(
      system,
      JSON.stringify({ filename: source, document: clean.slice(0, 60000) }),
    );
    return normalizeSummary(result, []);
  }

  // Long document: section-wise summaries per segment, then one combine pass.
  const perSegment: SectionSummary[] = [];
  for (const segment of segments) {
    const result = await chatJson<{ sections: SectionSummary[] }>(
      [
        "You summarise part of a longer document. Use ONLY the provided text.",
        "Return the main sections of this part with a 2-4 sentence summary each. Never invent information.",
        'Reply as JSON: {"sections":[{"title":"","summary":""}]}',
      ].join("\n"),
      JSON.stringify({ document: segment }),
    );
    for (const section of result?.sections ?? []) {
      if (section?.title?.trim() && section?.summary?.trim()) {
        perSegment.push({ title: section.title.trim(), summary: section.summary.trim() });
      }
    }
  }
  if (perSegment.length === 0) return null;

  const combined = await chatJson<Partial<RichSummary>>(
    [
      "You combine section summaries of one document into a complete summary. Use ONLY the provided material.",
      "Write a comprehensive overall summary (headings/bullets allowed), 3-7 key takeaways, up to 8 important terms with short definitions, 2-5 lowercase topic tags and one category.",
      "Category is one of: " + CATEGORIES + ". Never invent information.",
      SUMMARY_SCHEMA_HINT,
    ].join("\n"),
    JSON.stringify({ filename: source, sections: perSegment }),
  );
  return normalizeSummary(combined, []);
}