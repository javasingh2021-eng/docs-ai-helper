import { Link } from "@tanstack/react-router";
import { BarChart3,
  GraduationCap, FileText, MessageSquare, Plus, Settings2, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

import logo from "@/assets/logo.png";
import { AuroraBackground } from "@/components/aurora-background";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";
import type { Thread } from "@/lib/threads";

type AppShellProps = {
  children: ReactNode;
  threads?: Thread[];
  activeThreadId?: string;
  onNewThread?: () => void;
  onDeleteThread?: (id: string) => void;
};

export function AppShell({
  children,
  threads = [],
  activeThreadId,
  onNewThread,
  onDeleteThread,
}: AppShellProps) {
  return (
    <div className="relative flex h-screen w-full overflow-hidden text-foreground">
      <AuroraBackground />

      <header className="absolute left-0 right-0 top-0 z-20 flex items-center justify-between border-b border-sidebar-border bg-sidebar/70 px-3 py-2 backdrop-blur-xl md:hidden">
        <div className="flex items-center gap-2">
          <img src={logo} alt="" width={24} height={24} className="h-6 w-6" />
          <span className="text-sm font-semibold">DocGround</span>
        </div>
        <ThemeToggle />
      </header>

      <aside className="hidden w-72 shrink-0 flex-col border-r border-sidebar-border bg-sidebar/70 backdrop-blur-xl md:flex">
        <div className="flex items-center justify-between gap-2 px-4 py-4">
          <div className="flex items-center gap-2">
            <img src={logo} alt="" width={28} height={28} className="h-7 w-7" />
            <div className="leading-tight">
              <p className="text-sm font-semibold">DocGround</p>
              <p className="text-xs text-muted-foreground">Answers from your docs</p>
            </div>
          </div>
          <ThemeToggle />
        </div>

        {onNewThread ? (
          <div className="px-3 pb-3">
            <Button onClick={onNewThread} className="w-full justify-start gap-2" size="sm">
              <Plus className="h-4 w-4" />
              New conversation
            </Button>
          </div>
        ) : null}

        <nav className="flex-1 overflow-y-auto px-2 pb-2">
          <p className="px-2 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Conversations
          </p>
          <ul className="space-y-0.5">
            {threads.length === 0 ? (
              <li className="px-2 py-1 text-xs text-muted-foreground">No conversations yet.</li>
            ) : null}
            {threads.map((thread) => (
              <li
                key={thread.id}
                className={cn(
                  "group flex items-center gap-1 rounded-md px-1",
                  thread.id === activeThreadId
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "hover:bg-sidebar-accent/50",
                )}
              >
                <Link
                  to="/c/$threadId"
                  params={{ threadId: thread.id }}
                  className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-sm"
                >
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-60" />
                  <span className="truncate">{thread.title}</span>
                </Link>
                {onDeleteThread ? (
                  <button
                    type="button"
                    aria-label={`Delete ${thread.title}`}
                    onClick={() => onDeleteThread(thread.id)}
                    className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t border-sidebar-border p-2">
          <Link
            to="/documents"
            className="flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-sidebar-accent/60"
            activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground" }}
          >
            <FileText className="h-4 w-4 opacity-70" />
            Documents
          </Link>
          <Link
            to="/quiz"
            className="flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-sidebar-accent/60"
            activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground" }}
          >
            <GraduationCap className="h-4 w-4 opacity-70" />
            Quiz
          </Link>
          <Link
            to="/analytics"
            className="flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-sidebar-accent/60"
            activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground" }}
          >
            <BarChart3 className="h-4 w-4 opacity-70" />
            Analytics
          </Link>
          <Link
            to="/settings"
            className="flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-sidebar-accent/60"
            activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground" }}
          >
            <Settings2 className="h-4 w-4 opacity-70" />
            Settings
          </Link>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col pt-12 md:pt-0">
        {children}
        <footer className="border-t border-border/60 px-4 py-1.5 text-center text-[11px] text-muted-foreground">
          Built to support UN SDG 4: Quality Education.
        </footer>
      </main>
    </div>
  );
}