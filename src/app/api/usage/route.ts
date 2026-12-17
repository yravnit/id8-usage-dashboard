import { NextResponse } from "next/server";
import { loadDashboard } from "@/lib/usage";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const service = params.get("service");
  const from = params.get("from");
  const to = params.get("to");
  const q = params.get("q");

  try {
    const data = loadDashboard({
      service: service || null,
      from: from || null,
      to: to || null,
      q: q || null,
    });
    return NextResponse.json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load usage data.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
