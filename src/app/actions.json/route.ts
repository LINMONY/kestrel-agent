import { NextResponse } from "next/server";

const ACTION_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "content-type, authorization, x-action-version, x-blockchain-ids",
  "x-action-version": "2.1.3",
  "x-blockchain-ids": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: ACTION_HEADERS });
}

export async function GET() {
  return NextResponse.json(
    {
      rules: [
        {
          pathPattern: "/api/actions/guard-swap*",
          apiPath: "/api/actions/guard-swap*",
        },
      ],
    },
    { status: 200, headers: ACTION_HEADERS }
  );
}
