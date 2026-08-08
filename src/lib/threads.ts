import type { UIMessage } from "ai";

export type Thread = {
  id: string;
  title: string;
  updatedAt: number;
  messages: UIMessage[];
};

const THREADS_KEY = "rag.threads.v1";
export const SETTINGS_KEY = "rag.settings.v1";

export type Settings = {
  mode: "builtin" | "n8n";
  webhookUrl: string;
  topK: number;
  showWork: boolean;
  tags: string[];
};

export const DEFAULT_SETTINGS: Settings = {
  mode: "builtin",
  webhookUrl: "",
  topK: 5,
  showWork: false,
  tags: [],
};

function isBrowser() {
  return typeof window !== "undefined";
}

export function loadThreads(): Thread[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(THREADS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Thread[]) : [];
    return Array.isArray(parsed) ? parsed.sort((a, b) => b.updatedAt - a.updatedAt) : [];
  } catch {
    return [];
  }
}

export function saveThreads(threads: Thread[]) {
  if (!isBrowser()) return;
  window.localStorage.setItem(THREADS_KEY, JSON.stringify(threads));
}

export function newThreadId(): string {
  if (isBrowser() && "randomUUID" in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2, 12);
}

export function createThread(): Thread {
  const thread: Thread = {
    id: newThreadId(),
    title: "New conversation",
    updatedAt: Date.now(),
    messages: [],
  };
  saveThreads([thread, ...loadThreads()]);
  return thread;
}

export function getThread(id: string): Thread | undefined {
  return loadThreads().find((thread) => thread.id === id);
}

export function upsertThread(thread: Thread) {
  const rest = loadThreads().filter((existing) => existing.id !== thread.id);
  saveThreads([thread, ...rest]);
}

export function removeThread(id: string) {
  saveThreads(loadThreads().filter((thread) => thread.id !== id));
}

export function titleFrom(messages: UIMessage[]): string {
  const first = messages.find((message) => message.role === "user");
  if (!first) return "New conversation";
  const text = first.parts
    .map((part) => (part.type === "text" ? part.text : ""))
    .join(" ")
    .trim();
  if (!text) return "New conversation";
  return text.length > 48 ? `${text.slice(0, 48)}…` : text;
}

export function loadSettings(): Settings {
  if (!isBrowser()) return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: Settings) {
  if (!isBrowser()) return;
  window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}