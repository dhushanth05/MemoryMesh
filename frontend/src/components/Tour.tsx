import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

interface TourStep {
  id: string;
  selector?: string;
  title: string;
  body: string;
  mode: "modal" | "spotlight";
}

const TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "Welcome to MemoryMesh",
    body: "AI agents store facts, but facts go out of date and sources disagree. A normal memory just keeps everything, so the agent can answer with an old or wrong fact. MemoryMesh is a memory that thinks: every time a new fact arrives, it decides whether to REPLACE, MODIFY, COEXIST with, or REJECT what it already knows, and it keeps a history, the source and the confidence of every fact. This quick tour takes about a minute.",
    mode: "modal",
  },
  {
    id: "demo",
    selector: '[data-tour="demo-controls"]',
    title: "Run the demo",
    body: "Step Through Demo plays 11 real-world events one at a time, such as a server migration, a low-trust rumor and two sources disagreeing. Click it after this tour and watch the panels update.",
    mode: "spotlight",
  },
  {
    id: "ingest",
    selector: '[data-tour="add-fact-btn"]',
    title: "Add a fact",
    body: "The ingest form opens here: type any fact, pick who said it and when, and add context like env=prod. The engine decides what to do with it.",
    mode: "spotlight",
  },
  {
    id: "sources",
    selector: '[data-tour="sources-btn"]',
    title: "Not all sources are equal",
    body: "Each source has a trust score that fades over time. A system log outweighs a Slack rumor. Open Sources, move a slider and later decisions change.",
    mode: "spotlight",
  },
  {
    id: "graph",
    selector: '[data-tour="memory-graph"]',
    title: "The memory graph",
    body: "Every fact is a node. Green = current, grey = historical, red = rejected, orange = disputed, yellow = needs re-validation. Arrows show what replaced what and what depends on what.",
    mode: "spotlight",
  },
  {
    id: "timeline",
    selector: '[data-tour="timeline-panel"]',
    title: "Memory with a timeline",
    body: "Old facts are never deleted, they are closed with an end date. Drag the As-of slider to see what the system believed on any date, or expand the strip for full validity bars.",
    mode: "spotlight",
  },
  {
    id: "feed",
    selector: '[data-tour="decision-feed"]',
    title: "Every decision explained",
    body: "Each new fact gets a decision (REPLACE, MODIFY, COEXIST, REJECT, DISPUTED, REINFORCE) with the reason and the confidence scores behind it.",
    mode: "spotlight",
  },
  {
    id: "conflicts",
    selector: '[data-tour="conflicts-panel"]',
    title: "Conflicts and knock-on effects",
    body: "When two equally trusted sources disagree, the system does not guess, it asks a human. When a fact changes, anything that depends on it is flagged for re-validation.",
    mode: "spotlight",
  },
  {
    id: "ask",
    selector: '[data-tour="ask-launcher"]',
    title: "Ask the memory",
    body: "Ask in plain English: 'What does Server A use now?' or 'What did it use in February?'. Answers come only from stored, conflict-resolved memory, with confidence and sources. It is a trusted lookup, not a free chatbot.",
    mode: "spotlight",
  },
  {
    id: "ready",
    title: "You're ready",
    body: "Click Step Through Demo to see the engine in action, or type your own fact.",
    mode: "modal",
  },
];

interface TourProps {
  open: boolean;
  onStepChange?: (stepId: string) => void;
  onClose: () => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

type Placement = "right" | "left" | "bottom" | "top";

interface CardPosition {
  top: number;
  left: number;
  placement: Placement;
  arrowOffset: number;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export const Tour: React.FC<TourProps> = ({ open, onStepChange, onClose }) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [spotlight, setSpotlight] = useState<SpotlightRect | null>(null);
  const [cardPos, setCardPos] = useState<CardPosition | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const primaryBtnRef = useRef<HTMLButtonElement | null>(null);
  const reducedMotion = prefersReducedMotion();

  const currentStep = TOUR_STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  useEffect(() => {
    if (open && currentStep && onStepChange) {
      onStepChange(currentStep.id);
    }
  }, [open, currentStep, onStepChange]);

  const goNext = useCallback(() => {
    if (stepIndex >= TOUR_STEPS.length - 1) {
      onClose();
      return;
    }
    let next = stepIndex + 1;
    while (next < TOUR_STEPS.length - 1) {
      const candidate = TOUR_STEPS[next];
      if (
        candidate.mode === "modal" ||
        !candidate.selector ||
        document.querySelector(candidate.selector)
      ) {
        break;
      }
      next += 1;
    }
    setStepIndex(next);
  }, [stepIndex, onClose]);

  const goBack = useCallback(() => {
    if (stepIndex <= 0) return;
    let prev = stepIndex - 1;
    while (prev > 0) {
      const candidate = TOUR_STEPS[prev];
      if (
        candidate.mode === "modal" ||
        !candidate.selector ||
        document.querySelector(candidate.selector)
      ) {
        break;
      }
      prev -= 1;
    }
    setStepIndex(prev);
  }, [stepIndex]);

  const updatePosition = useCallback(() => {
    if (!open || !currentStep) return;
    if (currentStep.mode === "modal" || !currentStep.selector) {
      setSpotlight(null);
      setCardPos(null);
      return;
    }
    const target = document.querySelector(currentStep.selector) as HTMLElement | null;
    if (!target) {
      goNext();
      return;
    }

    const r = target.getBoundingClientRect();
    const pad = 8;
    const rect: SpotlightRect = {
      top: Math.max(4, r.top - pad),
      left: Math.max(4, r.left - pad),
      width: r.width + pad * 2,
      height: r.height + pad * 2,
    };
    setSpotlight(rect);

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = Math.min(360, vw - 32);
    const cardH = cardRef.current?.offsetHeight || 235;
    const gap = 16;

    const spaceRight = vw - (rect.left + rect.width) - gap;
    const spaceLeft = rect.left - gap;
    const spaceBottom = vh - (rect.top + rect.height) - gap;
    const spaceTop = rect.top - gap;

    let placement: Placement = "bottom";
    if (spaceRight >= cardW) {
      placement = "right";
    } else if (spaceLeft >= cardW) {
      placement = "left";
    } else if (spaceBottom >= cardH) {
      placement = "bottom";
    } else if (spaceTop >= cardH) {
      placement = "top";
    } else {
      placement = spaceBottom >= spaceTop ? "bottom" : "top";
    }

    let top = 16;
    let left = 16;
    let arrowOffset = 24;

    if (placement === "right") {
      left = rect.left + rect.width + gap;
      top = Math.max(
        16,
        Math.min(vh - cardH - 16, rect.top + rect.height / 2 - cardH / 2)
      );
      arrowOffset = Math.max(
        18,
        Math.min(cardH - 22, rect.top + rect.height / 2 - top)
      );
    } else if (placement === "left") {
      left = rect.left - gap - cardW;
      top = Math.max(
        16,
        Math.min(vh - cardH - 16, rect.top + rect.height / 2 - cardH / 2)
      );
      arrowOffset = Math.max(
        18,
        Math.min(cardH - 22, rect.top + rect.height / 2 - top)
      );
    } else if (placement === "bottom") {
      top = Math.min(vh - cardH - 16, rect.top + rect.height + gap);
      left = Math.max(
        16,
        Math.min(vw - cardW - 16, rect.left + rect.width / 2 - cardW / 2)
      );
      arrowOffset = Math.max(
        20,
        Math.min(cardW - 24, rect.left + rect.width / 2 - left)
      );
    } else {
      top = Math.max(16, rect.top - gap - cardH);
      left = Math.max(
        16,
        Math.min(vw - cardW - 16, rect.left + rect.width / 2 - cardW / 2)
      );
      arrowOffset = Math.max(
        20,
        Math.min(cardW - 24, rect.left + rect.width / 2 - left)
      );
    }

    setCardPos({ top, left, placement, arrowOffset });
  }, [open, currentStep, goNext]);

  // Smooth scroll & recalculate after expand/collapse transitions settle
  useEffect(() => {
    if (!open || !currentStep) return;
    if (currentStep.mode === "spotlight" && currentStep.selector) {
      const target = document.querySelector(currentStep.selector) as HTMLElement | null;
      if (target) {
        target.scrollIntoView({
          behavior: reducedMotion ? "auto" : "smooth",
          block: "center",
          inline: "nearest",
        });
      }
    }
    const t1 = window.setTimeout(updatePosition, reducedMotion ? 10 : 120);
    const t2 = window.setTimeout(updatePosition, reducedMotion ? 20 : 340);
    const t3 = window.setTimeout(updatePosition, reducedMotion ? 30 : 620);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [open, stepIndex, currentStep, reducedMotion, updatePosition]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, stepIndex, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => updatePosition();
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    window.setTimeout(() => primaryBtnRef.current?.focus(), 30);
  }, [open, stepIndex]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        goBack();
        return;
      }
      if (e.key === "Tab" && cardRef.current) {
        const focusables = Array.from(
          cardRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, goNext, goBack, onClose]);

  if (!open || !currentStep) return null;

  const isModal = currentStep.mode === "modal" || !spotlight || !cardPos;

  return (
    <div className="fixed inset-0 z-50" aria-hidden={false}>
      {isModal ? (
        <div className="fixed inset-0 bg-[#1F2430]/55" onClick={onClose} />
      ) : (
        <>
          <div className="fixed inset-0 bg-transparent" />
          <div
            style={{
              top: spotlight.top,
              left: spotlight.left,
              width: spotlight.width,
              height: spotlight.height,
              boxShadow: "0 0 0 9999px rgba(31, 36, 48, 0.55)",
              transition: reducedMotion ? "none" : "all 220ms ease",
            }}
            className="pointer-events-none fixed rounded-[12px] border-2 border-accent"
          />
        </>
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-step-title"
        aria-describedby="tour-step-body"
        style={
          isModal
            ? undefined
            : {
                top: cardPos.top,
                left: cardPos.left,
                width: "min(360px, calc(100vw - 32px))",
                transition: reducedMotion
                  ? "none"
                  : "top 220ms ease, left 220ms ease",
              }
        }
        className={
          isModal
            ? "fixed left-1/2 top-1/2 w-[min(460px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-[10px] border border-rule bg-surface p-6 text-ink shadow-2xl"
            : "fixed rounded-[10px] border border-rule bg-surface p-5 text-ink shadow-2xl"
        }
      >
        {!isModal && cardPos && (
          <span
            aria-hidden="true"
            style={
              cardPos.placement === "right"
                ? { top: cardPos.arrowOffset - 6, left: -7 }
                : cardPos.placement === "left"
                ? { top: cardPos.arrowOffset - 6, right: -7 }
                : cardPos.placement === "bottom"
                ? { left: cardPos.arrowOffset - 6, top: -7 }
                : { left: cardPos.arrowOffset - 6, bottom: -7 }
            }
            className={`absolute h-3 w-3 rotate-45 bg-surface ${
              cardPos.placement === "right"
                ? "border-b border-l border-rule"
                : cardPos.placement === "left"
                ? "border-r border-t border-rule"
                : cardPos.placement === "bottom"
                ? "border-l border-t border-rule"
                : "border-b border-r border-rule"
            }`}
          />
        )}

        <div className="mb-3 flex items-center justify-between gap-2 border-b border-rule pb-2">
          <span className="font-mono text-[11px] font-medium text-ink-muted">
            Step {stepIndex + 1} of {TOUR_STEPS.length}
          </span>
          <div className="flex items-center gap-1" aria-hidden="true">
            {TOUR_STEPS.map((s, idx) => (
              <span
                key={s.id}
                className={`h-1.5 rounded-full ${
                  idx === stepIndex
                    ? "w-4 bg-accent"
                    : idx < stepIndex
                    ? "w-1.5 bg-accent/45"
                    : "w-1.5 bg-rule"
                }`}
              />
            ))}
          </div>
        </div>

        <div aria-live="polite">
          <h3
            id="tour-step-title"
            className="font-serif text-lg font-semibold text-ink"
          >
            {currentStep.title}
          </h3>
          <p
            id="tour-step-body"
            className="mt-2 text-xs leading-relaxed text-ink-muted"
          >
            {currentStep.body}
          </p>
        </div>

        <div className="mt-5 flex items-center justify-between gap-2 border-t border-rule pt-3">
          {isFirst ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="rounded-md px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-surface-2 hover:text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
              >
                Skip
              </button>
              <button
                ref={primaryBtnRef}
                type="button"
                onClick={goNext}
                className="rounded-md bg-accent px-4 py-1.5 text-xs font-semibold text-accent-ink transition hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-accent/50"
              >
                Start tour
              </button>
            </>
          ) : isLast ? (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goBack}
                  className="rounded-md border border-ink/30 bg-surface px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-accent/40"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md px-2 py-1.5 text-xs font-medium text-ink-muted transition hover:text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                >
                  Skip tour
                </button>
              </div>
              <button
                ref={primaryBtnRef}
                type="button"
                onClick={onClose}
                className="rounded-md bg-accent px-4 py-1.5 text-xs font-semibold text-accent-ink transition hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-accent/50"
              >
                Finish
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="rounded-md px-2 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-surface-2 hover:text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
              >
                Skip tour
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goBack}
                  className="rounded-md border border-ink/30 bg-surface px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-accent/40"
                >
                  Back
                </button>
                <button
                  ref={primaryBtnRef}
                  type="button"
                  onClick={goNext}
                  className="rounded-md bg-accent px-4 py-1.5 text-xs font-semibold text-accent-ink transition hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-accent/50"
                >
                  Next
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
