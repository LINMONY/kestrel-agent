import type { SolanaMintAudit, TradeQuoteGuard } from "./types";

export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const DEFAULT_SOLANA_RPC = "https://api.mainnet-beta.solana.com";
const JUPITER_QUOTE_URL = "https://lite-api.jup.ag/swap/v1/quote";

export function getSolanaRpcUrl(): string {
  return process.env.SOLANA_RPC_URL?.trim() || DEFAULT_SOLANA_RPC;
}

export function isValidSolanaAddress(value: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value.trim());
}

/**
 * Detects non-ASCII Unicode homoglyph spoofing commonly used to imitate
 * USDT, USDC, SOL, or BTC in fake high-liquidity Solana pools.
 */
export function detectTickerSpoof(symbol: string, name?: string): string | null {
  const combined = `${symbol} ${name ?? ""}`;
  // Non-ASCII characters outside basic Latin punctuation
  if (/[^\x20-\x7E]/.test(symbol)) {
    return `Non-ASCII / Unicode homoglyph detected in ticker "${symbol}" — possible lookalike spoof.`;
  }
  // Mixed Cyrillic / Greek / Armenian / Cherokee letters anywhere in pool/token name
  if (/[\u0370-\u058F\u13A0-\u13FF\u0400-\u04FF]/.test(combined)) {
    return `Mixed-script lookalike characters detected in "${name ?? symbol}".`;
  }
  return null;
}

interface ParsedMintAccount {
  data?: {
    program?: string;
    parsed?: {
      type?: string;
      info?: {
        decimals?: number;
        supply?: string;
        mintAuthority?: string | null;
        freezeAuthority?: string | null;
        isInitialized?: boolean;
      };
    };
  };
}

export async function inspectSolanaMint(mint: string): Promise<SolanaMintAudit> {
  if (mint === SOL_MINT) {
    // Native wrapped SOL mint is governed by the SPL Token Program with no mint/freeze authority risk.
    const slot = await fetchSolanaSlot();
    return {
      mint,
      slot,
      program: "spl-token (native wrapped SOL)",
      decimals: 9,
      supplyFormatted: null,
      mintAuthority: null,
      freezeAuthority: null,
      mintAuthorityRevoked: true,
      freezeAuthorityRevoked: true,
      verifiedOnchain: slot !== null,
    };
  }

  try {
    const res = await fetch(getSolanaRpcUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getAccountInfo",
        params: [mint, { encoding: "jsonParsed", commitment: "confirmed" }],
      }),
      signal: AbortSignal.timeout(9000),
      cache: "no-store",
    });

    if (!res.ok) {
      throw new Error(`RPC HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      result?: { context?: { slot?: number }; value?: ParsedMintAccount | null };
      error?: { message?: string };
    };

    if (json.error) {
      throw new Error(json.error.message ?? "RPC error");
    }

    const slot = json.result?.context?.slot ?? null;
    const value = json.result?.value;
    const info = value?.data?.parsed?.info;

    if (!info) {
      return {
        mint,
        slot,
        program: value?.data?.program ?? "unknown",
        decimals: 6,
        supplyFormatted: null,
        mintAuthority: null,
        freezeAuthority: null,
        mintAuthorityRevoked: false,
        freezeAuthorityRevoked: false,
        verifiedOnchain: false,
        error: "Account is not a parsed SPL Mint on Solana Mainnet.",
      };
    }

    const decimals = typeof info.decimals === "number" ? info.decimals : 6;
    const supplyRaw = info.supply ? Number(info.supply) : NaN;
    const supplyFormatted = Number.isFinite(supplyRaw)
      ? supplyRaw / Math.pow(10, decimals)
      : null;

    const mintAuthority = info.mintAuthority ?? null;
    const freezeAuthority = info.freezeAuthority ?? null;

    return {
      mint,
      slot,
      program: value?.data?.program ?? "spl-token",
      decimals,
      supplyFormatted,
      mintAuthority,
      freezeAuthority,
      mintAuthorityRevoked: mintAuthority === null,
      freezeAuthorityRevoked: freezeAuthority === null,
      verifiedOnchain: true,
    };
  } catch (err) {
    return {
      mint,
      slot: null,
      program: "unavailable",
      decimals: 6,
      supplyFormatted: null,
      mintAuthority: null,
      freezeAuthority: null,
      mintAuthorityRevoked: false,
      freezeAuthorityRevoked: false,
      verifiedOnchain: false,
      error: err instanceof Error ? err.message : "Solana RPC lookup failed",
    };
  }
}

export async function inspectSolanaMintsBatch(
  mints: string[]
): Promise<{
  slot: number | null;
  byMint: Record<
    string,
    { mintAuthorityRevoked: boolean | null; freezeAuthorityRevoked: boolean | null }
  >;
}> {
  const unique = Array.from(new Set(mints.filter(isValidSolanaAddress))).slice(0, 20);
  const byMint: Record<
    string,
    { mintAuthorityRevoked: boolean | null; freezeAuthorityRevoked: boolean | null }
  > = {};

  if (unique.length === 0) {
    return { slot: null, byMint };
  }

  try {
    const res = await fetch(getSolanaRpcUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getMultipleAccounts",
        params: [unique, { encoding: "jsonParsed", commitment: "confirmed" }],
      }),
      signal: AbortSignal.timeout(9000),
      cache: "no-store",
    });

    if (!res.ok) {
      return { slot: null, byMint };
    }

    const json = (await res.json()) as {
      result?: { context?: { slot?: number }; value?: (ParsedMintAccount | null)[] };
    };

    const slot = json.result?.context?.slot ?? null;
    const values = json.result?.value ?? [];

    unique.forEach((mint, idx) => {
      if (mint === SOL_MINT) {
        byMint[mint] = { mintAuthorityRevoked: true, freezeAuthorityRevoked: true };
        return;
      }
      const info = values[idx]?.data?.parsed?.info;
      if (!info) {
        byMint[mint] = { mintAuthorityRevoked: null, freezeAuthorityRevoked: null };
        return;
      }
      byMint[mint] = {
        mintAuthorityRevoked: (info.mintAuthority ?? null) === null,
        freezeAuthorityRevoked: (info.freezeAuthority ?? null) === null,
      };
    });

    return { slot, byMint };
  } catch {
    return { slot: null, byMint };
  }
}

export async function fetchSolanaSlot(): Promise<number | null> {
  try {
    const res = await fetch(getSolanaRpcUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [] }),
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: number };
    return typeof json.result === "number" ? json.result : null;
  } catch {
    return null;
  }
}

/**
 * Fetches a live Jupiter v1 swap quote on Solana and compares its implied execution
 * price against CoinGecko's live market reference price in basis points (bps).
 */
export async function fetchJupiterTradeGuard(params: {
  outputMint: string;
  outputDecimals: number;
  tradeSizeSol: number;
  solSpotUsd: number;
  coingeckoRefPriceUsd: number;
}): Promise<{ guard: TradeQuoteGuard; raw: Record<string, unknown> }> {
  const { outputMint, outputDecimals, tradeSizeSol, solSpotUsd, coingeckoRefPriceUsd } = params;
  const isSolTarget = outputMint === SOL_MINT;
  const inputMint = isSolTarget ? USDC_MINT : SOL_MINT;
  const inputSymbol: "SOL" | "USDC" = isSolTarget ? "USDC" : "SOL";
  const notionalUsd = tradeSizeSol * solSpotUsd;
  const tradeSizeInput = isSolTarget ? Math.round(notionalUsd * 100) / 100 : tradeSizeSol;
  const rawAmount = isSolTarget
    ? Math.max(1_000_000, Math.round(notionalUsd * 1_000_000))
    : Math.max(10_000_000, Math.round(tradeSizeSol * 1_000_000_000));

  try {
    const url = `${JUPITER_QUOTE_URL}?inputMint=${inputMint}&outputMint=${outputMint}&amount=${rawAmount}&slippageBps=50`;
    const res = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(9000),
      cache: "no-store",
    });

    if (!res.ok) {
      throw new Error(`Jupiter HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      inAmount?: string;
      outAmount?: string;
      priceImpactPct?: string;
      routePlan?: unknown[];
      error?: string;
    };

    if (!data.outAmount) {
      throw new Error(data.error ?? "No route returned by Jupiter");
    }

    const outAmountTokens = Number(data.outAmount) / Math.pow(10, outputDecimals);
    const jupiterImpliedPriceUsd =
      outAmountTokens > 0 && notionalUsd > 0 ? notionalUsd / outAmountTokens : null;

    const deviationBps =
      jupiterImpliedPriceUsd !== null && coingeckoRefPriceUsd > 0
        ? ((jupiterImpliedPriceUsd - coingeckoRefPriceUsd) / coingeckoRefPriceUsd) * 10_000
        : null;

    const priceImpactPct =
      data.priceImpactPct !== undefined ? Number(data.priceImpactPct) * 100 : null;

    return {
      guard: {
        inputSymbol,
        tradeSizeInput,
        solSpotUsd,
        notionalUsd,
        coingeckoRefPriceUsd,
        jupiterImpliedPriceUsd,
        outAmountTokens,
        priceImpactPct: Number.isFinite(priceImpactPct) ? priceImpactPct : null,
        deviationBps: Number.isFinite(deviationBps) ? deviationBps : null,
        routeCount: Array.isArray(data.routePlan) ? data.routePlan.length : 1,
        quoteSource: "Jupiter v1 Live Quote",
        note:
          deviationBps !== null && Math.abs(deviationBps) > 150
            ? "Execution quote diverges sharply from CoinGecko reference price."
            : "Live Solana DEX execution quote tracks CoinGecko reference price.",
      },
      raw: {
        inputMint,
        outputMint,
        inAmount: data.inAmount,
        outAmount: data.outAmount,
        priceImpactPct: data.priceImpactPct,
        routeHops: Array.isArray(data.routePlan) ? data.routePlan.length : 0,
        impliedPriceUsd: jupiterImpliedPriceUsd,
        coingeckoRefPriceUsd,
        deviationBps: deviationBps !== null ? Math.round(deviationBps) : null,
      },
    };
  } catch (err) {
    return {
      guard: {
        inputSymbol,
        tradeSizeInput,
        solSpotUsd,
        notionalUsd,
        coingeckoRefPriceUsd,
        jupiterImpliedPriceUsd: null,
        outAmountTokens: null,
        priceImpactPct: null,
        deviationBps: null,
        routeCount: 0,
        quoteSource: "Unavailable",
        note:
          err instanceof Error
            ? `Jupiter quote unavailable (${err.message}); guardrail fell back to pool liquidity checks.`
            : "Jupiter quote unavailable for this route.",
      },
      raw: {
        error: err instanceof Error ? err.message : "Quote failed",
        inputMint,
        outputMint,
      },
    };
  }
}
