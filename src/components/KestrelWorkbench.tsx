"use client";

import { useState } from "react";
import { ExternalLink, Plug, Radar, ShieldCheck } from "lucide-react";
import type {
  AgentRunResult,
  GuardrailPolicy,
  LiveMover,
  MissionMode,
} from "@/lib/types";
import { DEFAULT_POLICY } from "@/lib/types";
import { MissionConsole } from "./MissionConsole";
import { VerdictReport } from "./VerdictReport";
import { EvidenceTrail } from "./EvidenceTrail";
import { AutonomousScout } from "./AutonomousScout";
import { McpConsole } from "./McpConsole";

type ActiveTab = "guard" | "scout" | "mcp";

interface KestrelWorkbenchProps {
  initialResult: AgentRunResult;
  initialMovers: LiveMover[];
}

export function KestrelWorkbench({
  initialResult,
  initialMovers,
}: KestrelWorkbenchProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("guard");
  const [mission, setMission] = useState(
    `Guard ${initialResult.policy.tradeSizeSol} SOL swap into ${initialResult.token.symbol} and verify SPL mint authority`
  );
  const [mode, setMode] = useState<MissionMode>(initialResult.mode);
  const [policy, setPolicy] = useState<GuardrailPolicy>(
    initialResult.policy || DEFAULT_POLICY
  );
  const [result, setResult] = useState<AgentRunResult>(initialResult);
  const [activeTraceId, setActiveTraceId] = useState<string | null>("T5");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [byokKey, setByokKey] = useState("");
  const [byokModel, setByokModel] = useState("gpt-4o-mini");

  const runAgent = async (override?: {
    mission?: string;
    token?: string;
    mode?: MissionMode;
    policy?: GuardrailPolicy;
  }) => {
    setRunning(true);
    setError(null);
    try {
      const payload = {
        mission: override?.mission ?? mission,
        token: override?.token,
        mode: override?.mode ?? mode,
        policy: override?.policy ?? policy,
        byok: byokKey.trim()
          ? { apiKey: byokKey.trim(), model: byokModel.trim() || "gpt-4o-mini" }
          : undefined,
      };
      const res = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as AgentRunResult & { error?: string };
      if (!res.ok || json.error) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setResult(json);
      setPolicy(json.policy);
      setMode(json.mode);
      setActiveTraceId("T5");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Agent run failed");
    } finally {
      setRunning(false);
    }
  };

  const handleInspectFromScout = (mint: string, poolName: string) => {
    const nextMission = `Audit ${poolName} (${mint}) and check Jupiter quote drift`;
    setMission(nextMission);
    setMode("trade_guard");
    setActiveTab("guard");
    void runAgent({ mission: nextMission, token: mint, mode: "trade_guard" });
  };

  return (
    <div className="min-h-screen flex flex-col">
      <a
        href="#kestrel-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 btn-operator"
      >
        Skip to workbench
      </a>

      {/* Header */}
      <header
        className="sticky top-0 z-30"
        style={{
          backgroundColor: "var(--color-paper)",
          borderBottom: "1px solid var(--color-rule)",
        }}
      >
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 sm:gap-6 min-w-0">
            <div className="flex items-center gap-2.5 shrink-0">
              <svg
                width="22"
                height="22"
                viewBox="0 0 32 32"
                fill="none"
                aria-hidden="true"
              >
                <rect
                  width="32"
                  height="32"
                  rx="6"
                  fill="var(--color-paper-3)"
                  stroke="var(--color-rule-2)"
                  strokeWidth="1.5"
                />
                <path
                  d="M7 22L16 8L25 22H20.5L16 14.8L11.5 22H7Z"
                  fill="var(--color-accent)"
                />
                <rect
                  x="13"
                  y="21"
                  width="6"
                  height="3"
                  rx="1"
                  fill="var(--color-cool)"
                />
              </svg>
              <span className="font-medium text-[15px] tracking-tight" style={{ color: "var(--color-ink)" }}>
                Kestrel
              </span>
            </div>

            <nav aria-label="Workbench modes" className="flex items-center gap-1">
              {(
                [
                  { id: "guard", label: "Trade guard", icon: ShieldCheck },
                  { id: "scout", label: "Pool scout", icon: Radar },
                  { id: "mcp", label: "MCP server", icon: Plug },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    aria-current={active ? "page" : undefined}
                    className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-[6px] text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer"
                    style={{
                      backgroundColor: active ? "var(--color-cool-soft)" : "transparent",
                      color: active ? "var(--color-cool)" : "var(--color-muted)",
                      border: "1px solid",
                      borderColor: active ? "var(--color-rule-2)" : "transparent",
                      transition: "background-color 150ms var(--ease-out), color 150ms var(--ease-out)",
                    }}
                  >
                    <Icon size={14} aria-hidden="true" className="hidden sm:inline shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="hidden md:flex items-center gap-4 shrink-0">
            <span className="measured text-xs" style={{ color: "var(--color-cool)" }}>
              Slot {result.solanaRpc.slot?.toLocaleString("en-US") ?? "syncing"}
            </span>
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="console-link text-xs inline-flex items-center gap-1"
            >
              <span>Powered by CoinGecko API</span>
              <ExternalLink size={11} aria-hidden="true" />
            </a>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main
        id="kestrel-main"
        className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6"
      >
        {/* Compact Hero Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2 max-w-xl">
            <h1 className="text-[30px] sm:text-[38px]">
              Verify every Solana trade before the agent signs.
            </h1>
            <p className="text-base" style={{ color: "var(--color-ink-2)" }}>
              Grounded research and execution guardrails backed by CoinGecko Analyst data, Jupiter live quotes, and Solana Mainnet RPC.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="chip-operator">Operator policy enforced</span>
            <span className="chip-instrument measured">6 live tools / JSON-RPC MCP</span>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="console-surface p-4 text-sm"
            style={{ backgroundColor: "var(--color-bad-soft)", color: "var(--color-bad)" }}
          >
            {error}
          </div>
        )}

        {activeTab === "guard" && (
          <div className="space-y-6">
            <MissionConsole
              mission={mission}
              onMissionChange={setMission}
              mode={mode}
              onModeChange={setMode}
              policy={policy}
              onPolicyChange={setPolicy}
              movers={initialMovers}
              running={running}
              onRun={(override) => void runAgent(override)}
              byokKey={byokKey}
              onByokKeyChange={setByokKey}
              byokModel={byokModel}
              onByokModelChange={setByokModel}
            />

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <div className="xl:col-span-8 min-w-0">
                <VerdictReport
                  result={result}
                  activeTraceId={activeTraceId}
                  onSelectTrace={(id) => setActiveTraceId(id)}
                />
              </div>

              <div className="xl:col-span-4 xl:sticky xl:top-[72px] min-w-0">
                <EvidenceTrail
                  trace={result.trace}
                  activeTraceId={activeTraceId}
                  onSelectTrace={(id) => setActiveTraceId(id || null)}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "scout" && (
          <AutonomousScout policy={policy} onInspectMint={handleInspectFromScout} />
        )}

        {activeTab === "mcp" && <McpConsole />}
      </main>

      {/* Footer */}
      <footer
        className="mt-10"
        style={{
          borderTop: "1px solid var(--color-rule)",
          backgroundColor: "var(--color-paper-3)",
        }}
      >
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div style={{ color: "var(--color-muted)" }}>
            Kestrel — Grounded Solana AI Agent &amp; Trade-Guard MCP Server
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="console-link"
            >
              Market &amp; onchain data powered by CoinGecko API
            </a>
            <a href="/api/mcp" target="_blank" rel="noreferrer" className="console-link measured">
              /api/mcp
            </a>
            <a href="/actions.json" target="_blank" rel="noreferrer" className="console-link measured">
              /actions.json
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
