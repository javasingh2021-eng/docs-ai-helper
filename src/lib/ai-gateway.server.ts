import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

import { EMBEDDING_MODEL } from "./rag/chunk";

const GATEWAY_URL = "https://ai.gateway.lovable.dev/v1";

export function requireLovableApiKey(): string {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) throw new Error("Missing LOVABLE_API_KEY");
  return key;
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