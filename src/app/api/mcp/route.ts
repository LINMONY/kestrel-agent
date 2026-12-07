import { NextResponse } from "next/server";
import { runAutonomousPoolScout, runKestrelAgent } from "@/lib/agent-engine";

export const dynamic = "force-dynamic";

const MCP_TOOLS = [
  {
    name: "kestrel_trade_price_guard",
    description:
      "Compare a live Jupiter Solana swap quote against CoinGecko reference price, verify SPL mint & freeze authority on Solana Mainnet RPC, and return an ALLOW, CAUTION, or BLOCK decision with SHA-256 tool receipts.",
    inputSchema: {
      type: "object",
      properties: {
        token: {
          type: "string",
          description: "Solana token ticker (e.g. JUP, BONK, RAY) or Base58 SPL mint address",
        },
        tradeSizeSol: {
          type: "number",
          description: "Planned swap size in SOL (default 25)",
        },
        maxDeviationBps: {
          type: "number",
          description: "Maximum allowed deviation in bps between Jupiter quote and CoinGecko spot (default 150)",
        },
      },
      required: ["token"],
    },
  },
  {
    name: "kestrel_token_due_diligence",
    description:
      "Generate a citation-locked Solana token due-diligence memo combining CoinGecko AI Insights, top-10 holder concentration, smart-money top trader realized PnL, pool depth, and Solana Mainnet RPC authority checks.",
    inputSchema: {
      type: "object",
      properties: {
        token: {
          type: "string",
          description: "Solana ticker or SPL mint address",
        },
      },
      required: ["token"],
    },
  },
  {
    name: "kestrel_why_did_it_move",
    description:
      "Explain why a Solana token moved by combining CoinGecko AI Coin Insights, 1h/6h/24h DEX pool orderflow, whale trades, and top trader realized profit.",
    inputSchema: {
      type: "object",
      properties: {
        token: {
          type: "string",
          description: "Solana ticker or SPL mint address",
        },
      },
      required: ["token"],
    },
  },
  {
    name: "kestrel_scout_solana_pools",
    description:
      "Autonomously screen live CoinGecko Solana megafilter or new_pools against liquidity, Unicode homoglyph spoof, and Solana Mainnet RPC mint/freeze authority policies.",
    inputSchema: {
      type: "object",
      properties: {
        feed: {
          type: "string",
          enum: ["megafilter", "new_pools"],
          description: "CoinGecko onchain Solana feed to screen",
        },
        minLiquidityUsd: {
          type: "number",
          description: "Minimum pool reserve in USD (default 250000)",
        },
      },
    },
  },
];

function corsHeaders() {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, accept, mcp-session-id",
  };
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

export async function GET() {
  return NextResponse.json(
    {
      name: "kestrel-solana-agent-mcp",
      version: "1.0.0",
      protocol: "MCP JSON-RPC 2.0 over Streamable HTTP",
      tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
      attribution: "Data powered by CoinGecko API + Solana Mainnet RPC + Jupiter Quote API",
    },
    { status: 200, headers: corsHeaders() }
  );
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export async function POST(request: Request) {
  let id: string | number | null = null;
  try {
    const body = (await request.json()) as JsonRpcRequest;
    id = body.id ?? null;
    const method = body.method ?? "";

    if (method === "initialize") {
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2024-11-05",
            capabilities: { tools: {} },
            serverInfo: {
              name: "kestrel-solana-agent",
              version: "1.0.0",
            },
          },
        },
        { status: 200, headers: corsHeaders() }
      );
    }

    if (method === "notifications/initialized" || method === "ping") {
      return NextResponse.json(
        { jsonrpc: "2.0", id, result: {} },
        { status: 200, headers: corsHeaders() }
      );
    }

    if (method === "tools/list") {
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id,
          result: { tools: MCP_TOOLS },
        },
        { status: 200, headers: corsHeaders() }
      );
    }

    if (method === "tools/call") {
      const toolName = String(body.params?.name ?? "");
      const args = (body.params?.arguments ?? {}) as Record<string, unknown>;

      if (toolName === "kestrel_scout_solana_pools") {
        const feed = args.feed === "new_pools" ? "new_pools" : "megafilter";
        const minLiquidityUsd =
          typeof args.minLiquidityUsd === "number" ? args.minLiquidityUsd : 250_000;
        const report = await runAutonomousPoolScout(feed, { minLiquidityUsd });
        return NextResponse.json(
          {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify(report, null, 2) }],
              structuredContent: report,
            },
          },
          { status: 200, headers: corsHeaders() }
        );
      }

      if (
        toolName === "kestrel_trade_price_guard" ||
        toolName === "kestrel_token_due_diligence" ||
        toolName === "kestrel_why_did_it_move"
      ) {
        const token = String(args.token || "JUP");
        const mode =
          toolName === "kestrel_why_did_it_move"
            ? "why_moved"
            : toolName === "kestrel_token_due_diligence"
              ? "due_diligence"
              : "trade_guard";
        const result = await runKestrelAgent({
          token,
          mode,
          policy: {
            tradeSizeSol:
              typeof args.tradeSizeSol === "number" ? args.tradeSizeSol : 25,
            maxDeviationBps:
              typeof args.maxDeviationBps === "number" ? args.maxDeviationBps : 150,
          },
        });
        const compactSummary = {
          runId: result.runId,
          verdict: result.verdict,
          verdictScore: result.verdictScore,
          verdictHeadline: result.verdictHeadline,
          verdictReason: result.verdictReason,
          token: result.token,
          quoteGuard: result.quoteGuard,
          solanaRpc: result.solanaRpc,
          checks: result.checks,
          memo: result.memo,
          insights: result.insights.slice(0, 2),
          traceDigests: result.trace.map((t) => ({
            id: t.id,
            tool: t.toolName,
            latencyMs: t.latencyMs,
            digest: t.digest,
          })),
        };
        return NextResponse.json(
          {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify(compactSummary, null, 2) }],
              structuredContent: compactSummary,
            },
          },
          { status: 200, headers: corsHeaders() }
        );
      }

      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Unknown MCP tool: ${toolName}` },
        },
        { status: 400, headers: corsHeaders() }
      );
    }

    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Unsupported MCP method: ${method}` },
      },
      { status: 400, headers: corsHeaders() }
    );
  } catch (err) {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id,
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : "Internal MCP error",
        },
      },
      { status: 500, headers: corsHeaders() }
    );
  }
}
