<div align="center">

# Kestrel

**Grounded Solana AI Research and Trade Guard Agent**

Every verdict, quote check, and pool alert links back to live CoinGecko API and Solana Mainnet RPC data.

<p>
  <a href="https://kestrel-agent.vercel.app">
    <img src="https://img.shields.io/badge/Live_App-Open_Kestrel-e6b84c?style=for-the-badge&logo=vercel&logoColor=1b1d22" alt="Open Live App" />
  </a>
  <a href="https://kestrel-agent.vercel.app/api/mcp">
    <img src="https://img.shields.io/badge/MCP_Server-JSON--RPC_2.0-7aaef0?style=for-the-badge" alt="MCP Server" />
  </a>
  <a href="https://www.coingecko.com/en/api">
    <img src="https://img.shields.io/badge/Data-CoinGecko_API-8dc63f?style=for-the-badge" alt="Powered by CoinGecko API" />
  </a>
  <a href="https://solana.com">
    <img src="https://img.shields.io/badge/Network-Solana_Mainnet-14f195?style=for-the-badge&logo=solana&logoColor=1b1d22" alt="Solana Mainnet" />
  </a>
</p>

<p>
  <a href="#what-it-does">Features</a> &nbsp;|&nbsp;
  <a href="#screenshots">Screenshots</a> &nbsp;|&nbsp;
  <a href="#how-coingecko-api-is-used">CoinGecko API</a> &nbsp;|&nbsp;
  <a href="#how-solana-is-used">Solana</a> &nbsp;|&nbsp;
  <a href="#quick-start">Quick Start</a>
</p>

</div>

---

## What It Does

| Module | What it runs live |
| :--- | :--- |
| **Trade Guard** | Takes a prompt, ticker, or SPL mint address. Checks Jupiter swap execution against CoinGecko spot price in bps and returns `ALLOW`, `CAUTION`, or `BLOCK`. |
| **Citation Trail** | Logs every tool call from `T1` to `T6` with endpoint path, latency, raw JSON payload, and SHA-256 digest. Works with zero LLM keys, plus optional BYOK LLM rewrite. |
| **Pool Scout** | Scans CoinGecko Solana Megafilter and New Pools feeds. Blocks thin pools, active SPL mint authorities, and Unicode homoglyph spoof tickers automatically. |
| **MCP Server** | Exposes 4 live JSON-RPC 2.0 tools at `/api/mcp` so Claude Code, Cursor, or any MCP agent can call Kestrel guardrails directly. |

---

## Screenshots

### Trade Guard and Audit Trail
![Kestrel Trade Guard Workbench](docs/kestrel-guard.png)

### Autonomous Pool Scout
![Kestrel Autonomous Pool Scout](docs/kestrel-scout.png)

### Live MCP Server Playground
![Kestrel MCP Server](docs/kestrel-mcp.png)

---

## How CoinGecko API Is Used

All requests run on the server using `COINGECKO_API_KEY`.

| Endpoint | Role in Kestrel |
| :--- | :--- |
| `/onchain/simple/networks/solana/token_price` | Live reference spot prices, market cap, 24h volume, and 24h change |
| `/insights` | CoinGecko AI Coin Insights explaining why a token moved |
| `/onchain/networks/solana/tokens/{mint}/info` | GT Score, holder count, top-10 concentration, and honeypot check |
| `/onchain/networks/solana/tokens/{mint}/top_holders` | Top-10 holder balances and supply share |
| `/onchain/networks/solana/tokens/{mint}/top_traders` | Smart-money top wallets ranked by realized PnL with Solscan links |
| `/onchain/networks/solana/tokens/{mint}/pools` & `/trades` | Pool liquidity depth, 24h orderflow, and recent whale swaps |
| `/onchain/pools/megafilter` & `/new_pools` | Live Solana pool feeds screened by Pool Scout |
| `/coins/top_gainers_losers` & `/onchain/search/pools` | Live mover shortcuts and ticker-to-mint lookup |

Market and onchain data powered by [CoinGecko API](https://www.coingecko.com/en/api).

---

## How Solana Is Used

- **Solana Mainnet RPC `getAccountInfo`:** Reads SPL Mint accounts on Solana Mainnet to verify `mintAuthority`, `freezeAuthority`, decimals, and live slot.
- **Batched RPC `getMultipleAccounts`:** Audits up to 20 pool base mints per scan inside Autonomous Pool Scout.
- **Jupiter v1 Quote API:** Fetches live Solana DEX routes and compares execution price against CoinGecko spot price in bps.
- **Solana Actions and Blinks:** `/actions.json` and `/api/actions/guard-swap` reject blocked trades with HTTP 400 before signing.

---

## Quick Start

```bash
git clone https://github.com/LINMONY/kestrel-agent.git
cd kestrel-agent
cp .env.example .env.local
npm install
npm test
npm run dev
```

Add your keys in `.env.local` based on `.env.example`:

- `COINGECKO_API_KEY`: CoinGecko Analyst or Pro API key for server requests.
- `SOLANA_RPC_URL`: Optional custom Solana Mainnet RPC URL.

### Connect to Claude Code via MCP

```bash
claude mcp add --transport http kestrel https://kestrel-agent.vercel.app/api/mcp
```
