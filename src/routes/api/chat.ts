import { createFileRoute } from "@tanstack/react-router";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  streamText,
  type UIMessage,
} from "ai";

import {
  createLovableAiGatewayProvider,
  embedTexts,
  requireLovableApiKey,
} from "@/lib/ai-gateway.server";
import { DEFAULT_NAMESPACE } from "@/lib/rag/chunk";
import { confidenceOf } from "@/lib/rag/confidence";

const MODEL = "google/gemini-3.6-flash";

export const NO_MATCH_REPLY = "I don't have information about that in the current documents.";

type ChatBody = {
  messages?: UIMessage[];
  topK?: number;
  mode?: "builtin" | "n8n";
  webhookUrl?: string;
  tags?: string[];
  threadId?: string;
};

type Source = {
  source: string;
  chunkIndex: number;
  totalChunks: number;
  similarity: number;
  content: string;
};

function lastUserText(messages: UIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!;
    if (message.role !== "user") continue;
    return message.parts
      .map((part) => (part.type === "text" ? part.text : ""))
      .join(" ")
      .trim();
  }
  return "";
}

function historyOf(messages: UIMessage[]): string[] {
  return messages
    .slice(-7, -1)
    .map(
      (message) =>
        `${message.role}: ${message.parts
          .map((part) => (part.type === "text" ? part.text : ""))
          .join(" ")
          .trim()}`,
    )
    .filter((line) => line.length > 8);
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json()) as ChatBody;
        const messages = body.messages;
        if (!Array.isArray(messages) || messages.length === 0) {
          return new Response("Messages are required", { status: 400 });
        }

        const question = lastUserText(messages);
        if (!question) return new Response("A question is required", { status: 400 });

        // Route 2: delegate to an external n8n Chat/Webhook workflow.
        if (body.mode === "n8n" && body.webhookUrl) {
          const webhookUrl = body.webhookUrl;
          const stream = createUIMessageStream({
            execute: async ({ writer }) => {
              const res = await fetch(webhookUrl, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ chatInput: question, question }),
              });
              const raw = await res.text();
              if (!res.ok) {
                console.error(`[n8n] ${res.status}: ${raw}`);
                throw new Error("The n8n workflow didn't respond successfully.");
              }
              let answer = raw;
              try {
                const parsed = JSON.parse(raw) as Record<string, unknown>;
                answer =
                  (parsed["output"] as string) ??
                  (parsed["answer"] as string) ??
                  (parsed["text"] as string) ??
                  raw;
              } catch {
                // plain-text webhook response
              }
              writer.write({ type: "text-start", id: "n8n" });
              writer.write({ type: "text-delta", id: "n8n", delta: answer });
              writer.write({ type: "text-end", id: "n8n" });
            },
            onError: (error) =>
              error instanceof Error ? error.message : "Something went wrong — try asking again.",
          });
          return createUIMessageStreamResponse({ stream });
        }

        // Route 1: built-in retrieval over the ingested documents.
        const apiKey = requireLovableApiKey();
        const topK = Math.min(Math.max(body.topK ?? 5, 1), 10);
        const filterTags = Array.isArray(body.tags) && body.tags.length > 0 ? body.tags : undefined;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { rewriteQuery, rerank } = await import("@/lib/rag/ai-tasks.server");

        // Query rewriting: resolve follow-ups and vague phrasing before searching.
        const searchQuery = await rewriteQuery(question, historyOf(messages));

        const [questionVector] = await embedTexts([searchQuery]);
        const { data: matches, error } = await supabaseAdmin.rpc("match_document_chunks_filtered", {
          query_embedding: JSON.stringify(questionVector),
          match_count: Math.min(topK * 3, 30),
          filter_namespace: DEFAULT_NAMESPACE,
          ...(filterTags ? { filter_tags: filterTags } : {}),
        });

        if (error) {
          console.error("[retrieval] failed", error);
          return new Response("Retrieval failed", { status: 500 });
        }

        const candidates = (matches ?? []).filter((match) => match.similarity > 0.15);

        // Second-pass reranking: cosine order alone is often mediocre.
        const order = await rerank(
          searchQuery,
          candidates.map((match) => ({ content: match.content, similarity: match.similarity })),
          topK,
        );
        const relevant = order.map((index) => candidates[index]!).filter(Boolean);

        const sources: Source[] = relevant.map((match) => ({
          source: match.source,
          chunkIndex: match.chunk_index,
          totalChunks: match.total_chunks,
          similarity: Number(match.similarity.toFixed(3)),
          content: match.content,
        }));

        const topSimilarity = relevant.length > 0 ? Math.max(...relevant.map((m) => m.similarity)) : 0;
        const confidence = relevant.length > 0 ? confidenceOf(topSimilarity) : null;

        void supabaseAdmin
          .from("query_log")
          .insert({
            question,
            rewritten_query: searchQuery === question ? null : searchQuery,
            answered: sources.length > 0,
            top_similarity: topSimilarity,
            confidence,
            source_count: sources.length,
            mode: "builtin",
          })
          .then(({ error: logError }) => {
            if (logError) console.error("[query_log] insert failed", logError);
          });

        const context = relevant
          .map(
            (match, index) =>
              `[${index + 1}] source: ${match.source} (chunk ${match.chunk_index + 1}/${match.total_chunks})\n${match.content}`,
          )
          .join("\n\n---\n\n");

        const gateway = createLovableAiGatewayProvider(apiKey);

        const stream = createUIMessageStream({
          execute: async ({ writer }) => {
            writer.write({
              type: "data-sources",
              id: "sources",
              data: {
                sources,
                grounded: sources.length > 0,
                confidence,
                rewrittenQuery: searchQuery === question ? null : searchQuery,
              },
            });

            if (sources.length === 0) {
              writer.write({ type: "text-start", id: "empty" });
              writer.write({ type: "text-delta", id: "empty", delta: NO_MATCH_REPLY });
              writer.write({ type: "text-end", id: "empty" });
              return;
            }

            const result = streamText({
              model: gateway(MODEL),
              system: [
                "You answer questions strictly from the CONTEXT provided by the user's own documents.",
                "Never use outside knowledge and never guess.",
                `If the context does not contain the answer, reply exactly: "${NO_MATCH_REPLY}"`,
                "Be direct and concise. Use markdown. Do not mention chunks, embeddings, or retrieval.",
                "Cite inline in prose, e.g. \"According to handbook.pdf, ...\", using the source filenames shown in the context.",
                "",
                "CONTEXT:",
                context,
              ].join("\n"),
              messages: await convertToModelMessages(messages),
            });

            writer.merge(result.toUIMessageStream({ sendStart: false, sendFinish: false }));
          },
          onError: (error) => {
            console.error("[chat] stream error", error);
            return "Something went wrong — try asking again.";
          },
        });

        return createUIMessageStreamResponse({ stream });
      },
    },
  },
});