import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { DEFAULT_NAMESPACE, EMBEDDING_MODEL } from "./rag/chunk";

const IngestInput = z.object({
  source: z.string().min(1),
  fileType: z.string().min(1),
  byteSize: z.number().int().nonnegative(),
  text: z.string().min(1),
});

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const ingestDocument = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => IngestInput.parse(input))
  .handler(async ({ data }) => {
    const { chunkText } = await import("./rag/chunk");
    const { embedTexts } = await import("./ai-gateway.server");
    const { describeDocument } = await import("./rag/ai-tasks.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const chunks = chunkText(data.text);
    if (chunks.length === 0) {
      throw new Error("No readable text found in this file.");
    }

    // Duplicate / near-duplicate guard: identical content is never re-embedded.
    const contentHash = await sha256(data.text.replace(/\s+/g, " ").trim().toLowerCase());
    const { data: existing } = await supabaseAdmin
      .from("documents")
      .select("id, source")
      .eq("namespace", DEFAULT_NAMESPACE)
      .eq("content_hash", contentHash)
      .maybeSingle();

    if (existing) {
      return {
        documentId: existing.id,
        chunks: 0,
        characters: data.text.length,
        duplicateOf: existing.source,
      };
    }

    const meta = await describeDocument(data.source, data.text);

    const { data: doc, error: docError } = await supabaseAdmin
      .from("documents")
      .insert({
        source: data.source,
        file_type: data.fileType,
        byte_size: data.byteSize,
        char_count: data.text.length,
        chunk_count: chunks.length,
        namespace: DEFAULT_NAMESPACE,
        embedding_model: EMBEDDING_MODEL,
        status: "ready",
        content_hash: contentHash,
        summary: meta.summary,
        tags: meta.tags,
        category: meta.category,
      })
      .select("id")
      .single();

    if (docError || !doc) {
      console.error("[ingest] document insert failed", docError);
      throw new Error("Could not save this document.");
    }

    try {
      const vectors = await embedTexts(chunks.map((chunk) => chunk.content));
      const rows = chunks.map((chunk, index) => ({
        document_id: doc.id,
        source: data.source,
        chunk_index: chunk.chunkIndex,
        total_chunks: chunk.totalChunks,
        namespace: DEFAULT_NAMESPACE,
        content: chunk.content,
        embedding: JSON.stringify(vectors[index]),
      }));

      for (let i = 0; i < rows.length; i += 100) {
        const { error } = await supabaseAdmin
          .from("document_chunks")
          .insert(rows.slice(i, i + 100));
        if (error) throw new Error(error.message);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Ingestion failed.";
      await supabaseAdmin
        .from("documents")
        .update({ status: "failed", error_message: message })
        .eq("id", doc.id);
      console.error("[ingest] embedding/storage failed", error);
      throw new Error(message);
    }

    return {
      documentId: doc.id,
      chunks: chunks.length,
      characters: data.text.length,
      duplicateOf: null as string | null,
    };
  });

export const deleteDocument = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("documents").delete().eq("id", data.id);
    if (error) {
      console.error("[delete] failed", error);
      throw new Error("Could not remove this document.");
    }
    return { ok: true };
  });

/** OCR fallback for scanned PDFs — page images are rendered in the browser. */
export const ocrPages = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ images: z.array(z.string().min(16)).min(1).max(20) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { ocrImages } = await import("./rag/ai-tasks.server");
    const text = await ocrImages(data.images);
    return { text };
  });

export const submitFeedback = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        threadId: z.string().min(1),
        messageId: z.string().min(1),
        question: z.string().max(2000).optional(),
        answer: z.string().max(8000).optional(),
        rating: z.union([z.literal(1), z.literal(-1)]),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("answer_feedback").upsert(
      {
        thread_id: data.threadId,
        message_id: data.messageId,
        question: data.question ?? null,
        answer: data.answer ?? null,
        rating: data.rating,
      },
      { onConflict: "message_id" },
    );
    if (error) {
      console.error("[feedback] failed", error);
      throw new Error("Could not save your feedback.");
    }
    return { ok: true };
  });