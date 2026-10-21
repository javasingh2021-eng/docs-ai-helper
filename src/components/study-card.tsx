import { Link } from "@tanstack/react-router";
import { FileText, GraduationCap, PlayCircle, Sparkles } from "lucide-react";
import { useState } from "react";

import { MessageResponse } from "@/components/ai-elements/message";
import { CONFIDENCE_LABEL, type Confidence } from "@/lib/rag/confidence";

export type Study = {
  exact: string | null;
  source: string | null;
  location: string | null;
  simple: string;
  detailed: string;
  deep: string;
};

const LEVELS = ["simple", "detailed", "deep"] as const;
type Level = (typeof LEVELS)[number];

function toSeconds(stamp: string): number {
  return stamp.split(":").map(Number).reduce((total, part) => total * 60 + part, 0);
}

/** Builds a YouTube link at the cited timestamp when the source is a video. */
function videoLink(source: string | null, location: string | null): string | null {
  const id = source?.match(/youtu\.be\/([\w-]{11})/)?.[1];
  if (!id) return null;
  const t = location && /^\d/.test(location) ? `?t=${toSeconds(location)}` : "";
  return `https://youtu.be/${id}${t}`;
}

export function StudyCard({
  study,
  confidence,
  similarity,
}: {
  study: Study;
  confidence?: Confidence | null | undefined;
  similarity?: number | undefined;
}) {
  const [level, setLevel] = useState<Level>("simple");
  const link = videoLink(study.source, study.location);
  const sourceName = study.source?.replace(/\s*\(youtu\.be\/[\w-]{11}\)$/, "");

  return (
    <div className="mt-3 space-y-3">
      {study.exact ? (
        <section
          aria-label="From your document"
          className="rounded-xl border border-grounded/40 bg-grounded/10 p-4"
        >
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-grounded">
            <FileText className="h-3.5 w-3.5" /> From your document · exact answer
          </p>
          <blockquote className="text-lg leading-snug">“{study.exact}”</blockquote>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>{sourceName}</span>
            {study.location ? <span>· {link ? `at ${study.location}` : study.location}</span> : null}
            {confidence ? (
              <span>
                · Confidence {similarity !== undefined ? similarity.toFixed(2) : ""} ({CONFIDENCE_LABEL[confidence]})
              </span>
            ) : null}
            {link ? (
              <a
                href={link}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-grounded underline-offset-2 hover:underline"
              >
                <PlayCircle className="h-3.5 w-3.5" /> Open at this time
              </a>
            ) : null}
          </p>
        </section>
      ) : null}

      <section aria-label="AI explanation" className="rounded-xl border border-border bg-accent/40 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5" /> AI explanation
          </p>
          <div role="tablist" className="flex rounded-lg border border-border bg-background/60 p-0.5">
            {LEVELS.map((value) => (
              <button
                key={value}
                role="tab"
                type="button"
                aria-selected={level === value}
                onClick={() => setLevel(value)}
                className={`rounded-md px-2.5 py-1 text-xs capitalize transition-colors ${
                  level === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
        <div className="text-sm">
          <MessageResponse>{study[level] || "—"}</MessageResponse>
        </div>
        <p className="mt-3 text-[11px] text-muted-foreground">
          Explanation is generated from the retrieved text. Check the exact answer above for the original wording.
        </p>
        <Link
          to="/quiz"
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-foreground underline-offset-2 hover:underline"
        >
          <GraduationCap className="h-3.5 w-3.5" /> Quiz me
        </Link>
      </section>
    </div>
  );
}
