import { NextResponse } from "next/server";
import { runKestrelAgent, type RunAgentRequest } from "@/lib/agent-engine";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as RunAgentRequest;
    const result = await runKestrelAgent(body);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Agent execution failed",
      },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("token") || "JUP";
    const tradeSizeSol = Number(searchParams.get("sol") || "25");
    const maxDeviationBps = Number(searchParams.get("maxBps") || "150");
    const result = await runKestrelAgent({
      token,
      policy: {
        tradeSizeSol: Number.isFinite(tradeSizeSol) ? tradeSizeSol : 25,
        maxDeviationBps: Number.isFinite(maxDeviationBps) ? maxDeviationBps : 150,
      },
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Agent run failed" },
      { status: 500 }
    );
  }
}
