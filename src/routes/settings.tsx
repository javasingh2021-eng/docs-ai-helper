import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

  useEffect(() => {
    setThreads(loadThreads());
    setSettings(loadSettings());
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

          <Button type="submit">Save settings</Button>
        </form>
      </div>
    </AppShell>
  );
}