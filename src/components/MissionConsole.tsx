"use client";

import { useState } from "react";
import { KeyRound, Play, SlidersHorizontal } from "lucide-react";
import type { GuardrailPolicy, LiveMover, MissionMode } from "@/lib/types";
import { formatPct } from "@/lib/format";

interface MissionConsoleProps {
  mission: string;
  onMissionChange: (v: string) => void;
  mode: MissionMode;
  onModeChange: (m: MissionMode) => void;
  policy: GuardrailPolicy;
  onPolicyChange: (next: GuardrailPolicy) => void;
  movers: LiveMover[];
  running: boolean;
  onRun: (override?: { mission?: string; token?: string; mode?: MissionMode; policy?: GuardrailPolicy }) => void;
  byokKey: string;
  onByokKeyChange: (k: string) => void;
  byokModel: string;
  onByokModelChange: (m: string) => void;
}

const PRESET_MISSIONS: Array<{
  label: string;
  mission: string;
  token: string;
  mode: MissionMode;
  tradeSizeSol: number;
}> = [
  {
    label: "Guard 25 SOL into JUP",
    mission: "Guard 25 SOL swap into JUP and verify SPL mint authority",
    token: "JUP",
    mode: "trade_guard",
    tradeSizeSol: 25,
  },
  {
    label: "Why did BONK move?",
    mission: "Why did BONK move today? Check CoinGecko insights and top traders",
    token: "BONK",
    mode: "why_moved",
    tradeSizeSol: 25,
  },
  {
    label: "Stress 250 SOL into WIF",
    mission: "Check if buying 250 SOL of WIF breaches my slippage guard",
    token: "WIF",
    mode: "trade_guard",
    tradeSizeSol: 250,
  },
  {
    label: "Audit RAY due diligence",
    mission: "Run full due diligence on RAY holders, pools, and top trader PnL",
    token: "RAY",
    mode: "due_diligence",
    tradeSizeSol: 25,
  },
  {
    label: "Check PENGU 50 SOL",
    mission: "Buy 50 SOL of PENGU — verify Jupiter quote vs CoinGecko price",
    token: "PENGU",
    mode: "trade_guard",
    tradeSizeSol: 50,
  },
];

export function MissionConsole({
  mission,
  onMissionChange,
  mode,
  onModeChange,
  policy,
  onPolicyChange,
  movers,
  running,
  onRun,
  byokKey,
  onByokKeyChange,
  byokModel,
  onByokModelChange,
}: MissionConsoleProps) {
  const [showPolicy, setShowPolicy] = useState(true);
  const [showByok, setShowByok] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onRun();
  };

  return (
    <section aria-label="Agent mission and guardrail policy" className="console-surface">
      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label
            htmlFor="kestrel-mission-input"
            className="text-sm font-medium"
            style={{ color: "var(--color-ink-2)" }}
          >
            Operator mission or Solana SPL mint address
          </label>
          <div className="flex items-center gap-1.5" role="group" aria-label="Agent analysis mode">
            {(
              [
                { id: "trade_guard", label: "Trade guard" },
                { id: "due_diligence", label: "Due diligence" },
                { id: "why_moved", label: "Why it moved" },
              ] as const
            ).map((opt) => {
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onModeChange(opt.id)}
                  className="px-2.5 py-1 text-xs font-medium rounded-[4px] cursor-pointer"
                  style={{
                    backgroundColor: active ? "var(--color-cool-soft)" : "var(--color-paper-3)",
                    color: active ? "var(--color-cool)" : "var(--color-muted)",
                    border: "1px solid",
                    borderColor: active ? "var(--color-cool)" : "var(--color-rule)",
                    transition: "background-color 150ms var(--ease-out), color 150ms var(--ease-out)",
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            id="kestrel-mission-input"
            name="mission"
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={mission}
            onChange={(e) => onMissionChange(e.target.value)}
            placeholder="Buy 25 SOL of JUP, Why did BONK move, or paste any SPL mint…"
            className="console-input flex-1 min-w-0"
          />
          <button type="submit" disabled={running} className="btn-operator shrink-0">
            <Play size={15} aria-hidden="true" />
            <span>{running ? "Running tools…" : "Run agent"}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {PRESET_MISSIONS.map((p) => (
            <button
              key={p.label}
              type="button"
              disabled={running}
              onClick={() => {
                const nextPolicy = { ...policy, tradeSizeSol: p.tradeSizeSol };
                onMissionChange(p.mission);
                onModeChange(p.mode);
                onPolicyChange(nextPolicy);
                onRun({
                  mission: p.mission,
                  token: p.token,
                  mode: p.mode,
                  policy: nextPolicy,
                });
              }}
              className="px-2.5 py-1 text-xs font-medium rounded-[4px] cursor-pointer"
              style={{
                backgroundColor: "var(--color-paper-3)",
                color: "var(--color-ink-2)",
                border: "1px solid var(--color-rule)",
                transition: "border-color 150ms var(--ease-out), color 150ms var(--ease-out)",
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        {movers.length > 0 && (
          <div
            className="flex flex-wrap items-center gap-2 pt-2"
            style={{ borderTop: "1px solid var(--color-rule)" }}
          >
            <span className="text-xs font-medium" style={{ color: "var(--color-muted)" }}>
              Live movers:
            </span>
            {movers.slice(0, 6).map((m) => (
              <button
                key={m.symbol}
                type="button"
                disabled={running}
                onClick={() => {
                  const nextMission = `Why did ${m.symbol} move ${formatPct(m.change24hPct)} today?`;
                  onMissionChange(nextMission);
                  onModeChange("why_moved");
                  onRun({ mission: nextMission, token: m.mint || m.symbol, mode: "why_moved" });
                }}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs rounded-[4px] cursor-pointer"
                style={{
                  backgroundColor: "var(--color-paper-3)",
                  border: "1px solid var(--color-rule)",
                  color: "var(--color-ink)",
                }}
              >
                <span className="font-medium">{m.symbol}</span>
                <span
                  className="measured"
                  style={{
                    color: m.change24hPct >= 0 ? "var(--color-ok)" : "var(--color-bad)",
                  }}
                >
                  {formatPct(m.change24hPct)}
                </span>
              </button>
            ))}
          </div>
        )}
      </form>

      <div
        className="px-5 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3"
        style={{
          borderTop: "1px solid var(--color-rule)",
          backgroundColor: "var(--color-paper-3)",
        }}
      >
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowPolicy((s) => !s)}
            className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer"
            style={{ color: "var(--color-accent)" }}
            aria-expanded={showPolicy}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            <span>{showPolicy ? "Hide policy guardrails" : "Configure policy guardrails"}</span>
          </button>

          <span className="measured text-xs" style={{ color: "var(--color-muted)" }}>
            Size {policy.tradeSizeSol} SOL / Max drift {policy.maxDeviationBps} bps / Min liq ${(policy.minLiquidityUsd / 1000).toFixed(0)}K
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowByok((s) => !s)}
          className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer"
          style={{ color: byokKey ? "var(--color-ok)" : "var(--color-muted)" }}
          aria-expanded={showByok}
        >
          <KeyRound size={13} aria-hidden="true" />
          <span>{byokKey ? "BYOK LLM active" : "Optional BYOK LLM"}</span>
        </button>
      </div>

      {showPolicy && (
        <div
          className="px-5 sm:px-6 py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
          style={{ borderTop: "1px solid var(--color-rule)" }}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="policy-sol-size" style={{ color: "var(--color-ink-2)" }}>
                Planned swap size
              </label>
              <span className="measured" style={{ color: "var(--color-accent)" }}>
                {policy.tradeSizeSol} SOL
              </span>
            </div>
            <input
              id="policy-sol-size"
              name="tradeSizeSol"
              type="range"
              min={1}
              max={500}
              step={1}
              value={policy.tradeSizeSol}
              onChange={(e) =>
                onPolicyChange({ ...policy, tradeSizeSol: Number(e.target.value) })
              }
              className="w-full cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="policy-max-bps" style={{ color: "var(--color-ink-2)" }}>
                Max quote drift
              </label>
              <span className="measured" style={{ color: "var(--color-accent)" }}>
                {policy.maxDeviationBps} bps
              </span>
            </div>
            <input
              id="policy-max-bps"
              name="maxDeviationBps"
              type="range"
              min={20}
              max={500}
              step={10}
              value={policy.maxDeviationBps}
              onChange={(e) =>
                onPolicyChange({ ...policy, maxDeviationBps: Number(e.target.value) })
              }
              className="w-full cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="policy-min-liq" style={{ color: "var(--color-ink-2)" }}>
                Min pool liquidity
              </label>
              <span className="measured" style={{ color: "var(--color-accent)" }}>
                ${(policy.minLiquidityUsd / 1000).toFixed(0)}K
              </span>
            </div>
            <input
              id="policy-min-liq"
              name="minLiquidityUsd"
              type="range"
              min={25000}
              max={2000000}
              step={25000}
              value={policy.minLiquidityUsd}
              onChange={(e) =>
                onPolicyChange({ ...policy, minLiquidityUsd: Number(e.target.value) })
              }
              className="w-full cursor-pointer"
            />
          </div>

          <div className="flex flex-col justify-center gap-2">
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: "var(--color-ink-2)" }}>
              <input
                type="checkbox"
                checked={policy.requireMintRevoked}
                onChange={(e) =>
                  onPolicyChange({ ...policy, requireMintRevoked: e.target.checked })
                }
                className="cursor-pointer"
              />
              <span>Require revoked mint authority</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: "var(--color-ink-2)" }}>
              <input
                type="checkbox"
                checked={policy.requireFreezeRevoked}
                onChange={(e) =>
                  onPolicyChange({ ...policy, requireFreezeRevoked: e.target.checked })
                }
                className="cursor-pointer"
              />
              <span>Require revoked freeze authority</span>
            </label>
          </div>
        </div>
      )}

      {showByok && (
        <div
          className="px-5 sm:px-6 py-4 grid grid-cols-1 sm:grid-cols-3 gap-3"
          style={{
            borderTop: "1px solid var(--color-rule)",
            backgroundColor: "var(--color-paper-3)",
          }}
        >
          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="byok-key" className="text-xs font-medium" style={{ color: "var(--color-ink-2)" }}>
              Optional OpenAI-compatible API key (memory-only, never stored)
            </label>
            <input
              id="byok-key"
              name="byokApiKey"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={byokKey}
              onChange={(e) => onByokKeyChange(e.target.value)}
              placeholder="Leave blank to use Kestrel Deterministic Grounded Engine…"
              className="console-input w-full text-sm py-2"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="byok-model" className="text-xs font-medium" style={{ color: "var(--color-ink-2)" }}>
              Model ID
            </label>
            <input
              id="byok-model"
              name="byokModel"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={byokModel}
              onChange={(e) => onByokModelChange(e.target.value)}
              placeholder="gpt-4o-mini…"
              className="console-input w-full text-sm py-2"
            />
          </div>
        </div>
      )}
    </section>
  );
}
