import { NextResponse } from "next/server";
import { runAutonomousPoolScout } from "@/lib/agent-engine";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const feed = searchParams.get("feed") === "new_pools" ? "new_pools" : "megafilter";
    const minLiquidityUsd = Number(searchParams.get("minLiq") || "250000");
    const requireMintRevoked = searchParams.get("requireMint") !== "false";
    const requireFreezeRevoked = searchParams.get("requireFreeze") !== "false";
    const blockSpoofTickers = searchParams.get("blockSpoof") !== "false";

    const report = await runAutonomousPoolScout(feed, {
      minLiquidityUsd: Number.isFinite(minLiquidityUsd) ? minLiquidityUsd : 250_000,
      requireMintRevoked,
      requireFreezeRevoked,
      blockSpoofTickers,
    });
    return NextResponse.json(report, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Pool scout failed" },
      { status: 500 }
    );
  }
}
