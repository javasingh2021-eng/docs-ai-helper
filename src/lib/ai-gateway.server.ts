import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

import { EMBEDDING_MODEL } from "./rag/chunk";

const GATEWAY_URL = "https://ai.gateway.lovable.dev/v1";

/** Fast model used for the small auxiliary calls (rewrite, rerank, tagging). */
export const UTILITY_MODEL = "google/gemini-3.6-flash";

export function requireLovableApiKey(): string {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) throw new Error("Missing LOVABLE_API_KEY");
  return key;
}

type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

/** One-shot chat call that returns parsed JSON. Falls back to null on any failure. */
export async function chatJson<T>(
  system: string,
  user: string | ContentBlock[],
  model: string = UTILITY_MODEL,
): Promise<T | null> {
  try {
    const res = await fetch(`${GATEWAY_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Lovable-API-Key": requireLovableApiKey(),
        "X-Lovable-AIG-SDK": "fetch",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        response_format: { type: "json_object" },
      }),
    });
    if (!res.ok) {
      console.error(`[chatJson] ${res.status}: ${await res.text()}`);
      return null;
    }
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = json.choices?.[0]?.message?.content;
    if (!content) return null;
    const cleaned = content.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    return JSON.parse(cleaned) as T;
  } catch (error) {
    console.error("[chatJson] failed", error);
    return null;
  }
}

/** Plain-text chat call (used for OCR and summaries). Returns "" on failure. */
export async function chatText(
  system: string,
  user: string | ContentBlock[],
  model: string = UTILITY_MODEL,
): Promise<string> {
  const res = await fetch(`${GATEWAY_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Lovable-API-Key": requireLovableApiKey(),
      "X-Lovable-AIG-SDK": "fetch",
    },
    body: JSON.stringify({ model, messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ] }),
  });
  if (!res.ok) {
    const body = await res.text();
    console.error(`[chatText] ${res.status}: ${body}`);
    if (res.status === 429) throw new Error("Rate limited — try again in a moment.");
    if (res.status === 402) throw new Error("AI credits exhausted — add credits to continue.");
    throw new Error(`AI request failed (${res.status}).`);
  }
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return json.choices?.[0]?.message?.content ?? "";
}

export function createLovableAiGatewayProvider(apiKey: string) {
  return createOpenAICompatible({
    name: "lovable",
    baseURL: GATEWAY_URL,
    headers: {
      "Lovable-API-Key": apiKey,
      "X-Lovable-AIG-SDK": "vercel-ai-sdk",
    },
  });
}

/** Embeds text with the shared embedding model. Batches of <= 96 inputs. */
export async function embedTexts(inputs: string[]): Promise<number[][]> {
  const apiKey = requireLovableApiKey();
  const vectors: number[][] = [];

  for (let i = 0; i < inputs.length; i += 96) {
    const batch = inputs.slice(i, i + 96);
    const res = await fetch(`${GATEWAY_URL}/embeddings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Lovable-API-Key": apiKey,
        "X-Lovable-AIG-SDK": "fetch",
      },
      body: JSON.stringify({ model: EMBEDDING_MODEL, input: batch }),
    });

    if (!res.ok) {
      const body = await res.text();
      console.error(`[embeddings] ${res.status}: ${body}`);
      if (res.status === 429) throw new Error("Rate limited — try again in a moment.");
      if (res.status === 402) throw new Error("AI credits exhausted — add credits to continue.");
      throw new Error(`Embedding request failed (${res.status}).`);
    }

    const json = (await res.json()) as {
      data: Array<{ index: number; embedding: number[] }>;
    };
    const ordered = [...json.data].sort((a, b) => a.index - b.index);
    for (const item of ordered) vectors.push(item.embedding);
  }

  return vectors;
}