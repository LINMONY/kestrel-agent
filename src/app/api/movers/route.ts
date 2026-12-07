import { NextResponse } from "next/server";
import { fetchLiveSolanaMovers } from "@/lib/coingecko";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await fetchLiveSolanaMovers();
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        movers: [],
        latestInsights: [],
        error: err instanceof Error ? err.message : "Movers fetch failed",
      },
      { status: 200 }
    );
  }
}
