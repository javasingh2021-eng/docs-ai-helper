import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, Loader2, RotateCcw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { generateQuiz } from "@/lib/rag.functions";
import { createThread, loadThreads, type Thread } from "@/lib/threads";

export const Route = createFileRoute("/quiz")({
  head: () => ({
    meta: [
      { title: "Quiz & flashcards — DocGround" },
      { name: "description", content: "Test yourself with quizzes and flashcards generated from your own documents." },
      { property: "og:title", content: "Quiz & flashcards — DocGround" },
      { property: "og:description", content: "Multiple-choice quizzes and flip cards built only from your uploaded material." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: QuizPage,
});

type Quiz = Awaited<ReturnType<typeof generateQuiz>>;

function QuizPage() {
  const navigate = useNavigate();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [docs, setDocs] = useState<Array<{ id: string; source: string }>>([]);
  const [docId, setDocId] = useState("");
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<"quiz" | "cards">("quiz");
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [flipped, setFlipped] = useState<Record<number, boolean>>({});

  useEffect(() => {
    setThreads(loadThreads());
    void supabase
      .from("documents")
      .select("id, source")
      .eq("status", "ready")
      .order("ingested_at", { ascending: false })
      .then(({ data }) => {
        setDocs(data ?? []);
        if (data?.[0]) setDocId(data[0].id);
      });
  }, []);

  const start = async () => {
    if (!docId) return;
    setLoading(true);
    setQuiz(null);
    try {
      const result = await generateQuiz({ data: { documentId: docId } });
      setQuiz(result);
      setIndex(0);
      setPicked(null);
      setScore(0);
      setFlipped({});
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create a quiz.");
    } finally {
      setLoading(false);
    }
  };

  const question = quiz?.questions[index];
  const finished = quiz && index >= quiz.questions.length;

  return (
    <AppShell
      threads={threads}
      onNewThread={() => {
        const thread = createThread();
        void navigate({ to: "/c/$threadId", params: { threadId: thread.id } });
      }}
    >
      <div className="mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-6 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Quiz me</h1>
        <p className="mt-1 text-sm text-muted-foreground">Questions and flashcards made only from your document.</p>

        <div className="mt-6 flex flex-wrap gap-2">
          <select
            aria-label="Document"
            value={docId}
            onChange={(event) => setDocId(event.target.value)}
            className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 text-sm"
          >
            {docs.length === 0 ? <option value="">No documents yet</option> : null}
            {docs.map((doc) => (
              <option key={doc.id} value={doc.id}>{doc.source}</option>
            ))}
          </select>
          <Button onClick={() => void start()} disabled={!docId || loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {quiz ? "New quiz" : "Create quiz"}
          </Button>
        </div>

        {quiz ? (
          <div className="mt-6 flex gap-1 rounded-lg border border-border bg-card p-1 text-sm" role="tablist">
            {(["quiz", "cards"] as const).map((value) => (
              <button
                key={value}
                role="tab"
                type="button"
                aria-selected={mode === value}
                onClick={() => setMode(value)}
                className={`flex-1 rounded-md px-3 py-1.5 ${mode === value ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              >
                {value === "quiz" ? "Quiz" : "Flashcards"}
              </button>
            ))}
          </div>
        ) : null}

        {quiz && mode === "quiz" ? (
          finished ? (
            <div className="mt-6 rounded-xl border border-border bg-card p-8 text-center">
              <p className="text-3xl font-semibold">{score} / {quiz.questions.length}</p>
              <p className="mt-1 text-sm text-muted-foreground">Final score</p>
              <Button className="mt-4" variant="outline" onClick={() => { setIndex(0); setPicked(null); setScore(0); }}>
                <RotateCcw className="h-4 w-4" /> Try again
              </Button>
            </div>
          ) : question ? (
            <div className="mt-6 rounded-xl border border-border bg-card p-5">
              <p className="text-xs text-muted-foreground">Question {index + 1} of {quiz.questions.length}</p>
              <p className="mt-2 text-base font-medium">{question.question}</p>
              <div className="mt-4 grid gap-2">
                {question.options.map((option, i) => {
                  const correct = picked !== null && i === question.answer;
                  const wrong = picked === i && i !== question.answer;
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={picked !== null}
                      onClick={() => { setPicked(i); if (i === question.answer) setScore((s) => s + 1); }}
                      className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left text-sm transition-colors ${
                        correct ? "border-grounded bg-grounded/10" : wrong ? "border-destructive bg-destructive/10" : "border-border hover:border-ring"
                      }`}
                    >
                      {option}
                      {correct ? <Check className="h-4 w-4 text-grounded" /> : wrong ? <X className="h-4 w-4 text-destructive" /> : null}
                    </button>
                  );
                })}
              </div>
              {picked !== null ? (
                <>
                  <p className="mt-4 text-sm text-muted-foreground">{question.explanation}</p>
                  <Button className="mt-4" onClick={() => { setIndex((n) => n + 1); setPicked(null); }}>
                    {index + 1 === quiz.questions.length ? "See score" : "Next question"}
                  </Button>
                </>
              ) : null}
            </div>
          ) : null
        ) : null}

        {quiz && mode === "cards" ? (
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {quiz.flashcards.map((card, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setFlipped((f) => ({ ...f, [i]: !f[i] }))}
                className="min-h-32 rounded-xl border border-border bg-card p-4 text-left text-sm hover:border-ring"
              >
                <p className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">{flipped[i] ? "Answer" : "Tap to flip"}</p>
                <p className={flipped[i] ? "" : "font-medium"}>{flipped[i] ? card.back : card.front}</p>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
