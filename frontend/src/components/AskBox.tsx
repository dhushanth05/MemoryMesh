import React, { useState } from "react";
import { MessageSquareCode, Search } from "lucide-react";
import type { AskResponse } from "../types/memory";

interface AskBoxProps {
  onAsk: (question: string) => Promise<AskResponse>;
  onSelectMemory: (id: string) => void;
}

const SAMPLE_QUESTIONS = [
  "What does Server A use now?",
  "What did Server A use in February?",
  "What does Server A staging use?",
  "Which memories need re-validation?",
];

export const AskBox: React.FC<AskBoxProps> = ({ onAsk, onSelectMemory }) => {
  const [question, setQuestion] = useState("What does Server A use now?");
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<AskResponse | null>(null);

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
    <div className="paper-card p-5">
      <div className="mb-4 flex items-baseline justify-between border-b border-rule pb-2.5">
        <h2 className="flex items-center gap-2 font-serif text-base font-semibold text-ink">
          <MessageSquareCode className="h-4 w-4 text-accent" />
          Ask memory
        </h2>
        <span className="text-xs text-ink-muted">Context &amp; Time-aware</span>
      </div>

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
            <span className="font-semibold text-ink">{response.answer}</span>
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
  );
};
