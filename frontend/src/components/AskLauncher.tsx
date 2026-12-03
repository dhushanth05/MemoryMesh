import React, { useEffect, useRef, useState } from "react";
import { HelpCircle, Loader2, MessageSquare, Search, X } from "lucide-react";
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

function confidenceBadgeStyle(conf: number): {
  bg: string;
  fg: string;
} {
  if (conf >= 0.7) {
    return { bg: "#DCFCE7", fg: "#14532D" };
  }
  if (conf >= 0.4) {
    return { bg: "#FEF3C7", fg: "#7A4B00" };
  }
  return { bg: "#FEE2E2", fg: "#7F1D1D" };
}

export const AskLauncher: React.FC<AskLauncherProps> = ({
  onAsk,
  onSelectMemory,
  onStartTour,
  tourOpen,
}) => {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [activeChip, setActiveChip] = useState<string | null>(null);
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
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    try {
      const res = await onAsk(trimmed);
      setResponse(res);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setActiveChip(SAMPLE_QUESTIONS.includes(question.trim()) ? question.trim() : null);
    await runQuestion(question);
  };

  const confStyle = response
    ? confidenceBadgeStyle(response.confidence)
    : null;

  return (
    <>
      {/* Subtle Dimmed Backdrop behind Ask Panel */}
      {open && (
        <div
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[44] bg-[#1F2430]/25"
        />
      )}

      {/* Fixed-Size Slide-Over Panel (>=640px: 400px x min(560px, 80vh)) / Mobile Bottom Sheet (<640px: 75vh) */}
      {open && (
        <div
          role="dialog"
          aria-label="Ask memory"
          className="fixed inset-x-0 bottom-0 z-[46] flex h-[75vh] flex-col overflow-hidden rounded-t-[14px] border border-[#BFB49C] bg-[#FFFFFF] shadow-[0_12px_40px_rgba(31,36,48,0.28)] sm:inset-x-auto sm:bottom-[62px] sm:right-4 sm:z-[45] sm:h-[min(560px,80vh)] sm:w-[400px] sm:rounded-[10px]"
        >
          {/* Zone 1: Fixed Header */}
          <div className="flex shrink-0 items-start justify-between border-b border-[#D9D0BE] bg-[#F6F1E7] px-5 py-3.5">
            <div>
              <h2 className="font-serif text-base font-semibold text-[#1F2430]">
                Ask memory
              </h2>
              <p className="mt-0.5 text-xs text-[#4B5160]">
                Answers come only from stored, conflict-resolved memory
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Ask memory"
              className="rounded-md p-1.5 text-[#4B5160] transition hover:bg-[#EFE8DA] hover:text-[#1F2430] focus:outline-none focus:ring-2 focus:ring-[#C2410C] focus:ring-offset-2"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Zone 2: Fixed Controls (Question Chips + Input + Ask Button) */}
          <div className="shrink-0 border-b border-[#D9D0BE] bg-[#FFFFFF] px-5 py-3.5">
            <div className="mb-3 flex flex-wrap gap-1.5">
              {SAMPLE_QUESTIONS.map((q) => {
                const isActive = activeChip === q;
                return (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      setQuestion(q);
                      setActiveChip(q);
                      void runQuestion(q);
                    }}
                    className={`rounded-md border px-2.5 py-1 text-left text-[11px] font-medium transition focus:outline-none focus:ring-2 focus:ring-[#C2410C] focus:ring-offset-2 ${
                      isActive
                        ? "border-[#C2410C] bg-[#C2410C] text-[#FFF7ED]"
                        : "border-[#1F2430]/25 bg-[#FFFFFF] text-[#1F2430] hover:border-[#C2410C] hover:bg-[#FFF1E6]"
                    }`}
                  >
                    {q}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSubmit} className="flex gap-2">
              <input
                ref={inputRef}
                type="text"
                value={question}
                onChange={(e) => {
                  setQuestion(e.target.value);
                  if (activeChip && e.target.value !== activeChip) {
                    setActiveChip(null);
                  }
                }}
                placeholder="Ask about current, historical, or staging state..."
                className="flex-1 rounded-md border border-[#8F8571] bg-[#FFFFFF] px-3 py-2 text-xs text-[#1F2430] placeholder:text-[#6B6F7A] focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30"
              />
              <button
                type="submit"
                disabled={loading}
                className="flex shrink-0 items-center gap-1.5 rounded-md bg-[#C2410C] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] transition hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-[#C2410C] focus:ring-offset-2 disabled:opacity-50"
              >
                <Search className="h-3.5 w-3.5" />
                Ask
              </button>
            </form>
          </div>

          {/* Zone 3: Scrollable Answer Area (flex-1, min-h-0) */}
          <div className="min-h-0 flex-1 overflow-y-auto bg-[#FFFFFF] p-5">
            {loading ? (
              <div className="flex h-full min-h-[120px] items-center justify-center gap-2 rounded-lg border border-[#D9D0BE] bg-[#FBF7EE] p-4 text-xs font-medium text-[#4B5160]">
                <Loader2 className="h-4 w-4 animate-spin text-[#C2410C]" />
                <span>Searching memory...</span>
              </div>
            ) : !response ? (
              <div className="flex h-full min-h-[120px] items-center justify-center rounded-lg border border-[#D9D0BE] bg-[#FBF7EE] p-5 text-center text-xs leading-relaxed text-[#4B5160]">
                Pick a question or type your own. The answer will appear here.
              </div>
            ) : (
              <div className="rounded-lg border border-[#D9D0BE] bg-[#FBF7EE] p-4">
                <div className="flex items-start justify-between gap-2.5">
                  <p className="text-[15px] font-semibold leading-[1.5] text-[#1F2430]">
                    {response.answer}
                  </p>
                  {confStyle && (
                    <span
                      style={{
                        backgroundColor: confStyle.bg,
                        color: confStyle.fg,
                      }}
                      className="shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold"
                    >
                      conf: {response.confidence.toFixed(2)}
                    </span>
                  )}
                </div>

                <p className="mt-2.5 text-xs leading-relaxed text-[#4B5160]">
                  {response.explanation}
                </p>

                {response.memories_used.length > 0 && (
                  <div className="mt-3.5 border-t border-[#D9D0BE] pt-3">
                    <div className="mb-1.5 text-[11px] font-medium text-[#4B5160]">
                      Sources used ({response.memories_used.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {response.memories_used.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onSelectMemory(m.id)}
                          className="rounded-md border border-[#8F8571] bg-[#FFFFFF] px-2.5 py-1 font-mono text-[11px] font-medium text-[#1F2430] transition hover:border-[#C2410C] hover:bg-[#FFF1E6] focus:outline-none focus:ring-2 focus:ring-[#C2410C] focus:ring-offset-2"
                        >
                          {m.id}: {m.subject} ({m.value})
                        </button>
                      ))}
                    </div>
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
