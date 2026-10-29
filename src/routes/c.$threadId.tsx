import { useChat } from "@ai-sdk/react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { DefaultChatTransport, type UIMessage } from "ai";
import { BookOpenCheck, ChevronDown, SearchX, ThumbsDown, ThumbsUp } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import logo from "@/assets/logo.png";
import introVideo from "@/assets/intro.mp4.asset.json";
import { AppShell } from "@/components/app-shell";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { StudyCard, type Study } from "@/components/study-card";
import { VoiceInput } from "@/components/voice-input";
import { submitFeedback } from "@/lib/rag.functions";
import { CONFIDENCE_LABEL, type Confidence } from "@/lib/rag/confidence";
import { locationLabel } from "@/lib/rag/chunk";
import {
  createThread,
  getThread,
  loadSettings,
  loadThreads,
  removeThread,
  titleFrom,
  upsertThread,
  type Thread,
} from "@/lib/threads";

export const Route = createFileRoute("/c/$threadId")({
  head: () => ({
    meta: [
      { title: "Chat — DocGround" },
      {
        name: "description",
        content: "Ask questions about your uploaded documents and get answers with source citations.",
      },
      { property: "og:title", content: "Chat — DocGround" },
      {
        property: "og:description",
        content: "Grounded answers from your own document set, never open-domain guesses.",
      },
    ],
  }),
  component: ChatPage,
});

type SourceRef = {
  source: string;
  chunkIndex: number;
  totalChunks: number;
  pageNumber: number | null;
  paragraphNumber: number | null;
  similarity: number;
  content?: string;
};

type SourceMeta = {
  grounded: boolean;
  sources: SourceRef[];
  confidence?: Confidence | null;
  rewrittenQuery?: string | null;
};

function sourcesOf(message: UIMessage): SourceMeta | null {
  for (const part of message.parts) {
    if (part.type === "data-sources") {
      return (part as { data: SourceMeta }).data;
    }
  }
  return null;
}

function studyOf(message: UIMessage): Study | null {
  for (const part of message.parts) {
    if (part.type === "data-study") return (part as { data: Study | null }).data;
  }
  return null;
}

function textOf(message: UIMessage): string {
  return message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");
}

function ChatPage() {
  const { threadId } = Route.useParams();
  const navigate = useNavigate();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [initialMessages, setInitialMessages] = useState<UIMessage[] | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const stored = loadThreads();
    const current = stored.find((thread) => thread.id === threadId);
    if (!current) {
      const fresh: Thread = { id: threadId, title: "New conversation", updatedAt: Date.now(), messages: [] };
      upsertThread(fresh);
      setThreads([fresh, ...stored]);
      setInitialMessages([]);
      return;
    }
    setThreads(stored);
    setInitialMessages(current.messages);
  }, [threadId]);

  if (initialMessages === null) {
    return (
      <AppShell threads={threads} activeThreadId={threadId}>
        <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          Loading conversation…
        </div>
      </AppShell>
    );
  }

  return (
    <ChatWindow
      key={threadId}
      threadId={threadId}
      initialMessages={initialMessages}
      threads={threads}
      onThreadsChange={setThreads}
      onNewThread={() => {
        const thread = createThread();
        void navigate({ to: "/c/$threadId", params: { threadId: thread.id } });
      }}
      onDeleteThread={(id) => {
        removeThread(id);
        const remaining = loadThreads();
        setThreads(remaining);
        if (id === threadId) {
          const next = remaining[0] ?? createThread();
          void navigate({ to: "/c/$threadId", params: { threadId: next.id }, replace: true });
        }
      }}
      textareaRef={textareaRef}
    />
  );
}

type ChatWindowProps = {
  threadId: string;
  initialMessages: UIMessage[];
  threads: Thread[];
  onThreadsChange: (threads: Thread[]) => void;
  onNewThread: () => void;
  onDeleteThread: (id: string) => void;
  textareaRef: React.MutableRefObject<HTMLTextAreaElement | null>;
};

function ChatWindow({
  threadId,
  initialMessages,
  threads,
  onThreadsChange,
  onNewThread,
  onDeleteThread,
  textareaRef,
}: ChatWindowProps) {
  const [input, setInput] = useState("");
  const [showWork, setShowWork] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<Record<string, 1 | -1>>({});

  const { messages, sendMessage, status } = useChat({
    id: threadId,
    messages: initialMessages,
    transport: new DefaultChatTransport({
      api: "/api/chat",
      prepareSendMessagesRequest: ({ messages: outgoing }) => {
        const settings = loadSettings();
        return {
          body: {
            messages: outgoing,
            topK: settings.topK,
            mode: settings.mode,
            webhookUrl: settings.webhookUrl,
            tags: settings.tags,
            threadId,
          },
        };
      },
    }),
    onError: () => toast.error("Something went wrong — try asking again."),
  });

  const isBusy = status === "submitted" || status === "streaming";

  // A keyword chip on the Documents page can pre-fill the first question.
  useEffect(() => {
    const pending = sessionStorage.getItem("docground:pending-question");
    if (pending) {
      sessionStorage.removeItem("docground:pending-question");
      setInput(pending);
    }
  }, []);

  useEffect(() => {
    if (!isBusy) textareaRef.current?.focus();
  }, [isBusy, threadId, textareaRef]);

  useEffect(() => {
    if (messages.length === 0 || isBusy) return;
    const existing = getThread(threadId);
    upsertThread({
      id: threadId,
      title: existing?.title && existing.title !== "New conversation" ? existing.title : titleFrom(messages),
      updatedAt: Date.now(),
      messages,
    });
    onThreadsChange(loadThreads());
  }, [messages, isBusy, threadId, onThreadsChange]);

  const handleSubmit = useCallback(
    (_message: unknown, event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const text = input.trim();
      if (!text || isBusy) return;
      setInput("");
      void sendMessage({ text });
    },
    [input, isBusy, sendMessage],
  );

  const rate = useCallback(
    (messageId: string, rating: 1 | -1, question: string, answer: string) => {
      setFeedback((prev) => ({ ...prev, [messageId]: rating }));
      void submitFeedback({ data: { threadId, messageId, rating, question, answer } }).catch(() =>
        toast.error("Could not save your feedback."),
      );
    },
    [threadId],
  );

  return (
    <AppShell
      threads={threads}
      activeThreadId={threadId}
      onNewThread={onNewThread}
      onDeleteThread={onDeleteThread}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <Conversation className="flex-1">
          <ConversationContent className="mx-auto w-full max-w-2xl px-4 py-8">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-24 text-center">
                <video
                  src={introVideo.url}
                  autoPlay
                  muted
                  loop
                  playsInline
                  poster={logo}
                  aria-label="DocGround intro preview"
                  className="mb-2 aspect-square w-full max-w-64 rounded-[14px] object-cover"
                />
                <h1 className="text-lg font-semibold">Ask me anything about your documents</h1>
                <p className="max-w-sm text-sm text-muted-foreground">
                  I only answer from the files you've added. If it isn't in them, I'll say so.
                </p>
              </div>
            ) : null}

            {messages.map((message, messageIndex) => {
              const meta = sourcesOf(message);
              const body = textOf(message);
              const study = message.role === "assistant" ? studyOf(message) : null;
              const priorQuestion = textOf(messages[messageIndex - 1] ?? message);
              const isOpen = showWork[message.id] ?? loadSettings().showWork;
              return (
                <div key={message.id} className="mb-6">
                  <Message from={message.role}>
                    <MessageContent>
                      <MessageResponse>{body}</MessageResponse>
                    </MessageContent>
                  </Message>

                  {study ? (
                    <StudyCard
                      study={study}
                      confidence={meta?.confidence}
                      similarity={meta?.sources[0]?.similarity}
                    />
                  ) : null}

                  {message.role === "assistant" && meta ? (
                    <div className="mt-2 space-y-1 pl-1">
                      <p
                        className={
                          meta.grounded
                            ? "flex items-center gap-1.5 text-xs text-grounded"
                            : "flex items-center gap-1.5 text-xs text-muted-foreground"
                        }
                      >
                        {meta.grounded ? (
                          <BookOpenCheck className="h-3.5 w-3.5" />
                        ) : (
                          <SearchX className="h-3.5 w-3.5" />
                        )}
                        {meta.grounded ? "Answered from your documents" : "No matching passage found"}
                        {meta.confidence ? (
                          <span className="rounded-full border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                            {CONFIDENCE_LABEL[meta.confidence]}
                          </span>
                        ) : null}
                      </p>
                      {meta.rewrittenQuery ? (
                        <p className="text-xs text-muted-foreground">
                          Searched for: “{meta.rewrittenQuery}”
                        </p>
                      ) : null}
                      {meta.sources.length > 0 ? (
                        <p className="pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Sources
                        </p>
                      ) : null}
                      {meta.sources.map((source) => (
                        <div key={`${source.source}-${source.chunkIndex}`} className="text-xs text-muted-foreground">
                          <p>
                            {source.source} ·{" "}
                            {locationLabel(source.pageNumber, source.paragraphNumber) ??
                              `part ${source.chunkIndex + 1} of ${source.totalChunks}`}{" "}
                            · {Math.round(source.similarity * 100)}% match
                          </p>
                          {isOpen && source.content ? (
                            <p className="mt-1 whitespace-pre-wrap rounded-md border border-border bg-card/60 p-2 text-[11px] leading-relaxed">
                              {source.content}
                            </p>
                          ) : null}
                        </div>
                      ))}

                      <div className="flex items-center gap-1 pt-1">
                        {meta.sources.length > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setShowWork((prev) => ({ ...prev, [message.id]: !isOpen }))
                            }
                            className="flex items-center gap-1 rounded px-1 py-0.5 text-xs text-muted-foreground hover:text-foreground"
                          >
                            <ChevronDown
                              className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`}
                            />
                            {isOpen ? "Hide retrieved passages" : "Show your work"}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          aria-label="Helpful answer"
                          onClick={() => rate(message.id, 1, priorQuestion, body)}
                          className={`rounded p-1 hover:text-foreground ${feedback[message.id] === 1 ? "text-grounded" : "text-muted-foreground"}`}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Unhelpful answer"
                          onClick={() => rate(message.id, -1, priorQuestion, body)}
                          className={`rounded p-1 hover:text-foreground ${feedback[message.id] === -1 ? "text-destructive" : "text-muted-foreground"}`}
                        >
                          <ThumbsDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}

            {status === "submitted" ? (
              <div aria-live="polite">
                <Shimmer className="text-sm">Searching your documents…</Shimmer>
              </div>
            ) : null}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>

        <div className="border-t border-border bg-background/80 px-4 py-4">
          <div className="mx-auto w-full max-w-2xl">
              <PromptInput onSubmit={handleSubmit} className="rounded-[14px]">
                <PromptInputTextarea
                  ref={textareaRef}
                  autoFocus
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="Ask about your documents…"
                  disabled={isBusy}
                />
                <PromptInputFooter className="justify-between">
                  <VoiceInput
                    disabled={isBusy}
                    onTranscript={(text) => setInput((prev) => (prev ? `${prev} ${text}` : text))}
                  />
                  <PromptInputSubmit status={status} disabled={isBusy || input.trim().length === 0} />
                </PromptInputFooter>
              </PromptInput>
          </div>
        </div>
      </div>
    </AppShell>
  );
}