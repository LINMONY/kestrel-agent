import { NextResponse } from "next/server";
import { runKestrelAgent } from "@/lib/agent-engine";
import { formatBps, formatUsd } from "@/lib/format";

export const dynamic = "force-dynamic";

const BLINK_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, authorization, x-action-version, x-blockchain-ids",
  "x-action-version": "2.1.3",
  "x-blockchain-ids": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: BLINK_HEADERS });
}

export async function GET(request: Request) {
  try {
    const { searchParams, origin } = new URL(request.url);
    const mint = searchParams.get("mint") || "JUP";
    const sol = Number(searchParams.get("sol") || "25");
    const maxBps = Number(searchParams.get("maxBps") || "150");

    const run = await runKestrelAgent({
      token: mint,
      mode: "trade_guard",
      policy: {
        tradeSizeSol: Number.isFinite(sol) ? sol : 25,
        maxDeviationBps: Number.isFinite(maxBps) ? maxBps : 150,
      },
    });

    const isBlocked = run.verdict === "BLOCK";
    return NextResponse.json(
      {
        type: "action",
        icon: `${origin}/favicon.ico`,
        title: `Kestrel Guard: ${run.verdict} ${run.policy.tradeSizeSol} SOL -> ${run.token.symbol}`,
        description: `${run.verdictReason} CoinGecko ref ${formatUsd(run.token.priceUsd)}, Jupiter drift ${formatBps(run.quoteGuard.deviationBps)}, Solana slot ${run.solanaRpc.slot ?? "latest"}.`,
        label: isBlocked ? "Blocked by Kestrel Policy" : `Verify ${run.policy.tradeSizeSol} SOL Swap`,
        disabled: isBlocked,
        error: isBlocked ? { message: run.verdictReason } : undefined,
        links: {
          actions: [
            {
              type: "post",
              label: isBlocked
                ? "Execution blocked by policy"
                : `Run guarded check (${run.policy.tradeSizeSol} SOL -> ${run.token.symbol})`,
              href: `${origin}/api/actions/guard-swap?mint=${encodeURIComponent(run.token.mint)}&sol=${encodeURIComponent(String(run.policy.tradeSizeSol))}&maxBps=${encodeURIComponent(String(run.policy.maxDeviationBps))}`,
            },
          ],
        },
      },
      { status: 200, headers: BLINK_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Guard action failed" },
      { status: 500, headers: BLINK_HEADERS }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const mint = searchParams.get("mint") || "JUP";
    const sol = Number(searchParams.get("sol") || "25");
    const maxBps = Number(searchParams.get("maxBps") || "150");

    const body = (await request.json().catch(() => ({}))) as { account?: string };
    const account = body.account?.trim();
    if (!account) {
      return NextResponse.json(
        { message: "Solana wallet public key (`account`) is required." },
        { status: 400, headers: BLINK_HEADERS }
      );
    }

    const run = await runKestrelAgent({
      token: mint,
      mode: "trade_guard",
      policy: {
        tradeSizeSol: Number.isFinite(sol) ? sol : 25,
        maxDeviationBps: Number.isFinite(maxBps) ? maxBps : 150,
      },
    });

    if (run.verdict === "BLOCK") {
      return NextResponse.json(
        {
          message: `Kestrel Guard BLOCKED execution: ${run.verdictReason}`,
          verdict: run.verdict,
          runId: run.runId,
        },
        { status: 400, headers: BLINK_HEADERS }
      );
    }

    return NextResponse.json(
      {
        type: "message",
        message: `Kestrel Guard ${run.verdict} (${run.verdictScore}/100) for ${account.slice(0, 6)}… — Jupiter quote ${formatBps(run.quoteGuard.deviationBps)} vs CoinGecko ${formatUsd(run.token.priceUsd)} at Solana slot ${run.solanaRpc.slot ?? "latest"}. Receipt: ${run.runId}.`,
        runId: run.runId,
        verdict: run.verdict,
        jupiterUrl: `https://jup.ag/swap/SOL-${run.token.mint}`,
      },
      { status: 200, headers: BLINK_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Action POST failed" },
      { status: 500, headers: BLINK_HEADERS }
    );
  }
}
