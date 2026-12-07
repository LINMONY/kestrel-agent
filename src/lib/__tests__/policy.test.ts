import test from "node:test";
import assert from "node:assert/strict";
import {
  clampPolicy,
  evaluateScoutPools,
  evaluateTradeGuardPolicy,
  parseMissionInput,
  synthesizeGroundedMemo,
} from "../policy";
import { detectTickerSpoof } from "../solana";
import { DEFAULT_POLICY, type PoolSummary, type SolanaMintAudit, type TokenSnapshot, type TradeQuoteGuard } from "../types";

const CLEAN_TOKEN: TokenSnapshot = {
  mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  symbol: "JUP",
  name: "Jupiter",
  coinId: "jupiter-exchange-solana",
  decimals: 6,
  priceUsd: 0.2165,
  marketCapUsd: 718_000_000,
  volume24hUsd: 6_780_000,
  change24hPct: 12.4,
  gtScore: 89.6,
  holderCount: 825_000,
  top10Pct: 64.7,
  isHoneypot: "no",
  spoofWarning: null,
};

const CLEAN_RPC: SolanaMintAudit = {
  mint: CLEAN_TOKEN.mint,
  slot: 478247639,
  program: "spl-token",
  decimals: 6,
  supplyFormatted: 6_861_485_378,
  mintAuthority: null,
  freezeAuthority: null,
  mintAuthorityRevoked: true,
  freezeAuthorityRevoked: true,
  verifiedOnchain: true,
};

const CLEAN_POOL: PoolSummary = {
  address: "C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg",
  name: "JUP / SOL",
  dex: "orca",
  reserveUsd: 1_470_000,
  volume24hUsd: 1_995_000,
  priceChange1hPct: 0.5,
  priceChange6hPct: 7.9,
  priceChange24hPct: 12.4,
  buys24h: 1339,
  sells24h: 1158,
  uniqueTraders24h: 287,
  createdAt: "2024-01-31T00:00:00Z",
};

const CLEAN_QUOTE: TradeQuoteGuard = {
  inputSymbol: "SOL",
  tradeSizeInput: 25,
  solSpotUsd: 62.1,
  notionalUsd: 1552.5,
  coingeckoRefPriceUsd: 0.2165,
  jupiterImpliedPriceUsd: 0.2172,
  outAmountTokens: 7147.8,
  priceImpactPct: 0.18,
  deviationBps: 32,
  routeCount: 2,
  quoteSource: "Jupiter v1 Live Quote",
  note: "Within tolerance",
};

test("parseMissionInput extracts ticker, mode, SOL size, and raw Base58 mints", () => {
  const buyPrompt = parseMissionInput("Buy 120 SOL of BONK and check slippage");
  assert.equal(buyPrompt.query, "BONK");
  assert.equal(buyPrompt.tradeSizeSol, 120);
  assert.equal(buyPrompt.mode, "trade_guard");

  const whyPrompt = parseMissionInput("Why did JUP move today?");
  assert.equal(whyPrompt.query, "JUP");
  assert.equal(whyPrompt.mode, "why_moved");

  const mintPrompt = parseMissionInput(
    "Audit DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 for rug risk"
  );
  assert.equal(mintPrompt.query, "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
  assert.equal(mintPrompt.mode, "due_diligence");
});

test("detectTickerSpoof catches real-world Unicode homoglyph USDT spoofs", () => {
  const spoof = detectTickerSpoof("ՍЅᎠТ", "ՍЅᎠТ / ՍЅᎠТ");
  assert.ok(spoof !== null, "Expected homoglyph ticker to be flagged");
  assert.equal(detectTickerSpoof("JUP", "Jupiter"), null);
});

test("evaluateTradeGuardPolicy returns ALLOW when all 6 guardrails pass", () => {
  const result = evaluateTradeGuardPolicy({
    token: CLEAN_TOKEN,
    solanaRpc: CLEAN_RPC,
    quoteGuard: CLEAN_QUOTE,
    topPool: CLEAN_POOL,
    policy: DEFAULT_POLICY,
  });
  assert.equal(result.verdict, "ALLOW");
  assert.equal(result.checks.every((c) => c.status === "pass"), true);
});

test("evaluateTradeGuardPolicy returns BLOCK on wide Jupiter quote drift or active mint authority", () => {
  const wideQuote = evaluateTradeGuardPolicy({
    token: CLEAN_TOKEN,
    solanaRpc: CLEAN_RPC,
    quoteGuard: { ...CLEAN_QUOTE, deviationBps: 420 },
    topPool: CLEAN_POOL,
    policy: clampPolicy({ maxDeviationBps: 150 }),
  });
  assert.equal(wideQuote.verdict, "BLOCK");
  assert.ok(
    wideQuote.checks.some((c) => c.id === "jupiter_price_deviation" && c.status === "block")
  );

  const liveMint = evaluateTradeGuardPolicy({
    token: CLEAN_TOKEN,
    solanaRpc: {
      ...CLEAN_RPC,
      mintAuthority: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin",
      mintAuthorityRevoked: false,
    },
    quoteGuard: CLEAN_QUOTE,
    topPool: CLEAN_POOL,
    policy: DEFAULT_POLICY,
  });
  assert.equal(liveMint.verdict, "BLOCK");
  assert.ok(
    liveMint.checks.some((c) => c.id === "solana_mint_authority" && c.status === "block")
  );
});

test("synthesizeGroundedMemo attaches traceable tool citation IDs to every bullet", () => {
  const memo = synthesizeGroundedMemo({
    token: CLEAN_TOKEN,
    verdict: "ALLOW",
    verdictReason: "All checks passed.",
    quoteGuard: CLEAN_QUOTE,
    topPool: CLEAN_POOL,
    insights: [
      {
        title: "Jupiter Dominates Solana Perp DEX Liquidations",
        description: "Jupiter accounts for 81% of Solana perp liquidations.",
        postedAt: "2026-12-05T21:56:05Z",
        relatedCoinIds: ["jupiter-exchange-solana"],
      },
    ],
    topTraders: [],
    recentTrades: [],
    solanaRpc: CLEAN_RPC,
  });
  assert.ok(memo.length >= 4);
  for (const b of memo) {
    assert.ok(b.citations.length > 0, `Missing citation on ${b.id}`);
    assert.ok(b.citations.every((id) => /^T[1-6]$/.test(id)));
  }
});

test("evaluateScoutPools blocks homoglyph spoofs, thin pools, and live mint authorities", () => {
  const decisions = evaluateScoutPools({
    pools: [
      {
        poolAddress: "PoolSpoof1",
        poolName: "ՍЅᎠТ / ՍЅᎠТ",
        dex: "meteora",
        baseMint: "8dusxw3ypZFFQ8Cv5eSY7QqrcyN3JtyEeeQKS5y3DzFv",
        priceUsd: 0.82,
        reserveUsd: 801_000_000,
        volume24hUsd: 386_000_000,
        change24hPct: 4.4,
        createdAt: "2026-11-30T16:46:49Z",
      },
      {
        poolAddress: "PoolGood1",
        poolName: "SOL / USDC",
        dex: "orca",
        baseMint: "So11111111111111111111111111111111111111112",
        priceUsd: 62.4,
        reserveUsd: 14_450_000,
        volume24hUsd: 91_000_000,
        change24hPct: 14.7,
        createdAt: "2026-05-01T00:00:06Z",
      },
    ],
    mintAudits: {
      "8dusxw3ypZFFQ8Cv5eSY7QqrcyN3JtyEeeQKS5y3DzFv": {
        mintAuthorityRevoked: false,
        freezeAuthorityRevoked: false,
      },
      So11111111111111111111111111111111111111112: {
        mintAuthorityRevoked: true,
        freezeAuthorityRevoked: true,
      },
    },
    policy: {
      minLiquidityUsd: 250_000,
      requireMintRevoked: true,
      requireFreezeRevoked: true,
      blockSpoofTickers: true,
    },
  });

  assert.equal(decisions[0].verdict, "BLOCK");
  assert.ok(decisions[0].reasons.some((r) => r.includes("homoglyph")));
  assert.equal(decisions[1].verdict, "ALLOW");
  assert.equal(decisions[1].reasons.length, 0);
});
