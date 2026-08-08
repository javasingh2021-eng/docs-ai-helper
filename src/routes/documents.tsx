import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { FileText, Loader2, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { deleteDocument, ingestDocument } from "@/lib/rag.functions";
import { detectType, extractText } from "@/lib/rag/extract";
import { createThread, loadThreads, type Thread } from "@/lib/threads";

export const Route = createFileRoute("/documents")({
  head: () => ({
    meta: [
      { title: "Documents — DocGround" },
      {
        name: "description",
        content: "Upload and manage the PDFs, DOCX, text and CSV files your chatbot answers from.",
      },
      { property: "og:title", content: "Documents — DocGround" },
      {
        property: "og:description",
        content: "Your knowledge base: add files, see how they were indexed, and remove what's stale.",
      },
    ],
  }),
  component: DocumentsPage,
});

type DocRow = {
  id: string;
  source: string;
  file_type: string;
  byte_size: number;
  chunk_count: number;
  status: string;
  error_message: string | null;
  ingested_at: string;
  summary: string | null;
  tags: string[] | null;
  category: string | null;
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function DocumentsPage() {
  const navigate = useNavigate();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [stage, setStage] = useState<string>("Indexing");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const refresh = useCallback(async () => {
    const { data, error } = await supabase
      .from("documents")
      .select(
        "id, source, file_type, byte_size, chunk_count, status, error_message, ingested_at, summary, tags, category",
      )
      .order("ingested_at", { ascending: false });
    if (error) {
      toast.error("Could not load your documents.");
    } else {
      setDocs((data ?? []) as DocRow[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    setThreads(loadThreads());
    void refresh();
  }, [refresh]);

  const handleFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      for (const file of Array.from(files)) {
        if (!detectType(file.name)) {
          toast.error(`${file.name}: unsupported file type.`);
          continue;
        }
        setBusy(file.name);
        setStage("Reading");
        try {
          const { type, text } = await extractText(file, () => setStage("Running OCR on"));
          setStage("Indexing");
          const result = await ingestDocument({
            data: { source: file.name, fileType: type, byteSize: file.size, text },
          });
          if (result.duplicateOf) {
            toast.info(`${file.name} is already indexed as ${result.duplicateOf} — skipped.`);
          } else {
            toast.success(`${file.name} indexed into ${result.chunks} passages.`);
          }
        } catch (error) {
          toast.error(error instanceof Error ? error.message : `Could not index ${file.name}.`);
        } finally {
          setBusy(null);
        }
      }
      await refresh();
    },
    [refresh],
  );

  return (
    <AppShell
      threads={threads}
      onNewThread={() => {
        const thread = createThread();
        void navigate({ to: "/c/$threadId", params: { threadId: thread.id } });
      }}
    >
      <div className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto px-6 py-10">
        <header className="mb-8">
          <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            PDF, DOCX, TXT, MD and CSV. Everything you add here becomes searchable in chat.
          </p>
        </header>

        <label
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            void handleFiles(event.dataTransfer.files);
          }}
          className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center transition-colors hover:border-ring"
        >
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".pdf,.docx,.txt,.md,.csv"
            className="sr-only"
            onChange={(event) => {
              void handleFiles(event.target.files);
              event.target.value = "";
            }}
          />
          {busy ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              <p className="text-sm text-muted-foreground">{stage} {busy}…</p>
            </>
          ) : (
            <>
              <Upload className="h-5 w-5 text-muted-foreground" />
              <p className="text-sm font-medium">Drop files here or click to browse</p>
              <p className="text-xs text-muted-foreground">Text is extracted in your browser, then indexed.</p>
            </>
          )}
        </label>

        <section className="mt-10">
          <h2 className="mb-3 text-sm font-medium text-muted-foreground">
            Indexed files {docs.length > 0 ? `(${docs.length})` : ""}
          </h2>

          {loading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : docs.length === 0 ? (
            <p className="rounded-lg border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
              Nothing indexed yet. Add a file above to get started.
            </p>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
              {docs.map((doc) => (
                <li key={doc.id} className="flex items-center gap-3 px-4 py-3">
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{doc.source}</p>
                    <p className="text-xs text-muted-foreground">
                      {doc.file_type.toUpperCase()} · {formatBytes(doc.byte_size)} · {doc.chunk_count} passages
                      {doc.status !== "ready" ? ` · ${doc.status}` : ""}
                    </p>
                    {doc.summary ? (
                      <p className="mt-1 text-xs text-muted-foreground">{doc.summary}</p>
                    ) : null}
                    {doc.tags && doc.tags.length > 0 ? (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {doc.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${doc.source}`}
                    onClick={async () => {
                      try {
                        await deleteDocument({ data: { id: doc.id } });
                        toast.success(`${doc.source} removed.`);
                        await refresh();
                      } catch {
                        toast.error("Could not remove this document.");
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}