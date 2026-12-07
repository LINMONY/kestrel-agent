"use client";

import { useState } from "react";
import { Check, Copy, Play, Plug } from "lucide-react";

const MCP_PRESETS = [
  {
    id: "tools/list",
    label: "tools/list",
    payload: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
  },
  {
    id: "kestrel_trade_price_guard",
    label: "tools/call: trade_price_guard (JUP)",
    payload: {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "kestrel_trade_price_guard",
        arguments: { token: "JUP", tradeSizeSol: 25, maxDeviationBps: 150 },
      },
    },
  },
  {
    id: "kestrel_why_did_it_move",
    label: "tools/call: why_did_it_move (BONK)",
    payload: {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "kestrel_why_did_it_move",
        arguments: { token: "BONK" },
      },
    },
  },
  {
    id: "kestrel_scout_solana_pools",
    label: "tools/call: scout_solana_pools",
    payload: {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "kestrel_scout_solana_pools",
        arguments: { feed: "megafilter", minLiquidityUsd: 250000 },
      },
    },
  },
];

export function McpConsole() {
  const [selectedId, setSelectedId] = useState(MCP_PRESETS[0].id);
  const [requestJson, setRequestJson] = useState(
    JSON.stringify(MCP_PRESETS[0].payload, null, 2)
  );
  const [responseJson, setResponseJson] = useState<string>("");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://kestrel-agent.vercel.app";
  const mcpUrl = `${origin}/api/mcp`;
  const claudeCmd = `claude mcp add --transport http kestrel ${mcpUrl}`;

  const handleRunMcp = async () => {
    setRunning(true);
    const t0 = performance.now();
    try {
      const parsed = JSON.parse(requestJson);
      const res = await fetch("/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const text = await res.text();
      setLatencyMs(Math.round(performance.now() - t0));
      try {
        setResponseJson(JSON.stringify(JSON.parse(text), null, 2));
      } catch {
        setResponseJson(text);
      }
    } catch (err) {
      setResponseJson(
        JSON.stringify(
          { error: err instanceof Error ? err.message : "Invalid JSON-RPC request" },
          null,
          2
        )
      );
    } finally {
      setRunning(false);
    }
  };

  const handleCopyCmd = async () => {
    try {
      await navigator.clipboard.writeText(claudeCmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-5">
      <section aria-label="MCP server connection" className="console-surface p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="text-2xl inline-flex items-center gap-2.5">
              <Plug size={20} aria-hidden="true" style={{ color: "var(--color-cool)" }} />
              <span>Live Streamable HTTP MCP server</span>
            </h2>
            <p className="text-sm max-w-xl" style={{ color: "var(--color-ink-2)" }}>
              Connect Kestrel directly to Claude Code, Cursor, Codex, or any Model Context Protocol client so autonomous trading agents call CoinGecko and Solana guardrails before signing swaps.
            </p>
          </div>
          <span className="chip-instrument measured">POST /api/mcp</span>
        </div>

        <div
          className="pt-3.5 flex flex-wrap items-center justify-between gap-3"
          style={{ borderTop: "1px solid var(--color-rule)" }}
        >
          <code className="measured text-xs break-all" style={{ color: "var(--color-ink)" }}>
            {claudeCmd}
          </code>
          <button type="button" onClick={handleCopyCmd} className="btn-outline py-1.5 px-3 text-xs shrink-0">
            {copiedCmd ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
            <span>{copiedCmd ? "Copied command" : "Copy Claude MCP command"}</span>
          </button>
        </div>
      </section>

      <div className="console-grid grid-cols-1 lg:grid-cols-2">
        <section aria-label="MCP JSON-RPC request editor" className="console-cell p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base">JSON-RPC 2.0 request</h3>
            <button type="button" disabled={running} onClick={handleRunMcp} className="btn-operator py-1.5 px-3.5 text-xs">
              <Play size={13} aria-hidden="true" />
              <span>{running ? "Invoking…" : "Send to /api/mcp"}</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {MCP_PRESETS.map((preset) => {
              const active = selectedId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(preset.id);
                    setRequestJson(JSON.stringify(preset.payload, null, 2));
                  }}
                  className="px-2.5 py-1 text-xs rounded-[4px] cursor-pointer"
                  style={{
                    backgroundColor: active ? "var(--color-cool-soft)" : "var(--color-paper-3)",
                    color: active ? "var(--color-cool)" : "var(--color-muted)",
                    border: "1px solid",
                    borderColor: active ? "var(--color-cool)" : "var(--color-rule)",
                  }}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <label htmlFor="mcp-request-json" className="sr-only">
            MCP JSON-RPC payload
          </label>
          <textarea
            id="mcp-request-json"
            name="mcpPayload"
            rows={13}
            spellCheck={false}
            value={requestJson}
            onChange={(e) => setRequestJson(e.target.value)}
            className="console-input measured w-full text-xs leading-relaxed"
          />
        </section>

        <section aria-label="MCP JSON-RPC live response" className="console-cell p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base">Live server response</h3>
            <span className="measured text-xs" style={{ color: "var(--color-cool)" }}>
              {latencyMs !== null ? `${latencyMs} ms` : "Awaiting call"}
            </span>
          </div>

          <div
            className="p-3.5 h-[310px] overflow-auto"
            style={{
              backgroundColor: "var(--color-paper-3)",
              borderTop: "1px solid var(--color-rule)",
              borderBottom: "1px solid var(--color-rule)",
            }}
          >
            <pre className="measured text-xs leading-relaxed whitespace-pre-wrap break-words" style={{ color: "var(--color-ink-2)" }}>
              {responseJson ||
                '// Click "Send to /api/mcp" to invoke live CoinGecko + Solana tools over MCP JSON-RPC 2.0.'}
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
}
