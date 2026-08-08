import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";

import { AppShell } from "@/components/app-shell";
import { supabase } from "@/integrations/supabase/client";
import { createThread, loadThreads, type Thread } from "@/lib/threads";

export const Route = createFileRoute("/analytics")({
  head: () => ({
    meta: [
      { title: "Analytics — DocGround" },
      {
        name: "description",
        content: "See what people ask, which questions went unanswered, and how answers were rated.",
      },
      { property: "og:title", content: "Analytics — DocGround" },
      {
        property: "og:description",
        content: "Usage insights for your document chatbot: questions, answer rate and feedback.",
      },
    ],
  }),
  component: AnalyticsPage,
});

type QueryRow = {
  id: string;
  question: string;
  answered: boolean;
  confidence: string | null;
  source_count: number;
  created_at: string;
};

type FeedbackRow = { id: string; rating: number };

function AnalyticsPage() {
  const navigate = useNavigate();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [queries, setQueries] = useState<QueryRow[]>([]);
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [queryResult, feedbackResult] = await Promise.all([
      supabase
        .from("query_log")
        .select("id, question, answered, confidence, source_count, created_at")
        .order("created_at", { ascending: false })
        .limit(100),
      supabase.from("answer_feedback").select("id, rating"),
    ]);
    setQueries((queryResult.data ?? []) as QueryRow[]);
    setFeedback((feedbackResult.data ?? []) as FeedbackRow[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    setThreads(loadThreads());
    void load();
  }, [load]);

  const answered = queries.filter((query) => query.answered).length;
  const gaps = queries.filter((query) => !query.answered);
  const positive = feedback.filter((item) => item.rating === 1).length;

  const stats = [
    { label: "Questions asked", value: queries.length },
    {
      label: "Answered from docs",
      value: queries.length ? `${Math.round((answered / queries.length) * 100)}%` : "—",
    },
    { label: "Thumbs up", value: `${positive}/${feedback.length}` },
  ];

  return (
    <AppShell
      threads={threads}
      onNewThread={() => {
        const thread = createThread();
        void navigate({ to: "/c/$threadId", params: { threadId: thread.id } });
      }}
    >
      <div className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto px-6 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The last 100 questions, what got answered, and where your documentation has gaps.
        </p>

        <div className="mt-6 grid grid-cols-3 gap-3">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-lg border border-border bg-card p-4">
              <p className="text-xl font-semibold">{stat.value}</p>
              <p className="text-xs text-muted-foreground">{stat.label}</p>
            </div>
          ))}
        </div>

        <section className="mt-8">
          <h2 className="mb-3 text-sm font-medium text-muted-foreground">Unanswered questions</h2>
          {gaps.length === 0 ? (
            <p className="rounded-lg border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
              No documentation gaps yet.
            </p>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
              {gaps.slice(0, 20).map((query) => (
                <li key={query.id} className="px-4 py-2 text-sm">
                  {query.question}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-8">
          <h2 className="mb-3 text-sm font-medium text-muted-foreground">Recent questions</h2>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : queries.length === 0 ? (
            <p className="rounded-lg border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
              No questions asked yet.
            </p>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
              {queries.map((query) => (
                <li key={query.id} className="flex items-center gap-3 px-4 py-2">
                  <span className="min-w-0 flex-1 truncate text-sm">{query.question}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {query.answered ? (query.confidence ?? "answered") : "no match"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}