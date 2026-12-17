import { readFileSync } from "node:fs";
import { join } from "node:path";

export type UsageRow = {
  date: string;
  service: string;
  region: string;
  requests: number;
  errors: number;
  p95Ms: number | null;
  costUsd: number;
};

export type QualityIssue =
  | { type: "duplicate-removed"; date: string; service: string }
  | { type: "reattributed"; date: string; from: string; to: string }
  | { type: "unattributed-row"; date: string; service: string }
  | { type: "missing-p95"; date: string; service: string }
  | { type: "negative-cost"; date: string; service: string; region: string; amount: number }
  | { type: "non-positive-p95"; date: string; service: string; region: string; amount: number }
  | { type: "name-normalised"; date: string; from: string; to: string };

export type PeriodSummary = {
  days: number;
  requests: number;
  errors: number;
  cost: number;
  errorRate: number;
  p95Median: number | null;
};

export type DayPoint = { date: string; value: number | null };

export type DeltaBasis = "prior-period" | "split-half" | "none";

export type PeriodDelta = {
  errorRate: number | null;
  p95Median: number | null;
  spend: number | null;
  priorDays: number;
  basis: DeltaBasis;
};

export type Insight =
  | {
      kind: "degrading";
      service: string;
      region: string;
      errorRateNow: number;
      errorRateBefore: number;
      p95Now: number;
      p95Before: number;
      since: string;
      worseDays: number;
    }
  | { kind: "none" };

export type ServiceSummary = {
  service: string;
  region: string;
  days: number;
  requests: number;
  errors: number;
  cost: number;
  errorRate: number;
  p95Median: number | null;
  status: "degrading" | "steady";
  insight: Insight;
};

export type DashboardData = {
  meta: {
    dateFrom: string;
    dateTo: string;
    services: string[];
    regions: { service: string; region: string }[];
    totalDays: number;
    rawRows: number;
    cleanRows: number;
  };
  quality: QualityIssue[];
  summary: PeriodSummary & { delta: PeriodDelta };
  trend: { date: string; errorRate: number | null; p95: number | null; cost: number }[];
  insights: Insight[];
  services: ServiceSummary[];
  rows: UsageRow[];
};

type RawRow = {
  date?: unknown;
  service?: unknown;
  region?: unknown;
  requests?: unknown;
  errors?: unknown;
  p95_ms?: unknown;
  cost_usd?: unknown;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

function profileDistance(row: UsageRow, profile: { medianRequests: number; medianP95: number; medianCost: number }): number {
  const rel = (value: number, reference: number) => (value - reference) / Math.max(1, Math.abs(reference));
  return (
    Math.abs(rel(row.requests, profile.medianRequests)) +
    (row.p95Ms !== null ? Math.abs(rel(row.p95Ms, profile.medianP95)) : 0) +
    Math.abs(rel(row.costUsd, profile.medianCost))
  );
}

/** Clean raw JSON rows into the dashboard-ready rows. Pure: safe to unit test. */
export function cleanRows(raw: unknown): { rows: UsageRow[]; issues: QualityIssue[]; rawCount: number } {
  if (!Array.isArray(raw)) throw new Error("Expected the usage file to be a JSON array.");

  const issues: QualityIssue[] = [];
  const seen = new Set<string>();

  const rows: UsageRow[] = [];
  for (const item of raw as RawRow[]) {
    const fingerprint = JSON.stringify(item);
    if (seen.has(fingerprint)) {
      issues.push({
        type: "duplicate-removed",
        date: typeof item.date === "string" ? item.date : "",
        service: typeof item.service === "string" ? item.service : "",
      });
      continue;
    }
    seen.add(fingerprint);

    const requests = finiteNumber(item.requests);
    const errors = finiteNumber(item.errors);
    const cost = finiteNumber(item.cost_usd);
    if (typeof item.date !== "string" || !DATE_RE.test(item.date) || typeof item.service !== "string" || requests === null || errors === null || cost === null) {
      continue;
    }
    const p95 = finiteNumber(item.p95_ms);
    rows.push({
      date: item.date,
      service: item.service.trim(),
      region: typeof item.region === "string" ? item.region : "",
      requests,
      errors,
      p95Ms: p95 !== null && p95 > 0 ? p95 : null,
      costUsd: cost,
    });
  }

  const names = [...new Set(rows.map((r) => r.service.toLowerCase()))].filter(Boolean);
  for (const row of rows) {
    const normalized = row.service.trim().replace(/\s+/g, " ").toLowerCase();
    if (row.service !== normalized) issues.push({ type: "name-normalised", date: row.date, from: row.service, to: normalized });
    row.service = normalized;
  }

  const claimed = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    const key = `${row.date}|${row.service}`;
    if (!claimed.has(key)) {
      claimed.add(key);
      continue;
    }
    // Collision: this (date, service) is already taken. The extra row belongs
    // to whichever known service is missing on that date and whose median
    // profile it matches. Resolve by scanning the whole dataset.
    const present = new Set(rows.filter((r) => r.date === row.date).map((r) => r.service));
    const missing = names.filter((n) => !present.has(n));
    if (missing.length === 0) continue;
    const distances = missing
      .map((n) => {
        const mine = rows.filter((r) => r.service === n);
        const profile = {
          medianRequests: median(mine.map((r) => r.requests)) ?? 0,
          medianP95: median(mine.flatMap((r) => (r.p95Ms === null ? [] : [r.p95Ms]))) ?? 0,
          medianCost: median(mine.map((r) => r.costUsd)) ?? 0,
        };
        return { service: n, dist: profileDistance(row, profile) };
      })
      .sort((a, b) => a.dist - b.dist);
    if (distances[0] && distances[0].dist < 0.5) {
      issues.push({ type: "reattributed", date: row.date, from: row.service, to: distances[0].service });
      row.service = distances[0].service;
      claimed.add(`${row.date}|${distances[0].service}`);
    } else {
      issues.push({ type: "unattributed-row", date: row.date, service: row.service });
    }
  }

  for (const row of rows) {
    if (row.p95Ms === null) issues.push({ type: "missing-p95", date: row.date, service: row.service });
    if (row.costUsd < 0) issues.push({ type: "negative-cost", date: row.date, service: row.service, region: row.region, amount: row.costUsd });
  }

  const finalSeen = new Set<string>();
  const cleaned = rows.filter((r) => {
    const key = `${r.date}|${r.service}`;
    if (finalSeen.has(key)) return false;
    finalSeen.add(key);
    return true;
  });

  return { rows: cleaned, issues, rawCount: raw.length };
}

export function summarize(rows: UsageRow[]): PeriodSummary {
  const requests = rows.reduce((sum, r) => sum + r.requests, 0);
  const errors = rows.reduce((sum, r) => sum + r.errors, 0);
  return {
    days: new Set(rows.map((r) => r.date)).size,
    requests,
    errors,
    cost: rows.reduce((sum, r) => sum + r.costUsd, 0),
    errorRate: requests > 0 ? errors / requests : 0,
    p95Median: median(rows.flatMap((r) => (r.p95Ms === null ? [] : [r.p95Ms]))),
  };
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function deltaOf(before: PeriodSummary, now: PeriodSummary) {
  const rel = (n: number, b: number) => (b === 0 ? null : n / b - 1);
  return {
    // Percentage-point change: an absolute difference of rates, not a ratio.
    errorRate: before.requests > 0 && now.requests > 0 ? now.errorRate - before.errorRate : null,
    p95Median: now.p95Median !== null && before.p95Median ? rel(now.p95Median, before.p95Median) : null,
    spend: before.cost !== 0 ? rel(now.cost, before.cost) : null,
  };
}

function periodDelta(rows: UsageRow[], from: string, to: string): PeriodDelta {
  const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000 + 1;
  if (span <= 0) return { errorRate: null, p95Median: null, spend: null, priorDays: 0, basis: "none" };
  const priorTo = addDays(from, -1);
  const priorFrom = addDays(priorTo, -(span - 1));
  const priorRows = rows.filter((r) => r.date >= priorFrom && r.date <= priorTo);
  const prior = summarize(priorRows);
  const current = summarize(rows.filter((r) => r.date >= from && r.date <= to));
  if (prior.days > 0) return { ...deltaOf(prior, current), priorDays: span, basis: "prior-period" };
  // No preceding period (e.g. the full 30-day landing view): fall back to
  // comparing the second half of the selected period with the first half so
  // the landing view still shows a direction, like a stock ticker.
  const dates = [...new Set(rows.filter((r) => r.date >= from && r.date <= to).map((r) => r.date))].sort();
  if (dates.length >= 2) {
    const mid = dates[Math.floor(dates.length / 2)]!;
    const first = summarize(rows.filter((r) => r.date >= from && r.date < mid));
    const second = summarize(rows.filter((r) => r.date >= mid && r.date <= to));
    if (first.days > 0) return { ...deltaOf(first, second), priorDays: Math.floor(span / 2), basis: "split-half" };
  }
  return { errorRate: null, p95Median: null, spend: null, priorDays: span, basis: "none" };
}

function worseInsight(serviceRows: UsageRow[], service: string, region: string): Insight {
  const sorted = [...serviceRows].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 14) return { kind: "none" };
  const last = summarize(sorted.slice(-7));
  const before = summarize(sorted.slice(-14, -7));
  const erRatio = before.errorRate > 0 ? last.errorRate / before.errorRate : 0;
  const ppGain = last.errorRate - before.errorRate;
  const p95Ratio = last.p95Median !== null && before.p95Median ? last.p95Median / before.p95Median : 0;
  if (erRatio < 1.5 || ppGain < 0.005 || p95Ratio < 1.5 || last.p95Median === null || before.p95Median === null) {
    return { kind: "none" };
  }
  const serviceMedian = median(sorted.flatMap((r) => (r.p95Ms === null ? [] : [r.p95Ms]))) ?? 0;
  let onset = sorted[sorted.length - 1]!.date;
  let worseDays = 0;
  for (let i = sorted.length - 1; i >= 0; i--) {
    const row = sorted[i]!;
    if (row.p95Ms !== null && serviceMedian > 0 && row.p95Ms > serviceMedian * 1.25) {
      onset = row.date;
      worseDays++;
    } else break;
  }
  return {
    kind: "degrading",
    service,
    region,
    errorRateNow: last.errorRate,
    errorRateBefore: before.errorRate,
    p95Now: last.p95Median,
    p95Before: before.p95Median,
    since: onset,
    worseDays,
  };
}

export function buildDashboard(raw: unknown, filter?: { service?: string | null; from?: string | null; to?: string | null; q?: string | null }): DashboardData {
  const { rows, issues, rawCount } = cleanRows(raw);
  const services = [...new Set(rows.map((r) => r.service))].sort();
  const regions = services.map((service) => {
    const first = rows.find((r) => r.service === service);
    return { service, region: first?.region ?? "" };
  });
  const dates = [...new Set(rows.map((r) => r.date))].sort();
  const dateFrom = dates[0] ?? "";
  const dateTo = dates[dates.length - 1] ?? "";

  const serviceFilter = filter?.service?.trim().toLowerCase() || null;
  const fromFilter = filter?.from && DATE_RE.test(filter.from) ? filter.from : null;
  const toFilter = filter?.to && DATE_RE.test(filter.to) ? filter.to : null;
  const query = filter?.q?.trim().toLowerCase() || null;

  const selectedServices = query
    ? services.filter((s) => s.includes(query) || (regions.find((r) => r.service === s)?.region ?? "").includes(query))
    : null;

  const filtered = rows.filter((row) => {
    if (serviceFilter && row.service !== serviceFilter) return false;
    if (selectedServices && !selectedServices.includes(row.service)) return false;
    if (fromFilter && row.date < fromFilter) return false;
    if (toFilter && row.date > toFilter) return false;
    return true;
  });

  const summary = summarize(filtered);
  // Prior period uses the same service/search filter; only the date window moves.
  const scopedRows = rows.filter((row) => {
    if (serviceFilter && row.service !== serviceFilter) return false;
    if (selectedServices && !selectedServices.includes(row.service)) return false;
    return true;
  });
  const prior = periodDelta(scopedRows, fromFilter ?? dateFrom, toFilter ?? dateTo);

  const serviceSummaries: ServiceSummary[] = services
    .filter((s) => !serviceFilter || s === serviceFilter)
    .filter((s) => !selectedServices || selectedServices.includes(s))
    .map((service) => {
      const own = filtered.filter((r) => r.service === service);
      const all = rows.filter((r) => r.service === service);
      const region = regions.find((r) => r.service === service)?.region ?? "";
      // Degradation is a dataset-level judgement (latest 7 days of data), but a
      // service with no rows in the selected window never gets a badge.
      const insight = own.length > 0 ? worseInsight(all, service, region) : ({ kind: "none" } as Insight);
      const s = summarize(own);
      return {
        service,
        region,
        days: s.days,
        requests: s.requests,
        errors: s.errors,
        cost: s.cost,
        errorRate: s.errorRate,
        p95Median: s.p95Median,
        status: insight.kind === "degrading" ? ("degrading" as const) : ("steady" as const),
        insight,
      };
    })
    .sort((a, b) => (a.status === "degrading" ? 0 : 1) - (b.status === "degrading" ? 0 : 1) || b.errorRate - a.errorRate);

  const insights = serviceSummaries.flatMap((s) => (s.insight.kind === "degrading" ? [s.insight] : []));

  // Daily series for the scoped set, for hero/KPI charts (null p95 stays null).
  const trendDates = [...new Set(filtered.map((r) => r.date))].sort();
  const trend = trendDates.map((date) => {
    const day = filtered.filter((r) => r.date === date);
    const s = summarize(day);
    return { date, errorRate: day.length ? s.errorRate : null, p95: s.p95Median, cost: s.cost };
  });

  return {
    meta: {
      dateFrom,
      dateTo,
      services,
      regions,
      totalDays: dates.length,
      rawRows: rawCount,
      cleanRows: rows.length,
    },
    quality: issues,
    summary: { ...summary, delta: prior },
    trend,
    insights,
    services: serviceSummaries,
    rows: filtered,
  };
}

let cache: DashboardData | null = null;

export function loadDashboard(filter?: Parameters<typeof buildDashboard>[1]): DashboardData {
  if (!cache) {
    const file = join(process.cwd(), "data", "service-usage.json");
    cache = buildDashboard(JSON.parse(readFileSync(file, "utf8")));
  }
  if (!filter) return cache;
  const raw = JSON.parse(readFileSync(join(process.cwd(), "data", "service-usage.json"), "utf8")) as unknown;
  return buildDashboard(raw, filter);
}
