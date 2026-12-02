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
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5 shadow-lg">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
          <MessageSquareCode className="h-3.5 w-3.5 text-sky-400" />
          Ask Memory
        </h2>
        <span className="text-[10px] text-slate-500">Context & Time-aware</span>
      </div>

      {/* Quick Demo Prompts */}
      <div className="mb-2 flex flex-wrap gap-1">
        {SAMPLE_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => {
              setQuestion(q);
              void runQuestion(q);
            }}
            className="rounded border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] text-slate-300 transition hover:border-sky-500/50 hover:text-sky-300"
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
          className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"
        >
          <Search className="h-3.5 w-3.5" />
          Ask
        </button>
      </form>

      {response && (
        <div className="mt-2.5 rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-emerald-300">
              {response.answer}
            </span>
            <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
              conf: {response.confidence.toFixed(2)}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            {response.explanation}
          </p>
          {response.memories_used.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {response.memories_used.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMemory(m.id)}
                  className="rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] text-sky-300 hover:bg-sky-500/20"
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
