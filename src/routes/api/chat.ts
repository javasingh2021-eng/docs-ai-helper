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

const MODEL = "google/gemini-3.6-flash";

export const NO_MATCH_REPLY = "I don't have information about that in the current documents.";

type ChatBody = {
  messages?: UIMessage[];
  topK?: number;
  mode?: "builtin" | "n8n";
  webhookUrl?: string;
};

type Source = {
  source: string;
  chunkIndex: number;
  totalChunks: number;
  similarity: number;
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
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const [questionVector] = await embedTexts([question]);
        const { data: matches, error } = await supabaseAdmin.rpc("match_document_chunks", {
          query_embedding: JSON.stringify(questionVector),
          match_count: topK,
          filter_namespace: DEFAULT_NAMESPACE,
        });

        if (error) {
          console.error("[retrieval] failed", error);
          return new Response("Retrieval failed", { status: 500 });
        }

        const relevant = (matches ?? []).filter((match) => match.similarity > 0.15);
        const sources: Source[] = relevant.map((match) => ({
          source: match.source,
          chunkIndex: match.chunk_index,
          totalChunks: match.total_chunks,
          similarity: Number(match.similarity.toFixed(3)),
        }));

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
              data: { sources, grounded: sources.length > 0 },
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