"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { AgentRunResult } from "@/lib/types";
import {
  formatBps,
  formatCompactNumber,
  formatPct,
  formatUsd,
  formatUtcTime,
  shortAddress,
} from "@/lib/format";

interface VerdictReportProps {
  result: AgentRunResult;
  activeTraceId: string | null;
  onSelectTrace: (traceId: string) => void;
}

export function VerdictReport({
  result,
  activeTraceId,
  onSelectTrace,
}: VerdictReportProps) {
  const [copiedMemo, setCopiedMemo] = useState(false);
  const [blinkStatus, setBlinkStatus] = useState<string | null>(null);
  const [blinkLoading, setBlinkLoading] = useState(false);

  const verdictColor =
    result.verdict === "ALLOW"
      ? "var(--color-ok)"
      : result.verdict === "CAUTION"
        ? "var(--color-accent)"
        : "var(--color-bad)";

  const verdictBg =
    result.verdict === "ALLOW"
      ? "var(--color-ok-soft)"
      : result.verdict === "CAUTION"
        ? "var(--color-accent-soft)"
        : "var(--color-bad-soft)";

  const handleCopyMemo = async () => {
    const lines = [
      `# Kestrel Audit — ${result.token.name} (${result.token.symbol})`,
      `Verdict: ${result.verdict} (${result.verdictScore}/100) | Run ${result.runId} | ${formatUtcTime(result.generatedAt)}`,
      `Mint: ${result.token.mint} | Solana Slot: ${result.solanaRpc.slot ?? "latest"}`,
      "",
      ...result.memo.map(
        (m) => `- **${m.section}**: ${m.text} [${m.citations.join(", ")}]`
      ),
      "",
      "Data powered by CoinGecko API, Solana Mainnet RPC, and Jupiter Quote API.",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(lines);
      setCopiedMemo(true);
      setTimeout(() => setCopiedMemo(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleTestSolanaAction = async () => {
    setBlinkLoading(true);
    setBlinkStatus(null);
    try {
      const res = await fetch(result.solanaActionUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          account: "11111111111111111111111111111111",
        }),
      });
      const json = (await res.json()) as { message?: string };
      setBlinkStatus(
        `HTTP ${res.status} — ${json.message ?? "Action evaluated."}`
      );
    } catch {
      setBlinkStatus("Could not reach Solana Action endpoint.");
    } finally {
      setBlinkLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Primary Verdict + Signature Reading */}
      <section aria-label="Autonomous policy verdict" className="console-surface">
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-xs font-medium"
                  style={{
                    backgroundColor: verdictBg,
                    color: verdictColor,
                    border: `1px solid ${verdictColor}`,
                  }}
                >
                  {result.verdict === "ALLOW" ? (
                    <ShieldCheck size={14} aria-hidden="true" />
                  ) : result.verdict === "CAUTION" ? (
                    <AlertTriangle size={14} aria-hidden="true" />
                  ) : (
                    <ShieldAlert size={14} aria-hidden="true" />
                  )}
                  <span>{result.verdict}</span>
                </span>

                <span className="chip-instrument measured">
                  Run {result.runId}
                </span>

                <span className="measured text-xs" style={{ color: "var(--color-muted)" }}>
                  {result.synthesisEngine}
                </span>
              </div>

              <h2 className="text-2xl sm:text-[28px]">{result.verdictHeadline}</h2>
              <p className="text-sm max-w-xl" style={{ color: "var(--color-ink-2)" }}>
                {result.verdictReason}
              </p>
            </div>

            <div className="text-left sm:text-right shrink-0 space-y-1">
              <div className="text-xs font-medium" style={{ color: "var(--color-muted)" }}>
                Jupiter quote vs CoinGecko spot
              </div>
              <div
                className="reading-display text-[32px] sm:text-[42px]"
                style={{ color: verdictColor }}
              >
                {result.quoteGuard.deviationBps !== null
                  ? formatBps(result.quoteGuard.deviationBps)
                  : `${result.verdictScore}/100`}
              </div>
              <div className="measured text-xs" style={{ color: "var(--color-cool)" }}>
                Solana slot {result.solanaRpc.slot?.toLocaleString("en-US") ?? "n/a"}
              </div>
            </div>
          </div>

          {/* Action bar: Copy cited brief + Guarded Solana Action Blink */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={handleCopyMemo} className="btn-outline">
                {copiedMemo ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Copy size={14} aria-hidden="true" />
                )}
                <span>{copiedMemo ? "Copied cited brief" : "Copy Markdown brief"}</span>
              </button>

              <button
                type="button"
                disabled={blinkLoading}
                onClick={handleTestSolanaAction}
                className="btn-outline"
              >
                <ShieldCheck size={14} aria-hidden="true" />
                <span>
                  {blinkLoading ? "Testing Blink…" : "Test Solana Action gate"}
                </span>
              </button>

              {result.verdict !== "BLOCK" && (
                <a
                  href={`https://jup.ag/swap/SOL-${result.token.mint}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-operator"
                >
                  <span>Open guarded Jupiter swap</span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              )}
            </div>

            <a
              href={`https://solscan.io/token/${result.token.mint}`}
              target="_blank"
              rel="noreferrer"
              className="console-link measured text-xs"
            >
              Solscan {shortAddress(result.token.mint, 6, 5)}
            </a>
          </div>

          {blinkStatus && (
            <div
              role="status"
              aria-live="polite"
              className="pt-3 measured text-xs"
              style={{
                borderTop: "1px solid var(--color-rule)",
                color: result.verdict === "BLOCK" ? "var(--color-bad)" : "var(--color-ok)",
              }}
            >
              POST {result.solanaActionUrl} -&gt; {blinkStatus}
            </div>
          )}
        </div>

        {/* Flattened measured comparison strip separated by 1px hairline seams */}
        <dl
          className="grid grid-cols-2 sm:grid-cols-4 gap-px"
          style={{
            borderTop: "1px solid var(--color-rule)",
            backgroundColor: "var(--color-rule)",
          }}
        >
          <div className="p-4 space-y-1" style={{ backgroundColor: "var(--color-paper-3)" }}>
            <dt className="text-xs font-medium" style={{ color: "var(--color-muted)" }}>
              CoinGecko ref price
            </dt>
            <dd className="measured text-base" style={{ color: "var(--color-ink)" }}>
              {formatUsd(result.token.priceUsd)}
            </dd>
            <dd
              className="measured text-xs"
              style={{
                color:
                  (result.token.change24hPct ?? 0) >= 0
                    ? "var(--color-ok)"
                    : "var(--color-bad)",
              }}
            >
              {formatPct(result.token.change24hPct)} 24h
            </dd>
          </div>

          <div className="p-4 space-y-1" style={{ backgroundColor: "var(--color-paper-3)" }}>
            <dt className="text-xs font-medium" style={{ color: "var(--color-muted)" }}>
              Jupiter execution price
            </dt>
            <dd className="measured text-base" style={{ color: "var(--color-ink)" }}>
              {formatUsd(result.quoteGuard.jupiterImpliedPriceUsd)}
            </dd>
            <dd className="measured text-xs" style={{ color: "var(--color-cool)" }}>
              {result.quoteGuard.priceImpactPct !== null
                ? `Impact ${formatPct(result.quoteGuard.priceImpactPct, false)}`
                : "Quote unavailable"}
            </dd>
          </div>

          <div className="p-4 space-y-1" style={{ backgroundColor: "var(--color-paper-3)" }}>
            <dt className="text-xs font-medium" style={{ color: "var(--color-muted)" }}>
              Top pool liquidity
            </dt>
            <dd className="measured text-base" style={{ color: "var(--color-ink)" }}>
              {formatUsd(result.topPool?.reserveUsd, true)}
            </dd>
            <dd className="measured text-xs" style={{ color: "var(--color-muted)" }}>
              Vol {formatUsd(result.topPool?.volume24hUsd, true)} 24h
            </dd>
          </div>

          <div className="p-4 space-y-1" style={{ backgroundColor: "var(--color-paper-3)" }}>
            <dt className="text-xs font-medium" style={{ color: "var(--color-muted)" }}>
              Onchain security
            </dt>
            <dd
              className="measured text-base"
              style={{
                color:
                  result.solanaRpc.mintAuthorityRevoked &&
                  result.solanaRpc.freezeAuthorityRevoked
                    ? "var(--color-ok)"
                    : "var(--color-bad)",
              }}
            >
              {result.solanaRpc.mintAuthorityRevoked ? "Mint revoked" : "Mint ACTIVE"}
            </dd>
            <dd className="measured text-xs" style={{ color: "var(--color-muted)" }}>
              GT {result.token.gtScore !== null ? result.token.gtScore.toFixed(1) : "n/a"} / 100
            </dd>
          </div>
        </dl>
      </section>

      {/* Guardrail Diff Table (Console signature: ok/bad tinted rows with exact thresholds) */}
      <section aria-label="Guardrail rule evaluation" className="console-surface">
        <div
          className="px-5 py-3.5 flex items-center justify-between"
          style={{ borderBottom: "1px solid var(--color-rule)" }}
        >
          <h3 className="text-base">Guardrail policy diff</h3>
          <span className="measured text-xs" style={{ color: "var(--color-cool)" }}>
            {result.checks.filter((c) => c.status === "pass").length}/{result.checks.length} passed
          </span>
        </div>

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
                <th className="py-2.5 px-4 font-medium text-xs">Rule</th>
                <th className="py-2.5 px-4 font-medium text-xs">Observed</th>
                <th className="py-2.5 px-4 font-medium text-xs">Policy threshold</th>
                <th className="py-2.5 px-4 font-medium text-xs">Status</th>
                <th className="py-2.5 px-4 font-medium text-xs text-right">Source</th>
              </tr>
            </thead>
            <tbody>
              {result.checks.map((check) => {
                const rowBg =
                  check.status === "block"
                    ? "var(--color-bad-soft)"
                    : check.status === "warn"
                      ? "var(--color-accent-soft)"
                      : "transparent";
                const statusColor =
                  check.status === "pass"
                    ? "var(--color-ok)"
                    : check.status === "warn"
                      ? "var(--color-accent)"
                      : "var(--color-bad)";
                return (
                  <tr
                    key={check.id}
                    style={{
                      borderBottom: "1px solid var(--color-rule)",
                      backgroundColor: rowBg,
                    }}
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium text-sm" style={{ color: "var(--color-ink)" }}>
                        {check.rule}
                      </div>
                      <div
                        className="text-xs max-w-md mt-0.5"
                        style={{
                          color: check.status === "pass" ? "var(--color-muted)" : "var(--color-ink-2)",
                        }}
                      >
                        {check.detail}
                      </div>
                    </td>
                    <td className="py-3 px-4 measured text-xs whitespace-nowrap" style={{ color: "var(--color-ink)" }}>
                      {check.observed}
                    </td>
                    <td
                      className="py-3 px-4 measured text-xs whitespace-nowrap"
                      style={{
                        color: check.status === "pass" ? "var(--color-muted)" : "var(--color-ink-2)",
                      }}
                    >
                      {check.threshold}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className="text-xs font-medium px-2 py-0.5 rounded-[4px]"
                        style={{
                          color: statusColor,
                          border: `1px solid ${statusColor}`,
                        }}
                      >
                        {check.status === "pass"
                          ? "Pass"
                          : check.status === "warn"
                            ? "Caution"
                            : "Block"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectTrace(check.citationId)}
                        className="measured text-xs px-2 py-0.5 rounded-[4px] cursor-pointer"
                        style={{
                          backgroundColor:
                            activeTraceId === check.citationId
                              ? "var(--color-cool)"
                              : "var(--color-cool-soft)",
                          color:
                            activeTraceId === check.citationId
                              ? "var(--color-paper-3)"
                              : "var(--color-cool)",
                          border: "1px solid var(--color-cool)",
                        }}
                      >
                        [{check.citationId}]
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Citation-Locked Research Memo */}
      <section aria-label="Grounded research memo" className="console-surface">
        <div
          className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2"
          style={{ borderBottom: "1px solid var(--color-rule)" }}
        >
          <h3 className="text-base">Citation-locked agent memo</h3>
          <span className="text-xs" style={{ color: "var(--color-muted)" }}>
            Click any citation tag to inspect its raw JSON tool payload
          </span>
        </div>

        <div className="divide-y" style={{ borderColor: "var(--color-rule)" }}>
          {result.memo.map((bullet) => (
            <div
              key={bullet.id}
              className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4"
              style={{ borderColor: "var(--color-rule)" }}
            >
              <div
                className="w-32 shrink-0 text-xs font-medium pt-0.5"
                style={{ color: "var(--color-accent)" }}
              >
                {bullet.section}
              </div>
              <p className="text-sm flex-1 max-w-xl" style={{ color: "var(--color-ink-2)" }}>
                {bullet.text}
              </p>
              <div className="flex items-center gap-1.5 shrink-0">
                {bullet.citations.map((cid) => (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => onSelectTrace(cid)}
                    className="measured text-xs px-2 py-0.5 rounded-[4px] cursor-pointer"
                    style={{
                      backgroundColor:
                        activeTraceId === cid
                          ? "var(--color-cool)"
                          : "var(--color-cool-soft)",
                      color:
                        activeTraceId === cid
                          ? "var(--color-paper-3)"
                          : "var(--color-cool)",
                      border: "1px solid var(--color-rule-2)",
                    }}
                  >
                    {cid}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Two-Column Deep Evidence: CoinGecko AI Insights + Smart-Money Top Traders PnL */}
      <div className="console-grid grid-cols-1 lg:grid-cols-2">
        <section aria-label="CoinGecko AI Coin Insights" className="console-cell p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base inline-flex items-center gap-2">
              <Sparkles size={15} aria-hidden="true" style={{ color: "var(--color-cool)" }} />
              <span>CoinGecko AI Coin Insights</span>
            </h3>
            <span className="measured text-xs" style={{ color: "var(--color-muted)" }}>
              /api/v3/insights
            </span>
          </div>

          {result.insights.length === 0 ? (
            <p className="text-sm max-w-md" style={{ color: "var(--color-muted)" }}>
              No coin-specific CoinGecko AI Insight was published for {result.token.symbol} in the latest window. Orderflow metrics in trace T3 carry the catalyst signal.
            </p>
          ) : (
            <div className="divide-y" style={{ borderColor: "var(--color-rule)" }}>
              {result.insights.slice(0, 3).map((ins, idx) => (
                <article
                  key={`${ins.postedAt}-${idx}`}
                  className="py-3 first:pt-0 last:pb-0 space-y-1.5"
                  style={{ borderColor: "var(--color-rule)" }}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h4 className="text-sm font-medium">{ins.title}</h4>
                    <span className="measured text-xs shrink-0" style={{ color: "var(--color-cool)" }}>
                      {ins.postedAt.slice(0, 10)}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed max-w-lg" style={{ color: "var(--color-muted)" }}>
                    {ins.description}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        <section aria-label="Smart-money top traders PnL" className="console-cell p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base">Top traders by realized PnL</h3>
            <span className="measured text-xs" style={{ color: "var(--color-muted)" }}>
              /top_traders
            </span>
          </div>

          {result.topTraders.length === 0 ? (
            <p className="text-sm max-w-md" style={{ color: "var(--color-muted)" }}>
              Smart-money top trader PnL data is not indexed for this SPL mint yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr
                    style={{
                      borderBottom: "1px solid var(--color-rule)",
                      color: "var(--color-muted)",
                    }}
                  >
                    <th className="py-2 pr-3 font-medium">Wallet</th>
                    <th className="py-2 px-2 font-medium text-right">Realized PnL</th>
                    <th className="py-2 px-2 font-medium text-right">Avg buy</th>
                    <th className="py-2 pl-2 font-medium text-right">Trades</th>
                  </tr>
                </thead>
                <tbody>
                  {result.topTraders.slice(0, 5).map((t) => (
                    <tr
                      key={t.address}
                      style={{ borderBottom: "1px solid var(--color-rule)" }}
                    >
                      <td className="py-2.5 pr-3">
                        <a
                          href={t.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="console-link measured"
                        >
                          {t.label || shortAddress(t.address, 5, 4)}
                        </a>
                      </td>
                      <td
                        className="py-2.5 px-2 text-right measured"
                        style={{
                          color: t.realizedPnlUsd >= 0 ? "var(--color-ok)" : "var(--color-bad)",
                        }}
                      >
                        {formatUsd(t.realizedPnlUsd, true)}
                      </td>
                      <td className="py-2.5 px-2 text-right measured" style={{ color: "var(--color-ink-2)" }}>
                        {formatUsd(t.avgBuyPriceUsd)}
                      </td>
                      <td className="py-2.5 pl-2 text-right measured" style={{ color: "var(--color-muted)" }}>
                        {formatCompactNumber(t.buyCount + t.sellCount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
