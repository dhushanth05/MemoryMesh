import React, { useEffect, useRef, useState } from "react";
import { HelpCircle, MessageSquare, Search, X } from "lucide-react";
import type { AskResponse } from "../types/memory";

interface AskLauncherProps {
  onAsk: (question: string) => Promise<AskResponse>;
  onSelectMemory: (id: string) => void;
  onStartTour: () => void;
  tourOpen: boolean;
}

const SAMPLE_QUESTIONS = [
  "What does Server A use now?",
  "What did Server A use in February?",
  "What does Server A staging use?",
  "Which memories need re-validation?",
];

export const AskLauncher: React.FC<AskLauncherProps> = ({
  onAsk,
  onSelectMemory,
  onStartTour,
  tourOpen,
}) => {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("What does Server A use now?");
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<AskResponse | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !tourOpen) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, tourOpen]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  const runQuestion = async (q: string) => {
    if (!q.trim()) return;
    setLoading(true);
    try {
      const res = await onAsk(q.trim());
      setResponse(res);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runQuestion(question);
  };

  return (
    <>
      {/* Slide-over panel (>=640px) / full-width bottom sheet (<640px) */}
      {open && (
        <div
          role="dialog"
          aria-label="Ask memory"
          className="fixed inset-x-0 bottom-0 z-[46] flex max-h-[85vh] flex-col rounded-t-[14px] border border-rule bg-surface shadow-xl sm:inset-x-auto sm:bottom-20 sm:right-6 sm:z-[45] sm:w-[380px] sm:rounded-[10px]"
        >
          <div className="flex items-start justify-between border-b border-rule px-5 py-3.5">
            <div>
              <h2 className="font-serif text-base font-semibold text-ink">
                Ask memory
              </h2>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Answers come only from stored, conflict-resolved memory
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Ask memory"
              className="rounded-md p-1 text-ink-muted transition hover:bg-surface-2 hover:text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {/* Quick Demo Prompts */}
            <div className="mb-3 flex flex-wrap gap-1.5">
              {SAMPLE_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setQuestion(q);
                    void runQuestion(q);
                  }}
                  className="rounded-md border border-rule bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-ink transition hover:border-accent hover:text-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                >
                  {q}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="flex gap-2">
              <input
                ref={inputRef}
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask about current, historical, or staging state..."
                className="flex-1 rounded-md border border-rule bg-surface-2 px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
              />
              <button
                type="submit"
                disabled={loading}
                className="flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-xs font-semibold text-accent-ink transition hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-50"
              >
                <Search className="h-3.5 w-3.5" />
                Ask
              </button>
            </form>

            {response && (
              <div className="mt-3 rounded-lg border border-rule bg-surface-2/60 p-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-ink">
                    {response.answer}
                  </span>
                  <span className="shrink-0 rounded-full border border-rule bg-surface px-2 py-0.5 font-mono text-[11px] font-medium text-status-current">
                    conf: {response.confidence.toFixed(2)}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-ink-muted">
                  {response.explanation}
                </p>
                {response.memories_used.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {response.memories_used.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSelectMemory(m.id)}
                        className="rounded-md border border-ink/25 bg-surface px-2 py-1 font-mono text-[11px] text-ink transition hover:border-accent hover:text-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                      >
                        {m.id}: {m.subject} ({m.value})
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fixed Bottom-Right Launcher Bar (above everything except Tour z-50) */}
      <div className="fixed bottom-2.5 right-4 z-[45] flex items-center gap-2">
        <button
          type="button"
          onClick={onStartTour}
          className="flex items-center gap-1.5 rounded-full border border-ink/30 bg-surface px-3 py-2 text-xs font-medium text-ink shadow-sm transition hover:-translate-y-0.5 hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-accent/50 focus:ring-offset-2 focus:ring-offset-paper"
        >
          <HelpCircle className="h-3.5 w-3.5 text-accent" />
          Take the tour
        </button>

        <button
          type="button"
          data-tour="ask-launcher"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-2 text-xs font-semibold text-accent-ink shadow-md transition hover:-translate-y-0.5 hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-accent/60 focus:ring-offset-2 focus:ring-offset-paper"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          Ask memory
        </button>
      </div>
    </>
  );
};
