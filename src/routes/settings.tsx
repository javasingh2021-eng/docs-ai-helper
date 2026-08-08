import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import {
  DEFAULT_SETTINGS,
  createThread,
  loadSettings,
  loadThreads,
  saveSettings,
  type Settings,
  type Thread,
} from "@/lib/threads";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — DocGround" },
      {
        name: "description",
        content: "Choose how answers are generated: built-in retrieval or your own n8n workflow.",
      },
      { property: "og:title", content: "Settings — DocGround" },
      {
        property: "og:description",
        content: "Tune retrieval depth and point the chat at an external n8n webhook if you prefer.",
      },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const navigate = useNavigate();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [allTags, setAllTags] = useState<string[]>([]);

  useEffect(() => {
    setThreads(loadThreads());
    setSettings(loadSettings());
    void supabase
      .from("documents")
      .select("tags")
      .then(({ data }) => {
        const tags = new Set<string>();
        for (const row of data ?? []) for (const tag of row.tags ?? []) tags.add(tag);
        setAllTags([...tags].sort());
      });
  }, []);

  return (
    <AppShell
      threads={threads}
      onNewThread={() => {
        const thread = createThread();
        void navigate({ to: "/c/$threadId", params: { threadId: thread.id } });
      }}
    >
      <div className="mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-6 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Stored in this browser only.</p>

        <form
          className="mt-8 space-y-8"
          onSubmit={(event) => {
            event.preventDefault();
            if (settings.mode === "n8n" && !settings.webhookUrl.trim()) {
              toast.error("Add your n8n webhook URL first.");
              return;
            }
            saveSettings(settings);
            toast.success("Settings saved.");
          }}
        >
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">Answer engine</legend>
            {(
              [
                {
                  value: "builtin",
                  title: "Built-in retrieval",
                  hint: "Search your indexed documents and answer with grounded citations.",
                },
                {
                  value: "n8n",
                  title: "External n8n workflow",
                  hint: "Forward each question to your own n8n Chat/Webhook endpoint.",
                },
              ] as const
            ).map((option) => (
              <label
                key={option.value}
                className="flex cursor-pointer gap-3 rounded-lg border border-border bg-card p-4 has-[:checked]:border-ring"
              >
                <input
                  type="radio"
                  name="mode"
                  value={option.value}
                  checked={settings.mode === option.value}
                  onChange={() => setSettings((prev) => ({ ...prev, mode: option.value }))}
                  className="mt-1 accent-primary"
                />
                <span>
                  <span className="block text-sm font-medium">{option.title}</span>
                  <span className="block text-xs text-muted-foreground">{option.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="space-y-2">
            <Label htmlFor="webhook">n8n webhook URL</Label>
            <Input
              id="webhook"
              type="url"
              placeholder="https://your-instance.app.n8n.cloud/webhook/chat"
              value={settings.webhookUrl}
              disabled={settings.mode !== "n8n"}
              onChange={(event) => setSettings((prev) => ({ ...prev, webhookUrl: event.target.value }))}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="topk">Passages retrieved per question: {settings.topK}</Label>
            <input
              id="topk"
              type="range"
              min={1}
              max={10}
              step={1}
              value={settings.topK}
              onChange={(event) => setSettings((prev) => ({ ...prev, topK: Number(event.target.value) }))}
              className="w-full accent-primary"
            />
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-4">
            <input
              type="checkbox"
              checked={settings.showWork}
              onChange={(event) => setSettings((prev) => ({ ...prev, showWork: event.target.checked }))}
              className="mt-1 accent-primary"
            />
            <span>
              <span className="block text-sm font-medium">Show your work by default</span>
              <span className="block text-xs text-muted-foreground">
                Reveal the retrieved passages under every answer so you can verify them.
              </span>
            </span>
          </label>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Search only these categories</legend>
            <p className="text-xs text-muted-foreground">
              Tags are generated automatically when a document is indexed. Leave empty to search everything.
            </p>
            {allTags.length === 0 ? (
              <p className="text-xs text-muted-foreground">No tags yet — add a document first.</p>
            ) : (
              <div className="flex flex-wrap gap-2 pt-1">
                {allTags.map((tag) => {
                  const active = settings.tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          tags: active ? prev.tags.filter((t) => t !== tag) : [...prev.tags, tag],
                        }))
                      }
                      className={
                        active
                          ? "rounded-full border border-primary bg-primary/10 px-2.5 py-1 text-xs"
                          : "rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground hover:border-ring"
                      }
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            )}
          </fieldset>

          <Button type="submit">Save settings</Button>
        </form>
      </div>
    </AppShell>
  );
}