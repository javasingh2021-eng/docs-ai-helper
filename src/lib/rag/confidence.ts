export type Confidence = "high" | "medium" | "low";

/** Maps the best retrieval score to a plain-language confidence label. */
export function confidenceOf(topSimilarity: number): Confidence {
  if (topSimilarity >= 0.55) return "high";
  if (topSimilarity >= 0.35) return "medium";
  return "low";
}

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  high: "High confidence",
  medium: "Medium confidence",
  low: "Low confidence",
};