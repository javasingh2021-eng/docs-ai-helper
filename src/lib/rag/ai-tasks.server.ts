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
export async function ocrImages(images: string[]): Promise<string> {
  const pages: string[] = [];
  for (const image of images) {
    const text = await chatText(
      "You transcribe document images. Output only the text you can read, preserving reading order. If the page is blank, output nothing.",
      [
        { type: "text" as const, text: "Transcribe this page." },
        { type: "image_url" as const, image_url: { url: image } },
      ],
    );
    if (text.trim()) pages.push(text.trim());
  }
  return pages.join("\n\n");
}