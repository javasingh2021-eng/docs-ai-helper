import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { DEFAULT_NAMESPACE, EMBEDDING_MODEL } from "./rag/chunk";

const IngestInput = z.object({
  source: z.string().min(1),
  fileType: z.string().min(1),
  byteSize: z.number().int().nonnegative(),
  text: z.string().min(1),
});

export const ingestDocument = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => IngestInput.parse(input))
  .handler(async ({ data }) => {
    const { chunkText } = await import("./rag/chunk");
    const { embedTexts } = await import("./ai-gateway.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const chunks = chunkText(data.text);
    if (chunks.length === 0) {
      throw new Error("No readable text found in this file.");
    }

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

    return { documentId: doc.id, chunks: chunks.length, characters: data.text.length };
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