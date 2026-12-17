import Dashboard from "@/components/Dashboard";
import { loadDashboard } from "@/lib/usage";

export const dynamic = "force-dynamic";

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filter = {
    service: first(params.service),
    from: first(params.from),
    to: first(params.to),
    q: first(params.q),
  };
  const data = loadDashboard(filter);
  return <Dashboard initial={data} filter={filter} />;
}
