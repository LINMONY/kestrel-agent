import { createHash } from "node:crypto";
import type {
  CoinInsight,
  GuardrailPolicy,
  MemoBullet,
  MissionMode,
  PolicyRuleCheck,
  PoolSummary,
  PoolTrade,
  ScoutPoolDecision,
  SmartTrader,
  SolanaMintAudit,
  TokenSnapshot,
  TradeQuoteGuard,
  Verdict,
} from "./types";
import { DEFAULT_POLICY } from "./types";
import { detectTickerSpoof, isValidSolanaAddress } from "./solana";
import { formatBps, formatCompactNumber, formatPct, formatUsd } from "./format";
import type { RawScoutPool } from "./coingecko";

export function evidenceDigest(payload: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 12);
}

export function clampPolicy(partial?: Partial<GuardrailPolicy>): GuardrailPolicy {
  const num = (v: unknown, fallback: number, min: number, max: number): number => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };

  return {
    tradeSizeSol: num(partial?.tradeSizeSol, DEFAULT_POLICY.tradeSizeSol, 0.5, 500),
    maxDeviationBps: num(partial?.maxDeviationBps, DEFAULT_POLICY.maxDeviationBps, 10, 1500),
    minLiquidityUsd: num(partial?.minLiquidityUsd, DEFAULT_POLICY.minLiquidityUsd, 5_000, 10_000_000),
    maxTop10Pct: num(partial?.maxTop10Pct, DEFAULT_POLICY.maxTop10Pct, 10, 95),
    requireMintRevoked:
      typeof partial?.requireMintRevoked === "boolean"
        ? partial.requireMintRevoked
        : DEFAULT_POLICY.requireMintRevoked,
    requireFreezeRevoked:
      typeof partial?.requireFreezeRevoked === "boolean"
        ? partial.requireFreezeRevoked
        : DEFAULT_POLICY.requireFreezeRevoked,
    blockSpoofTickers:
      typeof partial?.blockSpoofTickers === "boolean"
        ? partial.blockSpoofTickers
        : DEFAULT_POLICY.blockSpoofTickers,
  };
}

const STOP_WORDS = new Set([
  "RUN", "CHECK", "WHY", "DID", "MOVE", "TODAY", "BUY", "SELL", "SWAP", "GUARD",
  "TRADE", "QUOTE", "ON", "OF", "FOR", "THE", "AND", "WITH", "SOL", "IN", "A",
  "AN", "TO", "IS", "SAFE", "DUE", "DILIGENCE", "ANALYZE", "AUDIT", "INSPECT",
  "TOKEN", "POOL", "PRICE", "SLIPPAGE", "RUG", "MINT", "AUTHORITY", "TODAY?",
  "MOVED", "PUMPING", "DUMPING", "NOW", "MY", "POLICY", "PASSES", "IF",
]);

export function parseMissionInput(
  input: string,
  fallbackMode: MissionMode = "trade_guard",
  fallbackTradeSizeSol = DEFAULT_POLICY.tradeSizeSol
): { query: string; mode: MissionMode; tradeSizeSol: number } {
  const clean = input.trim();
  if (!clean) {
    return { query: "JUP", mode: fallbackMode, tradeSizeSol: fallbackTradeSizeSol };
  }

  let mode: MissionMode = fallbackMode;
  if (/\bwhy\b|\bmoved?\b|\bcatalyst\b|\bpump|\bdump|\binsight/i.test(clean)) {
    mode = "why_moved";
  } else if (/\bbuy\b|\bswap\b|\btrade\b|\bquote\b|\bslippage\b|\bguard\b|\bsol\b/i.test(clean)) {
    mode = "trade_guard";
  } else if (/\bdue\s*diligence\b|\baudit\b|\bmemorandum\b|\bmemo\b|\bholders?\b/i.test(clean)) {
    mode = "due_diligence";
  }

  let tradeSizeSol = fallbackTradeSizeSol;
  const solMatch = clean.match(/(\d+(?:\.\d+)?)\s*sol\b/i);
  if (solMatch) {
    const parsed = Number(solMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 500) {
      tradeSizeSol = parsed;
    }
  }

  // Check if input contains a raw Base58 Solana mint address
  const tokens = clean.split(/[\s,;:!?()[\]{}]+/).filter(Boolean);
  const mintToken = tokens.find((t) => isValidSolanaAddress(t));
  if (mintToken) {
    return { query: mintToken, mode, tradeSizeSol };
  }

  // Check for $TICKER explicitly
  const dollarMatch = clean.match(/\$([A-Za-z0-9]{2,12})\b/);
  if (dollarMatch) {
    return { query: dollarMatch[1].toUpperCase(), mode, tradeSizeSol };
  }

  // Look for remaining candidate ticker
  const candidate = tokens
    .map((t) => t.replace(/[^A-Za-z0-9]/g, "").toUpperCase())
    .find((t) => t.length >= 2 && t.length <= 12 && !/^\d+$/.test(t) && !STOP_WORDS.has(t));

  return {
    query: candidate || (clean.length <= 14 ? clean.toUpperCase() : "JUP"),
    mode,
    tradeSizeSol,
  };
}

export function evaluateTradeGuardPolicy(params: {
  token: TokenSnapshot;
  solanaRpc: SolanaMintAudit;
  quoteGuard: TradeQuoteGuard;
  topPool: PoolSummary | null;
  policy: GuardrailPolicy;
}): {
  verdict: Verdict;
  verdictScore: number;
  verdictHeadline: string;
  verdictReason: string;
  checks: PolicyRuleCheck[];
} {
  const { token, solanaRpc, quoteGuard, topPool, policy } = params;
  const checks: PolicyRuleCheck[] = [];

  // 1. Ticker homoglyph / spoof check
  const hasSpoof = Boolean(token.spoofWarning);
  checks.push({
    id: "spoof_ticker",
    rule: "ASCII ticker integrity",
    status: hasSpoof && policy.blockSpoofTickers ? "block" : hasSpoof ? "warn" : "pass",
    observed: hasSpoof ? "Homoglyph detected" : `Clean (${token.symbol})`,
    threshold: policy.blockSpoofTickers ? "Block spoofs" : "Warn only",
    detail: hasSpoof
      ? token.spoofWarning ?? "Suspicious non-ASCII ticker characters."
      : "Ticker uses standard ASCII characters with no mixed-script lookalikes.",
    citationId: "T2",
  });

  // 2. Solana RPC Mint Authority
  let mintStatus: "pass" | "warn" | "block" = "pass";
  if (!solanaRpc.verifiedOnchain) {
    mintStatus = "warn";
  } else if (!solanaRpc.mintAuthorityRevoked) {
    mintStatus = policy.requireMintRevoked ? "block" : "warn";
  }
  checks.push({
    id: "solana_mint_authority",
    rule: "Solana SPL mint authority",
    status: mintStatus,
    observed: !solanaRpc.verifiedOnchain
      ? "RPC unverified"
      : solanaRpc.mintAuthorityRevoked
        ? "Revoked (null)"
        : "Active signer",
    threshold: policy.requireMintRevoked ? "Must be revoked" : "Advisory",
    detail: !solanaRpc.verifiedOnchain
      ? solanaRpc.error ?? "Solana Mainnet RPC did not return a parsed SPL Mint."
      : solanaRpc.mintAuthorityRevoked
        ? `Mint authority is null at Solana slot ${solanaRpc.slot ?? "latest"}; supply cannot be inflated.`
        : `Active mint authority ${solanaRpc.mintAuthority} can mint new supply at any time.`,
    citationId: "T5",
  });

  // 3. Solana RPC Freeze Authority
  let freezeStatus: "pass" | "warn" | "block" = "pass";
  if (!solanaRpc.verifiedOnchain) {
    freezeStatus = "warn";
  } else if (!solanaRpc.freezeAuthorityRevoked) {
    freezeStatus = policy.requireFreezeRevoked ? "block" : "warn";
  }
  checks.push({
    id: "solana_freeze_authority",
    rule: "Solana SPL freeze authority",
    status: freezeStatus,
    observed: !solanaRpc.verifiedOnchain
      ? "RPC unverified"
      : solanaRpc.freezeAuthorityRevoked
        ? "Revoked (null)"
        : "Active signer",
    threshold: policy.requireFreezeRevoked ? "Must be revoked" : "Advisory",
    detail: !solanaRpc.verifiedOnchain
      ? "Could not confirm freeze authority status on Solana Mainnet."
      : solanaRpc.freezeAuthorityRevoked
        ? "Freeze authority is null; holder token accounts cannot be frozen."
        : `Active freeze authority ${solanaRpc.freezeAuthority} can freeze user wallets.`,
    citationId: "T5",
  });

  // 4. Jupiter quote vs CoinGecko reference price
  const absDev =
    quoteGuard.deviationBps !== null ? Math.abs(quoteGuard.deviationBps) : null;
  let quoteStatus: "pass" | "warn" | "block" = "pass";
  if (absDev === null) {
    quoteStatus = "warn";
  } else if (absDev > policy.maxDeviationBps) {
    quoteStatus = "block";
  } else if (absDev > policy.maxDeviationBps * 0.7) {
    quoteStatus = "warn";
  }
  checks.push({
    id: "jupiter_price_deviation",
    rule: "Jupiter quote vs CoinGecko price",
    status: quoteStatus,
    observed: absDev !== null ? formatBps(quoteGuard.deviationBps) : "Quote unavailable",
    threshold: `<= +/-${policy.maxDeviationBps} bps`,
    detail:
      absDev !== null
        ? `Live ${quoteGuard.tradeSizeInput} ${quoteGuard.inputSymbol} swap quote implies ${formatUsd(quoteGuard.jupiterImpliedPriceUsd)} vs CoinGecko ${formatUsd(quoteGuard.coingeckoRefPriceUsd)} (${formatBps(quoteGuard.deviationBps)}).`
        : quoteGuard.note,
    citationId: "T5",
  });

  // 5. Pool liquidity depth
  const reserve = topPool?.reserveUsd ?? 0;
  let liqStatus: "pass" | "warn" | "block" = "pass";
  if (reserve < policy.minLiquidityUsd) {
    liqStatus = "block";
  } else if (reserve < policy.minLiquidityUsd * 2) {
    liqStatus = "warn";
  }
  checks.push({
    id: "pool_liquidity_floor",
    rule: "Top Solana pool liquidity",
    status: liqStatus,
    observed: formatUsd(reserve, true),
    threshold: `>= ${formatUsd(policy.minLiquidityUsd, true)}`,
    detail: topPool
      ? `Deepest pool ${topPool.name} on ${topPool.dex} holds ${formatUsd(topPool.reserveUsd, true)} reserve and ${formatUsd(topPool.volume24hUsd, true)} 24h volume.`
      : "No indexed Solana liquidity pool returned by CoinGecko.",
    citationId: "T3",
  });

  // 6. Top-10 whale concentration
  const top10 = token.top10Pct;
  let whaleStatus: "pass" | "warn" | "block" = "pass";
  if (top10 === null) {
    whaleStatus = "warn";
  } else if (top10 >= 90) {
    whaleStatus = "block";
  } else if (top10 > policy.maxTop10Pct) {
    whaleStatus = "warn";
  }
  checks.push({
    id: "holder_concentration",
    rule: "Top-10 holder concentration",
    status: whaleStatus,
    observed: top10 !== null ? `${top10.toFixed(1)}%` : "Unavailable",
    threshold: `<= ${policy.maxTop10Pct}%`,
    detail:
      top10 !== null
        ? `Top 10 accounts hold ${top10.toFixed(1)}% across ${formatCompactNumber(token.holderCount)} total holders.`
        : "Top-10 holder breakdown not indexed for this token.",
    citationId: "T2",
  });

  const blocks = checks.filter((c) => c.status === "block");
  const warns = checks.filter((c) => c.status === "warn");

  let verdict: Verdict = "ALLOW";
  if (blocks.length > 0) {
    verdict = "BLOCK";
  } else if (warns.length >= 2 || (warns.length === 1 && warns[0].id === "jupiter_price_deviation")) {
    verdict = "CAUTION";
  } else if (warns.length === 1) {
    verdict = "CAUTION";
  }

  const penalty = blocks.length * 28 + warns.length * 11;
  const verdictScore = Math.max(5, Math.min(99, 98 - penalty));

  const verdictHeadline =
    verdict === "ALLOW"
      ? `Cleared ${policy.tradeSizeSol} SOL execution into ${token.symbol}`
      : verdict === "CAUTION"
        ? `Caution on ${token.symbol} — ${warns.length} advisory flag${warns.length > 1 ? "s" : ""}`
        : `Blocked ${policy.tradeSizeSol} SOL execution into ${token.symbol}`;

  const verdictReason =
    blocks.length > 0
      ? `Violated ${blocks.length} hard guardrail${blocks.length > 1 ? "s" : ""}: ${blocks.map((b) => `${b.rule} (${b.observed})`).join("; ")}.`
      : warns.length > 0
        ? `Passed all hard blocks; review ${warns.map((w) => `${w.rule} (${w.observed})`).join("; ")} before signing.`
        : `All 6 CoinGecko, Jupiter, and Solana Mainnet RPC guardrails passed within policy bounds.`;

  return { verdict, verdictScore, verdictHeadline, verdictReason, checks };
}

export function synthesizeGroundedMemo(params: {
  token: TokenSnapshot;
  verdict: Verdict;
  verdictReason: string;
  quoteGuard: TradeQuoteGuard;
  topPool: PoolSummary | null;
  insights: CoinInsight[];
  topTraders: SmartTrader[];
  recentTrades: PoolTrade[];
  solanaRpc: SolanaMintAudit;
}): MemoBullet[] {
  const {
    token,
    verdict,
    verdictReason,
    quoteGuard,
    topPool,
    insights,
    topTraders,
    recentTrades,
    solanaRpc,
  } = params;

  const bullets: MemoBullet[] = [
    {
      id: "m1",
      section: "Verdict",
      text: `${verdict}: ${verdictReason} Reference spot price is ${formatUsd(token.priceUsd)} (${formatPct(token.change24hPct)} 24h) on ${formatUsd(token.volume24hUsd, true)} 24h onchain volume.`,
      citations: ["T6", "T1"],
    },
  ];

  if (insights.length > 0) {
    const latest = insights[0];
    bullets.push({
      id: "m2",
      section: "Catalyst",
      text: `CoinGecko AI Insights flags "${latest.title}" (${latest.postedAt.slice(0, 10)}): ${latest.description}`,
      citations: ["T1"],
    });
  } else if (topPool) {
    const ratio =
      topPool.sells24h > 0 ? (topPool.buys24h / topPool.sells24h).toFixed(2) : "n/a";
    bullets.push({
      id: "m2",
      section: "Catalyst",
      text: `No coin-specific CoinGecko insight was posted in the latest window; price moved ${formatPct(topPool.priceChange6hPct)} over 6h and ${formatPct(topPool.priceChange24hPct)} over 24h with a ${ratio}x buy-to-sell transaction ratio.`,
      citations: ["T1", "T3"],
    });
  }

  if (quoteGuard.jupiterImpliedPriceUsd !== null && quoteGuard.deviationBps !== null) {
    bullets.push({
      id: "m3",
      section: "Execution",
      text: `Live Jupiter v1 quote for ${quoteGuard.tradeSizeInput} ${quoteGuard.inputSymbol} (${formatUsd(quoteGuard.notionalUsd, true)}) returns ${formatCompactNumber(quoteGuard.outAmountTokens)} ${token.symbol} at ${formatUsd(quoteGuard.jupiterImpliedPriceUsd)}, a ${formatBps(quoteGuard.deviationBps)} spread vs CoinGecko spot with ${formatPct(quoteGuard.priceImpactPct, false)} price impact across ${quoteGuard.routeCount} route hop${quoteGuard.routeCount === 1 ? "" : "s"}.`,
      citations: ["T5", "T1"],
    });
  } else {
    bullets.push({
      id: "m3",
      section: "Execution",
      text: `Jupiter v1 quote could not route ${quoteGuard.tradeSizeInput} ${quoteGuard.inputSymbol} into ${token.symbol}; execution remains unverified against CoinGecko spot.`,
      citations: ["T5"],
    });
  }

  if (topPool) {
    const buysCount = recentTrades.filter((t) => t.kind === "buy").length;
    const sellsCount = recentTrades.filter((t) => t.kind === "sell").length;
    const anomalous = recentTrades.filter((t) => t.isAnomalous).length;
    bullets.push({
      id: "m4",
      section: "Liquidity",
      text: `Primary pool ${topPool.name} (${topPool.dex}) holds ${formatUsd(topPool.reserveUsd, true)} liquidity with ${topPool.uniqueTraders24h.toLocaleString("en-US")} unique 24h traders (${topPool.buys24h.toLocaleString("en-US")} buys vs ${topPool.sells24h.toLocaleString("en-US")} sells). Recent >$500 swaps show ${buysCount} buys, ${sellsCount} sells, and ${anomalous} anomalous print${anomalous === 1 ? "" : "s"}.`,
      citations: ["T3"],
    });
  }

  if (topTraders.length > 0) {
    const combinedRealized = topTraders.reduce((acc, t) => acc + t.realizedPnlUsd, 0);
    const lead = topTraders[0];
    bullets.push({
      id: "m5",
      section: "Smart Money",
      text: `Top ${topTraders.length} CoinGecko-tracked wallets realized ${formatUsd(combinedRealized, true)} total profit on ${token.symbol}; lead wallet realized ${formatUsd(lead.realizedPnlUsd, true)} (${lead.buyCount.toLocaleString("en-US")} buys / ${lead.sellCount.toLocaleString("en-US")} sells).`,
      citations: ["T4"],
    });
  }

  bullets.push({
    id: "m6",
    section: "Onchain Security",
    text: solanaRpc.verifiedOnchain
      ? `Solana Mainnet RPC slot ${solanaRpc.slot?.toLocaleString("en-US") ?? "latest"} confirms ${solanaRpc.program}: mint authority is ${solanaRpc.mintAuthorityRevoked ? "revoked" : "ACTIVE"}, freeze authority is ${solanaRpc.freezeAuthorityRevoked ? "revoked" : "ACTIVE"}, decimals=${solanaRpc.decimals}. CoinGecko GT Score is ${token.gtScore !== null ? token.gtScore.toFixed(1) + "/100" : "n/a"} across ${formatCompactNumber(token.holderCount)} holders.`
      : `Solana Mainnet RPC mint verification returned degraded state; CoinGecko GT Score is ${token.gtScore !== null ? token.gtScore.toFixed(1) + "/100" : "n/a"}.`,
    citations: ["T5", "T2"],
  });

  return bullets;
}

export function evaluateScoutPools(params: {
  pools: RawScoutPool[];
  mintAudits: Record<
    string,
    { mintAuthorityRevoked: boolean | null; freezeAuthorityRevoked: boolean | null }
  >;
  policy: Pick<
    GuardrailPolicy,
    "minLiquidityUsd" | "requireMintRevoked" | "requireFreezeRevoked" | "blockSpoofTickers"
  >;
}): ScoutPoolDecision[] {
  const { pools, mintAudits, policy } = params;

  return pools.map((pool) => {
    const audit = mintAudits[pool.baseMint] ?? {
      mintAuthorityRevoked: null,
      freezeAuthorityRevoked: null,
    };
    const baseSym = pool.poolName.split("/")[0]?.trim() || pool.poolName;
    const spoofWarning = detectTickerSpoof(baseSym, pool.poolName);
    const reasons: string[] = [];

    if (spoofWarning && policy.blockSpoofTickers) {
      reasons.push("Unicode homoglyph spoof ticker");
    }
    if (pool.reserveUsd < policy.minLiquidityUsd) {
      reasons.push(
        `Liquidity ${formatUsd(pool.reserveUsd, true)} < ${formatUsd(policy.minLiquidityUsd, true)}`
      );
    }
    if (policy.requireMintRevoked && audit.mintAuthorityRevoked === false) {
      reasons.push("Active Solana mint authority");
    }
    if (policy.requireFreezeRevoked && audit.freezeAuthorityRevoked === false) {
      reasons.push("Active Solana freeze authority");
    }

    return {
      poolAddress: pool.poolAddress,
      poolName: pool.poolName,
      dex: pool.dex,
      baseMint: pool.baseMint,
      priceUsd: pool.priceUsd,
      reserveUsd: pool.reserveUsd,
      volume24hUsd: pool.volume24hUsd,
      change24hPct: pool.change24hPct,
      createdAt: pool.createdAt,
      mintAuthorityRevoked: audit.mintAuthorityRevoked,
      freezeAuthorityRevoked: audit.freezeAuthorityRevoked,
      spoofWarning,
      verdict: reasons.length > 0 ? "BLOCK" : "ALLOW",
      reasons,
    };
  });
}
