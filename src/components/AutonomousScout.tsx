"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Radio, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import type { GuardrailPolicy, ScoutReport } from "@/lib/types";
import { formatPct, formatUsd, formatUtcTime, shortAddress } from "@/lib/format";

interface AutonomousScoutProps {
  policy: GuardrailPolicy;
  onInspectMint: (mint: string, poolName: string) => void;
}

export function AutonomousScout({ policy, onInspectMint }: AutonomousScoutProps) {
  const [feed, setFeed] = useState<"megafilter" | "new_pools">("megafilter");
  const [report, setReport] = useState<ScoutReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [watchdogArmed, setWatchdogArmed] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [runLog, setRunLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const runScan = useCallback(
    async (targetFeed: "megafilter" | "new_pools") => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          feed: targetFeed,
          minLiq: String(policy.minLiquidityUsd),
          requireMint: String(policy.requireMintRevoked),
          requireFreeze: String(policy.requireFreezeRevoked),
          blockSpoof: String(policy.blockSpoofTickers),
        });
        const res = await fetch(`/api/scout?${params.toString()}`, { cache: "no-store" });
        const json = (await res.json()) as ScoutReport & { error?: string };
        if (!res.ok || json.error) {
          throw new Error(json.error || `HTTP ${res.status}`);
        }
        setReport(json);
        setRunLog((prev) => [
          `${formatUtcTime(json.scannedAt)} | ${targetFeed} | ${json.allowedCount} ALLOW / ${json.blockedCount} BLOCK | slot ${json.solanaSlot ?? "n/a"} | sha256:${json.digest}`,
          ...prev.slice(0, 7),
        ]);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Scout scan failed");
      } finally {
        setLoading(false);
      }
    },
    [
      policy.blockSpoofTickers,
      policy.minLiquidityUsd,
      policy.requireFreezeRevoked,
      policy.requireMintRevoked,
    ]
  );

  useEffect(() => {
    void runScan(feed);
  }, [feed, runScan]);

  useEffect(() => {
    if (!watchdogArmed) return;
    const timer = setInterval(() => {
      void runScan(feed);
    }, 60_000);
    return () => clearInterval(timer);
  }, [watchdogArmed, feed, runScan]);

  const handleCopyBrief = async () => {
    if (!report) return;
    const lines = [
      `Kestrel Autonomous Solana Scout (${report.feed}) — ${formatUtcTime(report.scannedAt)}`,
      `Solana slot ${report.solanaSlot ?? "n/a"} | ${report.allowedCount} passed / ${report.blockedCount} blocked`,
      "",
      ...report.items.map(
        (item) =>
          `[${item.verdict}] ${item.poolName} (${item.dex}) | Liq ${formatUsd(item.reserveUsd, true)} | Vol24h ${formatUsd(item.volume24hUsd, true)}${item.reasons.length ? ` | Blocked: ${item.reasons.join("; ")}` : ""}`
      ),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(lines);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-5">
      <section aria-label="Autonomous pool scout controls" className="console-surface p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="text-2xl">Autonomous Solana pool scout</h2>
            <p className="text-sm max-w-xl" style={{ color: "var(--color-ink-2)" }}>
              Screens live CoinGecko Solana megafilter and new pool launches against your liquidity, Unicode homoglyph spoof, and batched Solana Mainnet RPC mint authority rules.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setWatchdogArmed((w) => !w)}
              className="btn-outline"
              style={{
                borderColor: watchdogArmed ? "var(--color-ok)" : "var(--color-rule-2)",
                color: watchdogArmed ? "var(--color-ok)" : "var(--color-ink)",
              }}
            >
              <Radio size={14} aria-hidden="true" />
              <span>{watchdogArmed ? "Watchdog active (60s)" : "Arm 60s watchdog"}</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => void runScan(feed)}
              className="btn-operator"
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>{loading ? "Scanning…" : "Scan live pools"}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2" style={{ borderTop: "1px solid var(--color-rule)" }}>
          <div className="flex items-center gap-2">
            {(
              [
                { id: "megafilter", label: "CoinGecko Megafilter (24h volume)" },
                { id: "new_pools", label: "Solana New Pools (live launches)" },
              ] as const
            ).map((tab) => {
              const active = feed === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFeed(tab.id)}
                  className="px-3 py-1.5 text-xs font-medium rounded-[4px] cursor-pointer"
                  style={{
                    backgroundColor: active ? "var(--color-cool-soft)" : "var(--color-paper-3)",
                    color: active ? "var(--color-cool)" : "var(--color-muted)",
                    border: "1px solid",
                    borderColor: active ? "var(--color-cool)" : "var(--color-rule)",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {report && (
            <div className="flex items-center gap-3">
              <span className="measured text-xs" style={{ color: "var(--color-ok)" }}>
                {report.allowedCount} allow
              </span>
              <span className="measured text-xs" style={{ color: "var(--color-bad)" }}>
                {report.blockedCount} block
              </span>
              <button type="button" onClick={handleCopyBrief} className="btn-outline py-1 px-2.5 text-xs">
                {copiedWebhook ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                <span>{copiedWebhook ? "Copied brief" : "Copy Telegram / Discord brief"}</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="console-surface p-4 text-sm"
          style={{ backgroundColor: "var(--color-bad-soft)", color: "var(--color-bad)" }}
        >
          {error}
        </div>
      )}

      {report && (
        <section aria-label="Screened Solana pools" className="console-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr
                  style={{
                    borderBottom: "1px solid var(--color-rule)",
                    backgroundColor: "var(--color-paper-3)",
                    color: "var(--color-muted)",
                  }}
                >
                  <th className="py-2.5 px-4 font-medium text-xs">Pool & mint</th>
                  <th className="py-2.5 px-4 font-medium text-xs text-right">Liquidity</th>
                  <th className="py-2.5 px-4 font-medium text-xs text-right">24h volume</th>
                  <th className="py-2.5 px-4 font-medium text-xs">RPC authorities</th>
                  <th className="py-2.5 px-4 font-medium text-xs">Agent verdict</th>
                  <th className="py-2.5 px-4 font-medium text-xs text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {report.items.map((item) => {
                  const isBlock = item.verdict === "BLOCK";
                  return (
                    <tr
                      key={item.poolAddress}
                      style={{
                        borderBottom: "1px solid var(--color-rule)",
                        backgroundColor: isBlock ? "var(--color-bad-soft)" : "transparent",
                      }}
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-sm" style={{ color: "var(--color-ink)" }}>
                          {item.poolName}
                        </div>
                        <div
                          className="measured text-xs"
                          style={{ color: isBlock ? "var(--color-ink-2)" : "var(--color-muted)" }}
                        >
                          {item.dex} / {shortAddress(item.baseMint, 5, 4)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right measured text-xs whitespace-nowrap">
                        {formatUsd(item.reserveUsd, true)}
                      </td>
                      <td className="py-3 px-4 text-right measured text-xs whitespace-nowrap">
                        <div>{formatUsd(item.volume24hUsd, true)}</div>
                        <div
                          style={{
                            color: item.change24hPct >= 0 ? "var(--color-ok)" : "var(--color-bad)",
                          }}
                        >
                          {formatPct(item.change24hPct)}
                        </div>
                      </td>
                      <td className="py-3 px-4 measured text-xs whitespace-nowrap">
                        <span
                          style={{
                            color:
                              item.mintAuthorityRevoked === true
                                ? "var(--color-ok)"
                                : item.mintAuthorityRevoked === false
                                  ? "var(--color-bad)"
                                  : "var(--color-muted)",
                          }}
                        >
                          Mint:{item.mintAuthorityRevoked === true ? "revoked" : item.mintAuthorityRevoked === false ? "ACTIVE" : "n/a"}
                        </span>
                        <span className="ml-2" style={{ color: "var(--color-muted)" }}>
                          Freeze:{item.freezeAuthorityRevoked === true ? "revoked" : item.freezeAuthorityRevoked === false ? "ACTIVE" : "n/a"}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className={isBlock ? "chip-bad" : "chip-ok"}>
                          {isBlock ? (
                            <ShieldAlert size={12} aria-hidden="true" />
                          ) : (
                            <ShieldCheck size={12} aria-hidden="true" />
                          )}
                          <span>{item.verdict}</span>
                        </span>
                        {item.reasons.length > 0 && (
                          <div className="text-xs mt-1 max-w-xs" style={{ color: "var(--color-ink-2)" }}>
                            {item.reasons.join("; ")}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onInspectMint(item.baseMint, item.poolName)}
                          className="btn-outline py-1 px-2.5 text-xs"
                        >
                          Deep audit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {runLog.length > 0 && (
        <section aria-label="Watchdog execution log" className="console-surface">
          <div className="px-4 py-3" style={{ borderBottom: "1px solid var(--color-rule)" }}>
            <h3 className="text-sm font-medium">Autonomous scan audit log</h3>
          </div>
          <div className="p-3.5 space-y-1" style={{ backgroundColor: "var(--color-paper-3)" }}>
            {runLog.map((line, i) => (
              <div key={i} className="measured text-xs" style={{ color: "var(--color-cool)" }}>
                {line}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
