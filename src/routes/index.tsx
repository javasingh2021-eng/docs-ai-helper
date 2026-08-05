import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { createThread, loadThreads } from "@/lib/threads";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "DocGround — Chat with your own documents" },
      {
        name: "description",
        content:
          "Upload PDFs, DOCX, notes and spreadsheets, then ask questions and get answers grounded in your own files.",
      },
      { property: "og:title", content: "DocGround — Chat with your own documents" },
      {
        property: "og:description",
        content: "A private knowledge base you can talk to, with source citations on every answer.",
      },
    ],
  }),
  component: Index,
});

function Index() {
  const navigate = useNavigate();

  useEffect(() => {
    const existing = loadThreads();
    const thread = existing[0] ?? createThread();
    void navigate({ to: "/c/$threadId", params: { threadId: thread.id }, replace: true });
  }, [navigate]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <p className="text-sm text-muted-foreground">Opening your workspace…</p>
    </div>
  );
}
