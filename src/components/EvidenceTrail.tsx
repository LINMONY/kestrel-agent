"use client";

import { ChevronDown, ChevronRight, Terminal } from "lucide-react";
import type { ToolTraceStep } from "@/lib/types";

interface EvidenceTrailProps {
  trace: ToolTraceStep[];
  activeTraceId: string | null;
  onSelectTrace: (id: string) => void;
}

export function EvidenceTrail({
  trace,
  activeTraceId,
  onSelectTrace,
}: EvidenceTrailProps) {
  const totalLatency = trace.reduce((sum, step) => sum + step.latencyMs, 0);

  return (
    <aside aria-label="Tool call audit trail" className="console-surface">
      <div
        className="px-4 py-3.5 flex items-center justify-between gap-2"
        style={{
          borderBottom: "1px solid var(--color-rule)",
          backgroundColor: "var(--color-paper-3)",
        }}
      >
        <div className="inline-flex items-center gap-2">
          <Terminal size={15} aria-hidden="true" style={{ color: "var(--color-cool)" }} />
          <h3 className="text-sm font-medium">Instrument audit trail</h3>
        </div>
        <span className="measured text-xs" style={{ color: "var(--color-cool)" }}>
          {trace.length} tools / {totalLatency} ms
        </span>
      </div>

      <ol className="relative p-4 space-y-3">
        {trace.map((step) => {
          const isOpen = activeTraceId === step.id;
          const statusColor =
            step.status === "ok"
              ? "var(--color-ok)"
              : step.status === "degraded"
                ? "var(--color-accent)"
                : "var(--color-bad)";

          return (
            <li
              key={step.id}
              className="pl-3.5 relative"
              style={{
                borderLeft: `1px solid ${isOpen ? "var(--color-cool)" : "var(--color-rule-2)"}`,
              }}
            >
              <button
                type="button"
                onClick={() => onSelectTrace(isOpen ? "" : step.id)}
                aria-expanded={isOpen}
                className="w-full text-left space-y-1.5 cursor-pointer rounded-[6px] p-2 -m-2"
                style={{
                  backgroundColor: isOpen ? "var(--color-paper-3)" : "transparent",
                  transition: "background-color 150ms var(--ease-out)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {isOpen ? (
                      <ChevronDown size={14} aria-hidden="true" style={{ color: "var(--color-cool)" }} />
                    ) : (
                      <ChevronRight size={14} aria-hidden="true" style={{ color: "var(--color-muted)" }} />
                    )}
                    <span
                      className="measured text-xs px-1.5 py-0.5 rounded-[4px]"
                      style={{
                        backgroundColor: "var(--color-cool-soft)",
                        color: "var(--color-cool)",
                      }}
                    >
                      {step.id}
                    </span>
                    <span className="text-xs font-medium truncate" style={{ color: "var(--color-ink)" }}>
                      {step.source}
                    </span>
                  </div>
                  <span className="measured text-xs shrink-0" style={{ color: statusColor }}>
                    {step.latencyMs} ms
                  </span>
                </div>

                <div className="measured text-xs truncate pl-5" style={{ color: "var(--color-cool)" }}>
                  {step.toolName}
                </div>

                <p className="text-xs pl-5 leading-relaxed" style={{ color: "var(--color-ink-2)" }}>
                  {step.summary}
                </p>

                <div className="pl-5 flex items-center justify-between gap-2 measured text-[11px]" style={{ color: "var(--color-muted)" }}>
                  <span className="truncate">{step.endpoint}</span>
                  <span className="shrink-0">sha256:{step.digest}</span>
                </div>
              </button>

              {isOpen && (
                <div
                  className="mt-2.5 ml-3 py-2.5 px-3 overflow-x-auto"
                  style={{
                    backgroundColor: "var(--color-paper-3)",
                    borderTop: "1px solid var(--color-rule)",
                    borderBottom: "1px solid var(--color-rule)",
                  }}
                >
                  <pre className="measured text-[11px] leading-relaxed whitespace-pre-wrap break-words" style={{ color: "var(--color-ink-2)" }}>
                    {JSON.stringify(step.evidence, null, 2)}
                  </pre>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
