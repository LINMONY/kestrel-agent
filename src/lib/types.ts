export type MissionMode = "due_diligence" | "why_moved" | "trade_guard";

export type Verdict = "ALLOW" | "CAUTION" | "BLOCK";

export interface GuardrailPolicy {
  tradeSizeSol: number;
  maxDeviationBps: number;
  minLiquidityUsd: number;
  maxTop10Pct: number;
  requireMintRevoked: boolean;
  requireFreezeRevoked: boolean;
  blockSpoofTickers: boolean;
}

export const DEFAULT_POLICY: GuardrailPolicy = {
  tradeSizeSol: 25,
  maxDeviationBps: 150,
  minLiquidityUsd: 250_000,
  maxTop10Pct: 75,
  requireMintRevoked: true,
  requireFreezeRevoked: true,
  blockSpoofTickers: true,
};

export interface ToolTraceStep {
  id: string;
  toolName: string;
  source:
    | "CoinGecko API"
    | "Solana Mainnet RPC"
    | "Jupiter Quote API"
    | "Kestrel Policy Engine";
  endpoint: string;
  status: "ok" | "degraded" | "error";
  latencyMs: number;
  timestamp: string;
  summary: string;
  digest: string;
  evidence: Record<string, unknown>;
}

export interface PolicyRuleCheck {
  id: string;
  rule: string;
  status: "pass" | "warn" | "block";
  observed: string;
  threshold: string;
  detail: string;
  citationId: string;
}

export interface MemoBullet {
  id: string;
  section:
    | "Verdict"
    | "Catalyst"
    | "Execution"
    | "Liquidity"
    | "Smart Money"
    | "Onchain Security";
  text: string;
  citations: string[];
}

export interface CoinInsight {
  title: string;
  description: string;
  postedAt: string;
  relatedCoinIds: string[];
}

export interface SmartTrader {
  address: string;
  label: string | null;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number | null;
  avgBuyPriceUsd: number | null;
  avgSellPriceUsd: number | null;
  buyCount: number;
  sellCount: number;
  totalBuyUsd: number;
  totalSellUsd: number;
  explorerUrl: string;
}

export interface TopHolder {
  rank: number;
  address: string;
  label: string | null;
  percentage: number;
  valueUsd: number;
}

export interface PoolTrade {
  txHash: string;
  timestamp: string;
  blockNumber: number;
  kind: "buy" | "sell";
  volumeUsd: number;
  priceUsd: number;
  wallet: string;
  isAnomalous: boolean;
}

export interface PoolSummary {
  address: string;
  name: string;
  dex: string;
  reserveUsd: number;
  volume24hUsd: number;
  priceChange1hPct: number;
  priceChange6hPct: number;
  priceChange24hPct: number;
  buys24h: number;
  sells24h: number;
  uniqueTraders24h: number;
  createdAt: string | null;
}

export interface SolanaMintAudit {
  mint: string;
  slot: number | null;
  program: string;
  decimals: number;
  supplyFormatted: number | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  mintAuthorityRevoked: boolean;
  freezeAuthorityRevoked: boolean;
  verifiedOnchain: boolean;
  error?: string;
}

export interface TradeQuoteGuard {
  inputSymbol: "SOL" | "USDC";
  tradeSizeInput: number;
  solSpotUsd: number;
  notionalUsd: number;
  coingeckoRefPriceUsd: number;
  jupiterImpliedPriceUsd: number | null;
  outAmountTokens: number | null;
  priceImpactPct: number | null;
  deviationBps: number | null;
  routeCount: number;
  quoteSource: "Jupiter v1 Live Quote" | "Unavailable";
  note: string;
}

export interface TokenSnapshot {
  mint: string;
  symbol: string;
  name: string;
  coinId: string | null;
  decimals: number;
  priceUsd: number;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  change24hPct: number | null;
  gtScore: number | null;
  holderCount: number | null;
  top10Pct: number | null;
  isHoneypot: string | null;
  spoofWarning: string | null;
}

export interface AgentRunResult {
  runId: string;
  generatedAt: string;
  mode: MissionMode;
  missionInput: string;
  token: TokenSnapshot;
  verdict: Verdict;
  verdictScore: number;
  verdictHeadline: string;
  verdictReason: string;
  policy: GuardrailPolicy;
  checks: PolicyRuleCheck[];
  quoteGuard: TradeQuoteGuard;
  insights: CoinInsight[];
  topTraders: SmartTrader[];
  topHolders: TopHolder[];
  recentTrades: PoolTrade[];
  topPool: PoolSummary | null;
  solanaRpc: SolanaMintAudit;
  memo: MemoBullet[];
  synthesisEngine: "Deterministic Grounded Engine" | "BYOK LLM (Citation-Locked)";
  trace: ToolTraceStep[];
  solanaActionUrl: string;
}

export interface ScoutPoolDecision {
  poolAddress: string;
  poolName: string;
  dex: string;
  baseMint: string;
  priceUsd: number;
  reserveUsd: number;
  volume24hUsd: number;
  change24hPct: number;
  createdAt: string | null;
  mintAuthorityRevoked: boolean | null;
  freezeAuthorityRevoked: boolean | null;
  spoofWarning: string | null;
  verdict: "ALLOW" | "BLOCK";
  reasons: string[];
}

export interface ScoutReport {
  scannedAt: string;
  feed: "megafilter" | "new_pools";
  solanaSlot: number | null;
  policy: Pick<
    GuardrailPolicy,
    "minLiquidityUsd" | "requireMintRevoked" | "requireFreezeRevoked" | "blockSpoofTickers"
  >;
  totalScanned: number;
  allowedCount: number;
  blockedCount: number;
  items: ScoutPoolDecision[];
  digest: string;
}

export interface LiveMover {
  coinId: string;
  symbol: string;
  name: string;
  priceUsd: number;
  change24hPct: number;
  mint: string | null;
}
