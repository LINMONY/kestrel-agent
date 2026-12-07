import { runKestrelAgent } from "@/lib/agent-engine";
import { fetchLiveSolanaMovers } from "@/lib/coingecko";
import { KestrelWorkbench } from "@/components/KestrelWorkbench";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [initialResult, moversData] = await Promise.all([
    runKestrelAgent({
      token: "JUP",
      mode: "trade_guard",
      policy: { tradeSizeSol: 25, maxDeviationBps: 150 },
    }),
    fetchLiveSolanaMovers().catch(() => ({ movers: [], latestInsights: [] })),
  ]);

  return (
    <KestrelWorkbench
      initialResult={initialResult}
      initialMovers={moversData.movers}
    />
  );
}
