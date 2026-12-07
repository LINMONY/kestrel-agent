import type {
  AgentRunResult,
  GuardrailPolicy,
  MemoBullet,
  MissionMode,
  ScoutReport,
  TokenSnapshot,
  ToolTraceStep,
} from "./types";
import {
  fetchCoinInsights,
  fetchOnchainTokenInfo,
  fetchPoolTrades,
  fetchSolanaScoutFeed,
  fetchTokenPools,
  fetchTokenSimplePrices,
  fetchTopHolders,
  fetchTopTraders,
  resolveSolanaTarget,
} from "./coingecko";
import {
  SOL_MINT,
  detectTickerSpoof,
  fetchJupiterTradeGuard,
  inspectSolanaMint,
  inspectSolanaMintsBatch,
} from "./solana";
import {
  clampPolicy,
  evaluateScoutPools,
  evaluateTradeGuardPolicy,
  evidenceDigest,
  parseMissionInput,
  synthesizeGroundedMemo,
} from "./policy";
import { formatBps, formatCompactNumber, formatUsd } from "./format";

export interface RunAgentRequest {
  mission?: string;
  token?: string;
  mode?: MissionMode;
  policy?: Partial<GuardrailPolicy>;
  byok?: {
    apiKey?: string;
    baseUrl?: string;
    model?: string;
  };
}

async function timedTool<T>(
  fn: () => Promise<T>
): Promise<{ ok: true; data: T; latencyMs: number } | { ok: false; error: string; latencyMs: number }> {
  const t0 = Date.now();
  try {
    const data = await fn();
    return { ok: true, data, latencyMs: Date.now() - t0 };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Tool call failed",
      latencyMs: Date.now() - t0,
    };
  }
}

async function optionalByokRewrite(params: {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  token: TokenSnapshot;
  verdict: string;
  memo: MemoBullet[];
}): Promise<MemoBullet[] | null> {
  const { apiKey, baseUrl, model, token, verdict, memo } = params;
  const endpoint = `${(baseUrl?.trim() || "https://api.openai.com/v1").replace(/\/$/, "")}/chat/completions`;
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: model?.trim() || "gpt-4o-mini",
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are Kestrel, a grounded Solana risk analyst. Rewrite the provided memo bullets to be sharper without changing ANY number, address, verdict, or citation ID. Return JSON {\"bullets\":[{\"id\":\"m1\",\"section\":\"Verdict\",\"text\":\"...\",\"citations\":[\"T1\"]}]}.",
          },
          {
            role: "user",
            content: JSON.stringify({ token: token.symbol, verdict, bullets: memo }),
          },
        ],
      }),
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    if (!content) return null;
    const parsed = JSON.parse(content) as { bullets?: MemoBullet[] };
    if (!Array.isArray(parsed.bullets) || parsed.bullets.length === 0) return null;
    return parsed.bullets.slice(0, 6).map((b, i) => ({
      id: b.id || `m${i + 1}`,
      section: b.section || memo[i]?.section || "Verdict",
      text: String(b.text || memo[i]?.text || ""),
      citations: Array.isArray(b.citations) && b.citations.length > 0
        ? b.citations
        : memo[i]?.citations || ["T6"],
    }));
  } catch {
    return null;
  }
}

export async function runKestrelAgent(req: RunAgentRequest): Promise<AgentRunResult> {
  const parsed = parseMissionInput(
    req.mission || req.token || "JUP",
    req.mode || "trade_guard",
    req.policy?.tradeSizeSol ?? 25
  );
  const policy = clampPolicy({
    ...req.policy,
    tradeSizeSol: req.policy?.tradeSizeSol ?? parsed.tradeSizeSol,
  });

  const target = await resolveSolanaTarget(req.token?.trim() || parsed.query);
  const trace: ToolTraceStep[] = [];

  // Stage 1: Parallel live data gathering across CoinGecko Analyst + Solana Mainnet RPC
  const [priceRes, infoRes, holdersRes, poolsRes, tradersRes, rpcRes] = await Promise.all([
    timedTool(() => fetchTokenSimplePrices([target.mint, SOL_MINT])),
    timedTool(() => fetchOnchainTokenInfo(target.mint)),
    timedTool(() => fetchTopHolders(target.mint)),
    timedTool(() => fetchTokenPools(target.mint)),
    timedTool(() => fetchTopTraders(target.mint)),
    timedTool(() => inspectSolanaMint(target.mint)),
  ]);

  const info = infoRes.ok ? infoRes.data : null;
  const resolvedCoinId = info?.coinId || target.coinId;
  const resolvedSymbol = info?.symbol || target.symbol;
  const resolvedName = info?.name || target.name;
  const topPool = poolsRes.ok && poolsRes.data.length > 0 ? poolsRes.data[0] : null;

  // Stage 2: Dependent live calls (AI Coin Insights, Pool Trades, Jupiter v1 Live Quote)
  const prices = priceRes.ok ? priceRes.data.prices : {};
  const solSpotUsd = prices[SOL_MINT] || 62;
  const coingeckoRefPriceUsd = prices[target.mint] || 0;
  const decimals = rpcRes.ok ? rpcRes.data.decimals : 6;

  const [insightsRes, tradesRes, jupiterRes] = await Promise.all([
    timedTool(() => fetchCoinInsights(resolvedCoinId)),
    topPool
      ? timedTool(() => fetchPoolTrades(topPool.address))
      : Promise.resolve({ ok: true as const, data: [], latencyMs: 0 }),
    timedTool(() =>
      fetchJupiterTradeGuard({
        outputMint: target.mint,
        outputDecimals: decimals,
        tradeSizeSol: policy.tradeSizeSol,
        solSpotUsd,
        coingeckoRefPriceUsd,
      })
    ),
  ]);

  const nowIso = new Date().toISOString();

  // Record T1: CoinGecko Spot Price + AI Coin Insights
  const insights = insightsRes.ok ? insightsRes.data : [];
  const t1Payload = {
    mint: target.mint,
    coinId: resolvedCoinId,
    priceUsd: coingeckoRefPriceUsd,
    solSpotUsd,
    marketCapUsd: priceRes.ok ? priceRes.data.marketCaps[target.mint] ?? null : null,
    volume24hUsd: priceRes.ok ? priceRes.data.volumes24h[target.mint] ?? null : null,
    change24hPct: priceRes.ok ? priceRes.data.changes24h[target.mint] ?? null : null,
    insightsCount: insights.length,
    latestInsight: insights[0]?.title ?? null,
  };
  trace.push({
    id: "T1",
    toolName: "coingecko.price_and_ai_insights",
    source: "CoinGecko API",
    endpoint: `/onchain/simple/networks/solana/token_price + /insights?coin_id=${resolvedCoinId ?? "latest"}`,
    status: priceRes.ok ? "ok" : "degraded",
    latencyMs: priceRes.latencyMs + insightsRes.latencyMs,
    timestamp: nowIso,
    summary: `Spot ${formatUsd(coingeckoRefPriceUsd)}, SOL ${formatUsd(solSpotUsd)}, ${insights.length} AI insight${insights.length === 1 ? "" : "s"}.`,
    digest: evidenceDigest(t1Payload),
    evidence: t1Payload,
  });

  // Record T2: CoinGecko Onchain Token Info + Top Holders
  const topHolders = holdersRes.ok ? holdersRes.data : [];
  const top10FromHolders =
    topHolders.length > 0
      ? topHolders.reduce((sum, h) => sum + h.percentage, 0)
      : null;
  const top10Pct = info?.top10Pct ?? top10FromHolders;
  const spoofWarning = detectTickerSpoof(resolvedSymbol, resolvedName);
  const t2Payload = {
    symbol: resolvedSymbol,
    name: resolvedName,
    gtScore: info?.gtScore ?? null,
    holderCount: info?.holderCount ?? null,
    top10Pct,
    isHoneypot: info?.isHoneypot ?? null,
    spoofWarning,
    sampleHolders: topHolders.slice(0, 3),
  };
  trace.push({
    id: "T2",
    toolName: "coingecko.token_info_and_holders",
    source: "CoinGecko API",
    endpoint: `/onchain/networks/solana/tokens/${target.mint.slice(0, 8)}…/info + /top_holders`,
    status: infoRes.ok ? "ok" : "degraded",
    latencyMs: Math.max(infoRes.latencyMs, holdersRes.latencyMs),
    timestamp: nowIso,
    summary: `GT Score ${info?.gtScore ? info.gtScore.toFixed(1) : "n/a"}, ${formatCompactNumber(info?.holderCount)} holders, Top-10 ${top10Pct !== null ? top10Pct.toFixed(1) + "%" : "n/a"}.`,
    digest: evidenceDigest(t2Payload),
    evidence: t2Payload,
  });

  // Record T3: CoinGecko Pools + Recent Whale Trades
  const recentTrades = tradesRes.ok ? tradesRes.data : [];
  const t3Payload = {
    poolsIndexed: poolsRes.ok ? poolsRes.data.length : 0,
    topPool,
    recentTradesSample: recentTrades.slice(0, 4),
  };
  trace.push({
    id: "T3",
    toolName: "coingecko.pools_and_orderflow",
    source: "CoinGecko API",
    endpoint: `/onchain/networks/solana/tokens/${target.mint.slice(0, 8)}…/pools + /trades`,
    status: poolsRes.ok ? "ok" : "degraded",
    latencyMs: poolsRes.latencyMs + tradesRes.latencyMs,
    timestamp: nowIso,
    summary: topPool
      ? `${topPool.name} (${topPool.dex}) reserve ${formatUsd(topPool.reserveUsd, true)}, 24h vol ${formatUsd(topPool.volume24hUsd, true)}.`
      : "No active pool found.",
    digest: evidenceDigest(t3Payload),
    evidence: t3Payload,
  });

  // Record T4: CoinGecko Smart-Money Top Traders PnL
  const topTraders = tradersRes.ok ? tradersRes.data : [];
  const totalRealized = topTraders.reduce((s, t) => s + t.realizedPnlUsd, 0);
  const t4Payload = {
    trackedTraders: topTraders.length,
    combinedRealizedPnlUsd: totalRealized,
    top3: topTraders.slice(0, 3).map((t) => ({
      address: t.address,
      realizedPnlUsd: Math.round(t.realizedPnlUsd),
      buys: t.buyCount,
      sells: t.sellCount,
    })),
  };
  trace.push({
    id: "T4",
    toolName: "coingecko.smart_money_top_traders",
    source: "CoinGecko API",
    endpoint: `/onchain/networks/solana/tokens/${target.mint.slice(0, 8)}…/top_traders`,
    status: tradersRes.ok ? "ok" : "degraded",
    latencyMs: tradersRes.latencyMs,
    timestamp: nowIso,
    summary:
      topTraders.length > 0
        ? `${topTraders.length} top wallets combined ${formatUsd(totalRealized, true)} realized PnL.`
        : "Top trader PnL unavailable for this mint.",
    digest: evidenceDigest(t4Payload),
    evidence: t4Payload,
  });

  // Record T5: Solana Mainnet RPC Mint Audit + Live Jupiter Quote Guard
  const solanaRpc = rpcRes.ok
    ? rpcRes.data
    : {
        mint: target.mint,
        slot: null,
        program: "unavailable",
        decimals: 6,
        supplyFormatted: null,
        mintAuthority: null,
        freezeAuthority: null,
        mintAuthorityRevoked: false,
        freezeAuthorityRevoked: false,
        verifiedOnchain: false,
        error: rpcRes.error,
      };
  const quoteGuard = jupiterRes.ok
    ? jupiterRes.data.guard
    : {
        inputSymbol: "SOL" as const,
        tradeSizeInput: policy.tradeSizeSol,
        solSpotUsd,
        notionalUsd: policy.tradeSizeSol * solSpotUsd,
        coingeckoRefPriceUsd,
        jupiterImpliedPriceUsd: null,
        outAmountTokens: null,
        priceImpactPct: null,
        deviationBps: null,
        routeCount: 0,
        quoteSource: "Unavailable" as const,
        note: jupiterRes.error,
      };
  const t5Payload = {
    solanaRpc: {
      slot: solanaRpc.slot,
      program: solanaRpc.program,
      decimals: solanaRpc.decimals,
      mintAuthorityRevoked: solanaRpc.mintAuthorityRevoked,
      freezeAuthorityRevoked: solanaRpc.freezeAuthorityRevoked,
    },
    jupiterQuote: jupiterRes.ok ? jupiterRes.data.raw : { error: jupiterRes.error },
  };
  trace.push({
    id: "T5",
    toolName: "solana_rpc_and_jupiter_quote",
    source: "Solana Mainnet RPC",
    endpoint: `getAccountInfo(jsonParsed) + lite-api.jup.ag/swap/v1/quote`,
    status: solanaRpc.verifiedOnchain && quoteGuard.deviationBps !== null ? "ok" : "degraded",
    latencyMs: Math.max(rpcRes.latencyMs, jupiterRes.latencyMs),
    timestamp: nowIso,
    summary: `Slot ${solanaRpc.slot ?? "n/a"}, mint ${solanaRpc.mintAuthorityRevoked ? "revoked" : "ACTIVE"}, quote drift ${formatBps(quoteGuard.deviationBps)}.`,
    digest: evidenceDigest(t5Payload),
    evidence: t5Payload,
  });

  const token: TokenSnapshot = {
    mint: target.mint,
    symbol: resolvedSymbol,
    name: resolvedName,
    coinId: resolvedCoinId,
    decimals: solanaRpc.decimals,
    priceUsd: coingeckoRefPriceUsd,
    marketCapUsd: priceRes.ok ? priceRes.data.marketCaps[target.mint] ?? null : null,
    volume24hUsd: priceRes.ok
      ? priceRes.data.volumes24h[target.mint] ?? topPool?.volume24hUsd ?? null
      : topPool?.volume24hUsd ?? null,
    change24hPct: priceRes.ok
      ? priceRes.data.changes24h[target.mint] ?? topPool?.priceChange24hPct ?? null
      : topPool?.priceChange24hPct ?? null,
    gtScore: info?.gtScore ?? null,
    holderCount: info?.holderCount ?? null,
    top10Pct,
    isHoneypot: info?.isHoneypot ?? null,
    spoofWarning,
  };

  // Stage 3: T6 Deterministic Policy Decision + Citation-Locked Memo
  const evalT0 = Date.now();
  const evaluation = evaluateTradeGuardPolicy({
    token,
    solanaRpc,
    quoteGuard,
    topPool,
    policy,
  });

  let memo = synthesizeGroundedMemo({
    token,
    verdict: evaluation.verdict,
    verdictReason: evaluation.verdictReason,
    quoteGuard,
    topPool,
    insights,
    topTraders,
    recentTrades,
    solanaRpc,
  });

  let synthesisEngine: AgentRunResult["synthesisEngine"] = "Deterministic Grounded Engine";
  if (req.byok?.apiKey?.trim()) {
    const rewritten = await optionalByokRewrite({
      apiKey: req.byok.apiKey,
      baseUrl: req.byok.baseUrl,
      model: req.byok.model,
      token,
      verdict: evaluation.verdict,
      memo,
    });
    if (rewritten) {
      memo = rewritten;
      synthesisEngine = "BYOK LLM (Citation-Locked)";
    }
  }

  const t6Payload = {
    verdict: evaluation.verdict,
    score: evaluation.verdictScore,
    passed: evaluation.checks.filter((c) => c.status === "pass").length,
    warned: evaluation.checks.filter((c) => c.status === "warn").length,
    blocked: evaluation.checks.filter((c) => c.status === "block").length,
    policy,
  };
  trace.push({
    id: "T6",
    toolName: "kestrel.policy_decision_engine",
    source: "Kestrel Policy Engine",
    endpoint: "deterministic://guardrails/v1",
    status: "ok",
    latencyMs: Math.max(1, Date.now() - evalT0),
    timestamp: new Date().toISOString(),
    summary: `${evaluation.verdict} (score ${evaluation.verdictScore}/100) across ${evaluation.checks.length} policy rules.`,
    digest: evidenceDigest(t6Payload),
    evidence: t6Payload,
  });

  const runId = `kst_${evidenceDigest({ mint: target.mint, ts: nowIso, verdict: evaluation.verdict }).slice(0, 8)}`;
  const solanaActionUrl = `/api/actions/guard-swap?mint=${encodeURIComponent(target.mint)}&sol=${encodeURIComponent(String(policy.tradeSizeSol))}&maxBps=${encodeURIComponent(String(policy.maxDeviationBps))}`;

  return {
    runId,
    generatedAt: nowIso,
    mode: parsed.mode,
    missionInput: req.mission || `${parsed.query} (${policy.tradeSizeSol} SOL)`,
    token,
    verdict: evaluation.verdict,
    verdictScore: evaluation.verdictScore,
    verdictHeadline: evaluation.verdictHeadline,
    verdictReason: evaluation.verdictReason,
    policy,
    checks: evaluation.checks,
    quoteGuard,
    insights,
    topTraders,
    topHolders,
    recentTrades,
    topPool,
    solanaRpc,
    memo,
    synthesisEngine,
    trace,
    solanaActionUrl,
  };
}

export async function runAutonomousPoolScout(
  feed: "megafilter" | "new_pools",
  partialPolicy?: Partial<GuardrailPolicy>
): Promise<ScoutReport> {
  const fullPolicy = clampPolicy(partialPolicy);
  const scoutPolicy = {
    minLiquidityUsd: fullPolicy.minLiquidityUsd,
    requireMintRevoked: fullPolicy.requireMintRevoked,
    requireFreezeRevoked: fullPolicy.requireFreezeRevoked,
    blockSpoofTickers: fullPolicy.blockSpoofTickers,
  };

  const pools = await fetchSolanaScoutFeed(feed);
  const rpcBatch = await inspectSolanaMintsBatch(pools.map((p) => p.baseMint));
  const items = evaluateScoutPools({
    pools,
    mintAudits: rpcBatch.byMint,
    policy: scoutPolicy,
  });

  const allowedCount = items.filter((i) => i.verdict === "ALLOW").length;
  const blockedCount = items.length - allowedCount;
  const scannedAt = new Date().toISOString();

  return {
    scannedAt,
    feed,
    solanaSlot: rpcBatch.slot,
    policy: scoutPolicy,
    totalScanned: items.length,
    allowedCount,
    blockedCount,
    items,
    digest: evidenceDigest({ feed, slot: rpcBatch.slot, allowedCount, blockedCount }),
  };
}
