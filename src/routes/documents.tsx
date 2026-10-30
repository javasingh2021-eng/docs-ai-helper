import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  ChevronDown,
  Copy,
  Download,
  FileText,
  ListTree,
  Loader2,
  Trash2,
  Upload,
  Youtube,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { deleteDocument, ingestDocument, ingestYouTube } from "@/lib/rag.functions";
import { exportDocx, exportPdf } from "@/lib/export-report";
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

type SectionSummary = { title: string; summary: string };
type KeyTerm = { term: string; definition: string };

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
  rich_summary: string | null;
  section_summaries: SectionSummary[] | null;
  key_takeaways: string[] | null;
  key_terms: KeyTerm[] | null;
  tags: string[] | null;
  category: string | null;
};

function asSections(value: unknown): SectionSummary[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is { title: string; summary: string } => {
      const record = item as Record<string, unknown>;
      return typeof record?.["title"] === "string" && typeof record?.["summary"] === "string";
    })
    .map((item) => ({ title: item["title"], summary: item["summary"] }));
}

function asStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function asTerms(value: unknown): KeyTerm[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is { term: string; definition: string } => {
      const record = item as Record<string, unknown>;
      return typeof record?.["term"] === "string" && typeof record?.["definition"] === "string";
    })
    .map((item) => ({ term: item["term"], definition: item["definition"] }));
}

/** Expandable rich-summary panel: overall, section-wise, takeaways and key terms. */
function SummaryPanel({
  doc,
  open,
  onToggle,
}: {
  doc: DocRow;
  open: boolean;
  onToggle: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const overall = doc.rich_summary ?? doc.summary;
  const sections = asSections(doc.section_summaries);
  const takeaways = asStrings(doc.key_takeaways);
  const terms = asTerms(doc.key_terms);
  if (!overall && sections.length === 0) return null;

  const plainText = [
    `Summary of ${doc.source}`,
    overall ? `Overview\n${overall}` : "",
    sections.map((s) => `\n## ${s.title}\n${s.summary}`).join("\n"),
    takeaways.length ? `\nKey takeaways\n${takeaways.map((t, i) => `${i + 1}. ${t}`).join("\n")}` : "",
    terms.length ? `\nKey terms\n${terms.map((t) => `- ${t.term}: ${t.definition}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(plainText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy the summary.");
    }
  };

  return (
    <div className="mt-2 w-full rounded-lg border border-border bg-background/60">
      <div className="flex items-center justify-between px-3 py-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex flex-1 items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ListTree className="h-3.5 w-3.5" />
          Document summary
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label="Copy summary"
          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:text-foreground"
        >
          {copied ? "Copied" : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>
      {open ? (
        <div className="space-y-3 border-t border-border px-3 py-3 text-xs leading-relaxed">
          {overall ? (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Overview</p>
              <p className="text-foreground">{overall}</p>
            </div>
          ) : null}
          {sections.length > 0 ? (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">By section</p>
              <ul className="space-y-2">
                {sections.map((section) => (
                  <li key={section.title}>
                    <p className="font-medium text-foreground">{section.title}</p>
                    <p className="text-muted-foreground">{section.summary}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {takeaways.length > 0 ? (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Key takeaways</p>
              <ol className="list-decimal space-y-0.5 pl-4 text-muted-foreground">
                {takeaways.map((takeaway, index) => (
                  <li key={index}>{takeaway}</li>
                ))}
              </ol>
            </div>
          ) : null}
          {terms.length > 0 ? (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Key terms</p>
              <ul className="space-y-0.5">
                {terms.map((item) => (
                  <li key={item.term}>
                    <span className="font-medium text-foreground">{item.term}</span>{" "}
                    <span className="text-muted-foreground">— {item.definition}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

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
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const fileRef = useRef<HTMLInputElement | null>(null);

  const refresh = useCallback(async () => {
    const { data, error } = await supabase
      .from("documents")
      .select(
        "id, source, file_type, byte_size, chunk_count, status, error_message, ingested_at, summary, rich_summary, section_summaries, key_takeaways, key_terms, tags, category",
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
          toast.error("This file type isn't supported. Try PDF, DOCX, JPG, PNG, TXT or CSV.");
          continue;
        }
        setBusy(file.name);
        setStage("Reading");
        try {
          const { type, text } = await extractText(file, () => setStage("Running OCR on"));
          setStage("Summarizing");
          const result = await ingestDocument({
            data: { source: file.name, fileType: type, byteSize: file.size, text },
          });
          if (result.duplicateOf) {
            toast.info(`${file.name} is already indexed as ${result.duplicateOf} — skipped.`);
          } else {
            toast.success(`${file.name} indexed into ${result.chunks} passages.`);
            setExpanded((prev) => ({ ...prev, [result.documentId]: true }));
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

  const [ytUrl, setYtUrl] = useState("");
  const addVideo = useCallback(async () => {
    const url = ytUrl.trim();
    if (!/youtu\.?be/.test(url)) {
      toast.error("Please paste a valid YouTube link.");
      return;
    }
    setBusy("YouTube video");
    setStage("Fetching transcript for");
    try {
      const result = await ingestYouTube({ data: { url } });
      if (result.duplicateOf) toast.info(`Already indexed as ${result.duplicateOf}.`);
      else {
        toast.success(`Video transcript indexed into ${result.chunks} passages.`);
        setExpanded((prev) => ({ ...prev, [result.documentId]: true }));
      }
      setYtUrl("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add this video.");
    } finally {
      setBusy(null);
      await refresh();
    }
  }, [ytUrl, refresh]);

  const askAbout = (keyword: string) => {
    sessionStorage.setItem("docground:pending-question", `What does the document say about ${keyword}?`);
    const thread = createThread();
    void navigate({ to: "/c/$threadId", params: { threadId: thread.id } });
  };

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
          <h1 className="text-2xl font-semibold tracking-tight">Upload it. Ask it. Understand it.</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            PDF, DOCX, JPG, PNG, TXT, CSV or a YouTube link. Everything you add here becomes searchable in chat.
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
            accept=".pdf,.docx,.txt,.md,.csv,.jpg,.jpeg,.png,.webp"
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

        <p className="my-3 text-center text-xs text-muted-foreground">or</p>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void addVideo();
          }}
        >
          <div className="relative flex-1">
            <Youtube className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              aria-label="YouTube link"
              value={ytUrl}
              onChange={(event) => setYtUrl(event.target.value)}
              placeholder="Paste a YouTube link"
              className="h-10 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <Button type="submit" disabled={!!busy || ytUrl.trim().length === 0}>Go</Button>
        </form>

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
                <li key={doc.id} className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{doc.source}</p>
                      <p className="text-xs text-muted-foreground">
                        {doc.file_type.toUpperCase()} · {formatBytes(doc.byte_size)} · {doc.chunk_count} passages
                        {doc.status !== "ready" ? ` · ${doc.status}` : ""}
                      </p>
                      {doc.summary && doc.summary !== doc.rich_summary ? (
                        <p className="mt-1 text-xs text-muted-foreground">{doc.summary}</p>
                      ) : null}
                      {doc.tags && doc.tags.length > 0 ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {doc.tags.map((tag) => (
                            <button
                              type="button"
                              key={tag}
                              onClick={() => askAbout(tag)}
                              title={`Ask about ${tag}`}
                              className="rounded-full border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground hover:border-ring hover:text-foreground"
                            >
                              {tag}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <Button variant="ghost" size="sm" aria-label={`Download PDF report for ${doc.source}`} onClick={() => void exportPdf(doc)}>
                      <Download className="h-3.5 w-3.5" /> PDF
                    </Button>
                    <Button variant="ghost" size="sm" aria-label={`Download Word report for ${doc.source}`} onClick={() => void exportDocx(doc)}>
                      <Download className="h-3.5 w-3.5" /> DOCX
                    </Button>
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
                  </div>
                  <SummaryPanel
                    doc={doc}
                    open={expanded[doc.id] ?? false}
                    onToggle={() => setExpanded((prev) => ({ ...prev, [doc.id]: !prev[doc.id] }))}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}