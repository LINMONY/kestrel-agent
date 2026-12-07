import type {
  CoinInsight,
  LiveMover,
  PoolSummary,
  PoolTrade,
  SmartTrader,
  TopHolder,
} from "./types";
import { SOL_MINT, isValidSolanaAddress } from "./solana";

const PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const PUBLIC_BASE = "https://api.coingecko.com/api/v3";

export interface KnownSolanaToken {
  symbol: string;
  name: string;
  mint: string;
  coinId: string;
}

export const KNOWN_SOLANA_TOKENS: KnownSolanaToken[] = [
  {
    symbol: "JUP",
    name: "Jupiter",
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    coinId: "jupiter-exchange-solana",
  },
  {
    symbol: "BONK",
    name: "Bonk",
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    coinId: "bonk",
  },
  {
    symbol: "RAY",
    name: "Raydium",
    mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R",
    coinId: "raydium",
  },
  {
    symbol: "WIF",
    name: "dogwifhat",
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    coinId: "dogwifcoin",
  },
  {
    symbol: "JTO",
    name: "Jito",
    mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL",
    coinId: "jito-governance-token",
  },
  {
    symbol: "PYTH",
    name: "Pyth Network",
    mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3",
    coinId: "pyth-network",
  },
  {
    symbol: "PENGU",
    name: "Pudgy Penguins",
    mint: "2zMMhcVQEXDtdE4vsFS7S7D5oUodfJHE8vd1gnBouauv",
    coinId: "pudgy-penguins",
  },
  {
    symbol: "POPCAT",
    name: "Popcat",
    mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr",
    coinId: "popcat",
  },
  {
    symbol: "FARTCOIN",
    name: "Fartcoin",
    mint: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump",
    coinId: "fartcoin",
  },
  {
    symbol: "ORCA",
    name: "Orca",
    mint: "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE",
    coinId: "orca",
  },
  {
    symbol: "DRIFT",
    name: "Drift Protocol",
    mint: "DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7",
    coinId: "drift-protocol",
  },
  {
    symbol: "KMNO",
    name: "Kamino",
    mint: "KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS",
    coinId: "kamino",
  },
  {
    symbol: "SOL",
    name: "Solana",
    mint: SOL_MINT,
    coinId: "solana",
  },
];

function getApiKey(): string {
  return process.env.COINGECKO_API_KEY?.trim() ?? "";
}

export async function cgFetch<T>(path: string, timeoutMs = 10_000): Promise<T> {
  const key = getApiKey();
  const base = key ? PRO_BASE : PUBLIC_BASE;
  const headers: Record<string, string> = { accept: "application/json" };
  if (key) {
    headers["x-cg-pro-api-key"] = key;
  }

  const res = await fetch(`${base}${path}`, {
    headers,
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`CoinGecko ${res.status} on ${path.split("?")[0]}`);
  }
  return (await res.json()) as T;
}

export function extractMintFromRelationshipId(relId: string | undefined): string | null {
  if (!relId) return null;
  if (relId.startsWith("solana_")) {
    const candidate = relId.slice("solana_".length);
    return isValidSolanaAddress(candidate) ? candidate : null;
  }
  return isValidSolanaAddress(relId) ? relId : null;
}

export async function resolveSolanaTarget(query: string): Promise<{
  mint: string;
  symbol: string;
  name: string;
  coinId: string | null;
}> {
  const trimmed = query.trim();

  if (isValidSolanaAddress(trimmed)) {
    const known = KNOWN_SOLANA_TOKENS.find((t) => t.mint === trimmed);
    if (known) return known;
    return { mint: trimmed, symbol: "SPL", name: trimmed.slice(0, 8), coinId: null };
  }

  const upper = trimmed.toUpperCase().replace(/^\$/, "");
  const exactKnown = KNOWN_SOLANA_TOKENS.find(
    (t) => t.symbol.toUpperCase() === upper || t.name.toUpperCase() === upper
  );
  if (exactKnown) return exactKnown;

  // Fallback: live CoinGecko Solana pool search
  try {
    const searchRes = await cgFetch<{
      data?: Array<{
        attributes?: { name?: string };
        relationships?: { base_token?: { data?: { id?: string } } };
      }>;
    }>(`/onchain/search/pools?query=${encodeURIComponent(trimmed)}&network=solana&page=1`);

    const first = searchRes.data?.[0];
    const mint = extractMintFromRelationshipId(first?.relationships?.base_token?.data?.id);
    if (mint) {
      const sym = (first?.attributes?.name ?? trimmed).split("/")[0]?.trim() || upper;
      return { mint, symbol: sym, name: sym, coinId: null };
    }
  } catch {
    // Fall through to JUP default if search fails
  }

  return KNOWN_SOLANA_TOKENS[0];
}

export async function fetchTokenSimplePrices(mints: string[]): Promise<{
  prices: Record<string, number>;
  marketCaps: Record<string, number>;
  volumes24h: Record<string, number>;
  changes24h: Record<string, number>;
}> {
  const unique = Array.from(new Set(mints));
  const data = await cgFetch<{
    data?: {
      attributes?: {
        token_prices?: Record<string, string | null>;
        market_cap_usd?: Record<string, string | null>;
        h24_volume_usd?: Record<string, string | null>;
        h24_price_change_percentage?: Record<string, string | null>;
      };
    };
  }>(
    `/onchain/simple/networks/solana/token_price/${unique.join(",")}?include_market_cap=true&include_24hr_vol=true&include_24hr_price_change=true`
  );

  const attrs = data.data?.attributes ?? {};
  const toNumMap = (src?: Record<string, string | null>): Record<string, number> => {
    const out: Record<string, number> = {};
    if (!src) return out;
    for (const [k, v] of Object.entries(src)) {
      const n = Number(v);
      if (Number.isFinite(n)) out[k] = n;
    }
    return out;
  };

  return {
    prices: toNumMap(attrs.token_prices),
    marketCaps: toNumMap(attrs.market_cap_usd),
    volumes24h: toNumMap(attrs.h24_volume_usd),
    changes24h: toNumMap(attrs.h24_price_change_percentage),
  };
}

export interface OnchainTokenInfoResult {
  name: string | null;
  symbol: string | null;
  coinId: string | null;
  gtScore: number | null;
  holderCount: number | null;
  top10Pct: number | null;
  isHoneypot: string | null;
}

export async function fetchOnchainTokenInfo(mint: string): Promise<OnchainTokenInfoResult> {
  const data = await cgFetch<{
    data?: {
      attributes?: {
        name?: string;
        symbol?: string;
        coingecko_coin_id?: string | null;
        gt_score?: number | null;
        is_honeypot?: string | null;
        holders?: {
          count?: number | null;
          distribution_percentage?: { top_10?: string | number | null };
        };
      };
    };
  }>(`/onchain/networks/solana/tokens/${mint}/info`);

  const attrs = data.data?.attributes;
  const top10Num = Number(attrs?.holders?.distribution_percentage?.top_10);

  return {
    name: attrs?.name ?? null,
    symbol: attrs?.symbol ?? null,
    coinId: attrs?.coingecko_coin_id ?? null,
    gtScore: typeof attrs?.gt_score === "number" ? attrs.gt_score : null,
    holderCount: typeof attrs?.holders?.count === "number" ? attrs.holders.count : null,
    top10Pct: Number.isFinite(top10Num) ? top10Num : null,
    isHoneypot: attrs?.is_honeypot ?? null,
  };
}

export async function fetchTopHolders(mint: string): Promise<TopHolder[]> {
  const data = await cgFetch<{
    data?: {
      attributes?: {
        holders?: Array<{
          rank?: number;
          address?: string;
          label?: string | null;
          percentage?: string | number;
          value?: string | number;
        }>;
      };
    };
  }>(`/onchain/networks/solana/tokens/${mint}/top_holders?holders=10`);

  const list = data.data?.attributes?.holders ?? [];
  return list.slice(0, 10).map((h, i) => ({
    rank: h.rank ?? i + 1,
    address: h.address ?? "",
    label: h.label ?? null,
    percentage: Number(h.percentage) || 0,
    valueUsd: Number(h.value) || 0,
  }));
}

export async function fetchTopTraders(mint: string): Promise<SmartTrader[]> {
  const data = await cgFetch<{
    data?: {
      attributes?: {
        traders?: Array<{
          address?: string;
          name?: string | null;
          label?: string | null;
          realized_pnl_usd?: string | number | null;
          unrealized_pnl_usd?: string | number | null;
          average_buy_price_usd?: string | number | null;
          average_sell_price_usd?: string | number | null;
          total_buy_count?: number;
          total_sell_count?: number;
          total_buy_usd?: string | number | null;
          total_sell_usd?: string | number | null;
          explorer_url?: string;
        }>;
      };
    };
  }>(
    `/onchain/networks/solana/tokens/${mint}/top_traders?traders=8&sort=realized_pnl_usd_desc&include_address_label=true`
  );

  const list = data.data?.attributes?.traders ?? [];
  return list.slice(0, 8).map((t) => {
    const addr = t.address ?? "";
    const unreal = t.unrealized_pnl_usd !== null && t.unrealized_pnl_usd !== undefined
      ? Number(t.unrealized_pnl_usd)
      : null;
    const avgBuy = t.average_buy_price_usd ? Number(t.average_buy_price_usd) : null;
    const avgSell = t.average_sell_price_usd ? Number(t.average_sell_price_usd) : null;
    return {
      address: addr,
      label: t.label ?? t.name ?? null,
      realizedPnlUsd: Number(t.realized_pnl_usd) || 0,
      unrealizedPnlUsd: unreal !== null && Number.isFinite(unreal) ? unreal : null,
      avgBuyPriceUsd: avgBuy !== null && Number.isFinite(avgBuy) ? avgBuy : null,
      avgSellPriceUsd: avgSell !== null && Number.isFinite(avgSell) ? avgSell : null,
      buyCount: Number(t.total_buy_count) || 0,
      sellCount: Number(t.total_sell_count) || 0,
      totalBuyUsd: Number(t.total_buy_usd) || 0,
      totalSellUsd: Number(t.total_sell_usd) || 0,
      explorerUrl: t.explorer_url || `https://solscan.io/account/${addr}`,
    };
  });
}

export async function fetchTokenPools(mint: string): Promise<PoolSummary[]> {
  const data = await cgFetch<{
    data?: Array<{
      attributes?: {
        address?: string;
        name?: string;
        reserve_in_usd?: string;
        volume_usd?: { h24?: string };
        price_change_percentage?: { h1?: string; h6?: string; h24?: string };
        transactions?: {
          h24?: { buys?: number; sells?: number; unique_traders?: number };
        };
        pool_created_at?: string | null;
      };
      relationships?: { dex?: { data?: { id?: string } } };
    }>;
  }>(`/onchain/networks/solana/tokens/${mint}/pools?page=1`);

  return (data.data ?? []).slice(0, 5).map((p) => {
    const a = p.attributes ?? {};
    return {
      address: a.address ?? "",
      name: a.name ?? "Pool",
      dex: p.relationships?.dex?.data?.id ?? "solana-dex",
      reserveUsd: Number(a.reserve_in_usd) || 0,
      volume24hUsd: Number(a.volume_usd?.h24) || 0,
      priceChange1hPct: Number(a.price_change_percentage?.h1) || 0,
      priceChange6hPct: Number(a.price_change_percentage?.h6) || 0,
      priceChange24hPct: Number(a.price_change_percentage?.h24) || 0,
      buys24h: Number(a.transactions?.h24?.buys) || 0,
      sells24h: Number(a.transactions?.h24?.sells) || 0,
      uniqueTraders24h: Number(a.transactions?.h24?.unique_traders) || 0,
      createdAt: a.pool_created_at ?? null,
    };
  });
}

export async function fetchPoolTrades(poolAddress: string): Promise<PoolTrade[]> {
  const data = await cgFetch<{
    data?: Array<{
      attributes?: {
        tx_hash?: string;
        block_timestamp?: string;
        block_number?: number;
        kind?: string;
        volume_in_usd?: string;
        price_from_in_usd?: string;
        price_to_in_usd?: string;
        tx_from_address?: string;
        is_anomalous?: boolean;
      };
    }>;
  }>(`/onchain/networks/solana/pools/${poolAddress}/trades?trade_volume_in_usd_greater_than=500`);

  return (data.data ?? []).slice(0, 8).map((row) => {
    const a = row.attributes ?? {};
    const kind = a.kind === "buy" ? "buy" : "sell";
    return {
      txHash: a.tx_hash ?? "",
      timestamp: a.block_timestamp ?? "",
      blockNumber: Number(a.block_number) || 0,
      kind,
      volumeUsd: Number(a.volume_in_usd) || 0,
      priceUsd: Number(kind === "buy" ? a.price_to_in_usd : a.price_from_in_usd) || 0,
      wallet: a.tx_from_address ?? "",
      isAnomalous: Boolean(a.is_anomalous),
    };
  });
}

export async function fetchCoinInsights(coinId: string | null): Promise<CoinInsight[]> {
  const path = coinId
    ? `/insights?coin_id=${encodeURIComponent(coinId)}&per_page=4`
    : `/insights?per_page=4`;

  const rows = await cgFetch<
    Array<{
      title?: string;
      description?: string;
      posted_at?: string;
      related_coin_ids?: string[];
    }>
  >(path);

  if (!Array.isArray(rows)) return [];
  return rows.slice(0, 4).map((r) => ({
    title: r.title ?? "Market update",
    description: r.description ?? "",
    postedAt: r.posted_at ?? new Date().toISOString(),
    relatedCoinIds: Array.isArray(r.related_coin_ids) ? r.related_coin_ids : [],
  }));
}

export interface RawScoutPool {
  poolAddress: string;
  poolName: string;
  dex: string;
  baseMint: string;
  priceUsd: number;
  reserveUsd: number;
  volume24hUsd: number;
  change24hPct: number;
  createdAt: string | null;
}

export async function fetchSolanaScoutFeed(
  feed: "megafilter" | "new_pools"
): Promise<RawScoutPool[]> {
  const path =
    feed === "megafilter"
      ? "/onchain/pools/megafilter?networks=solana&sort=h24_volume_usd_desc&page=1"
      : "/onchain/networks/solana/new_pools?page=1";

  const data = await cgFetch<{
    data?: Array<{
      attributes?: {
        address?: string;
        name?: string;
        base_token_price_usd?: string;
        reserve_in_usd?: string;
        volume_usd?: { h24?: string };
        price_change_percentage?: { h24?: string };
        pool_created_at?: string | null;
      };
      relationships?: {
        base_token?: { data?: { id?: string } };
        dex?: { data?: { id?: string } };
      };
    }>;
  }>(path);

  const items: RawScoutPool[] = [];
  for (const row of (data.data ?? []).slice(0, 14)) {
    const a = row.attributes ?? {};
    const baseMint = extractMintFromRelationshipId(row.relationships?.base_token?.data?.id);
    if (!baseMint || !a.address) continue;
    items.push({
      poolAddress: a.address,
      poolName: a.name ?? "Unknown / SOL",
      dex: row.relationships?.dex?.data?.id ?? "solana",
      baseMint,
      priceUsd: Number(a.base_token_price_usd) || 0,
      reserveUsd: Number(a.reserve_in_usd) || 0,
      volume24hUsd: Number(a.volume_usd?.h24) || 0,
      change24hPct: Number(a.price_change_percentage?.h24) || 0,
      createdAt: a.pool_created_at ?? null,
    });
  }
  return items;
}

export async function fetchLiveSolanaMovers(): Promise<{
  movers: LiveMover[];
  latestInsights: CoinInsight[];
}> {
  const [gainersRes, insightsRes] = await Promise.allSettled([
    cgFetch<{
      top_gainers?: Array<{
        id?: string;
        symbol?: string;
        name?: string;
        usd?: number;
        usd_24h_change?: number;
      }>;
      top_losers?: Array<{
        id?: string;
        symbol?: string;
        name?: string;
        usd?: number;
        usd_24h_change?: number;
      }>;
    }>("/coins/top_gainers_losers?vs_currency=usd&duration=24h&top_coins=300"),
    fetchCoinInsights(null),
  ]);

  const movers: LiveMover[] = [];
  const knownByCoinId = new Map(KNOWN_SOLANA_TOKENS.map((t) => [t.coinId, t]));

  if (gainersRes.status === "fulfilled") {
    const combined = [
      ...(gainersRes.value.top_gainers ?? []).slice(0, 12),
      ...(gainersRes.value.top_losers ?? []).slice(0, 6),
    ];
    for (const item of combined) {
      if (!item.id) continue;
      const known = knownByCoinId.get(item.id);
      if (known) {
        movers.push({
          coinId: item.id,
          symbol: known.symbol,
          name: known.name,
          priceUsd: Number(item.usd) || 0,
          change24hPct: Number(item.usd_24h_change) || 0,
          mint: known.mint,
        });
      }
    }
  }

  // Always include live top Solana tokens via simple price if top_gainers had few Solana matches
  if (movers.length < 6) {
    try {
      const defaults = KNOWN_SOLANA_TOKENS.slice(0, 6);
      const sp = await fetchTokenSimplePrices(defaults.map((t) => t.mint));
      for (const t of defaults) {
        if (movers.some((m) => m.symbol === t.symbol)) continue;
        movers.push({
          coinId: t.coinId,
          symbol: t.symbol,
          name: t.name,
          priceUsd: sp.prices[t.mint] ?? 0,
          change24hPct: sp.changes24h[t.mint] ?? 0,
          mint: t.mint,
        });
      }
    } catch {
      // Ignore fallback error
    }
  }

  return {
    movers: movers.slice(0, 8),
    latestInsights: insightsRes.status === "fulfilled" ? insightsRes.value : [],
  };
}
