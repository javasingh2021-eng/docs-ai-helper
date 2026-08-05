// Chunking parameters are fixed and centralized so every document in the index
// is chunked identically. Changing these requires re-ingesting all documents.
export const CHUNK_SIZE = 1000;
export const CHUNK_OVERLAP = 200;
export const EMBEDDING_MODEL = "openai/text-embedding-3-small";
export const EMBEDDING_DIMENSIONS = 1536;
export const DEFAULT_NAMESPACE = "docs-v1";

export type Chunk = {
  content: string;
  chunkIndex: number;
  totalChunks: number;
};

// TODO: replace fixed-size chunking with heading/sentence-aware chunking.
export function chunkText(
  raw: string,
  size: number = CHUNK_SIZE,
  overlap: number = CHUNK_OVERLAP,
): Chunk[] {
  const text = raw.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
  if (!text) return [];

  const step = Math.max(1, size - overlap);
  const pieces: string[] = [];

  for (let start = 0; start < text.length; start += step) {
    const piece = text.slice(start, start + size).trim();
    if (piece) pieces.push(piece);
    if (start + size >= text.length) break;
  }

  return pieces.map((content, chunkIndex) => ({
    content,
    chunkIndex,
    totalChunks: pieces.length,
  }));
}