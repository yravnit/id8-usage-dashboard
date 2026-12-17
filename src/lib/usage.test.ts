import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildDashboard, cleanRows } from "./usage.ts";

const raw = JSON.parse(readFileSync(join(process.cwd(), "data", "service-usage.json"), "utf8")) as unknown;

test("dedupe: the exact duplicate payments-api row on 2026-10-12 is removed", () => {
  const { rows, issues } = cleanRows(raw);
  assert.equal(rows.length, 241 - 1);
  assert.ok(
    issues.some((i) => i.type === "duplicate-removed" && i.date === "2026-10-12" && i.service === "payments-api"),
  );
});

test("mislabel: stray Payments-API row on 2026-10-19 is re-attributed to web-gateway", () => {
  const { rows, issues } = cleanRows(raw);
  const stray = rows.find((r) => r.date === "2026-10-19" && r.service === "web-gateway");
  assert.ok(stray, "web-gateway should have a row on 2026-10-19");
  assert.equal(stray!.requests, 588035);
  assert.ok(issues.some((i) => i.type === "reattributed" && i.date === "2026-10-19" && i.to === "web-gateway"));
  // every real service now spans all 30 days
  for (const svc of [
    "auth-api",
    "payments-api",
    "search",
    "notifications",
    "reports",
    "media-resize",
    "web-gateway",
    "ledger",
  ]) {
    assert.equal(new Set(rows.filter((r) => r.service === svc).map((r) => r.date)).size, 30, svc);
  }
});

test("null p95 rows are flagged and excluded from latency, not zeroed", () => {
  const { rows, issues } = cleanRows(raw);
  assert.ok(issues.some((i) => i.type === "missing-p95" && i.date === "2026-10-05" && i.service === "media-resize"));
  assert.ok(issues.some((i) => i.type === "missing-p95" && i.date === "2026-10-15" && i.service === "auth-api"));
  const media = rows.find((r) => r.date === "2026-10-05" && r.service === "media-resize")!;
  assert.equal(media.p95Ms, null);
});

test("negative cost on search 2026-10-09 is kept and flagged", () => {
  const { rows, issues } = cleanRows(raw);
  const search = rows.find((r) => r.date === "2026-10-09" && r.service === "search")!;
  assert.equal(search.costUsd, -130.28);
  assert.ok(issues.some((i) => i.type === "negative-cost" && i.service === "search" && i.date === "2026-10-09"));
});

test("summary over the full period matches independently computed totals", () => {
  const data = buildDashboard(raw);
  assert.equal(data.meta.cleanRows, 240);
  assert.equal(data.summary.days, 30);
  assert.equal(data.summary.requests, 44_817_354);
  assert.equal(data.summary.errors, 168_255);
  assert.ok(Math.abs(data.summary.cost - 16730.0) < 1);
  assert.equal(data.summary.p95Median, 166);
});

test("insight flags search degrading since 2026-10-21, nothing else", () => {
  const data = buildDashboard(raw);
  assert.deepEqual(
    data.insights.map((i) => (i.kind === "degrading" ? i.service : "")),
    ["search"],
  );
  const insight = data.insights[0]!;
  assert.equal(insight.kind, "degrading");
  if (insight.kind === "degrading") {
    assert.equal(insight.since, "2026-10-21");
    assert.ok(insight.errorRateNow > 0.025);
    assert.ok(insight.errorRateBefore > 0.008 && insight.errorRateBefore < 0.01);
    assert.ok(insight.p95Now > 1000);
  }
  const searchSummary = data.services.find((s) => s.service === "search")!;
  assert.equal(searchSummary.status, "degrading");
  assert.ok(data.services.filter((s) => s.status === "degrading").every((s) => s.service === "search"));
});

test("service filter narrows rows, summary and per-service list", () => {
  const data = buildDashboard(raw, { service: "search" });
  assert.ok(data.rows.every((r) => r.service === "search"));
  assert.equal(data.rows.length, 30);
  assert.deepEqual(
    data.services.map((s) => s.service),
    ["search"],
  );
});

test("date range filter is inclusive on both ends", () => {
  const data = buildDashboard(raw, { from: "2026-10-24", to: "2026-10-30" });
  assert.ok(data.rows.every((r) => r.date >= "2026-10-24" && r.date <= "2026-10-30"));
  assert.equal(data.summary.days, 7);
  assert.equal(data.rows.length, 56);
});

test("text search matches service name or region", () => {
  const byName = buildDashboard(raw, { q: "pay" });
  assert.deepEqual(
    byName.services.map((s) => s.service),
    ["payments-api"],
  );
  const byRegion = buildDashboard(raw, { q: "eu-west" });
  assert.deepEqual(
    byRegion.services.map((s) => s.service),
    ["reports"],
  );
});

test("rule-based re-attribution works on a synthetic mislabelled row", () => {
  const withStray = [
    { date: "2026-11-01", service: "alpha", region: "r1", requests: 100000, errors: 100, p95_ms: 50, cost_usd: 40 },
    ...Array.from({ length: 5 }, (_, i) => ({
      date: `2026-11-0${i + 2}`,
      service: "alpha",
      region: "r1",
      requests: 100000,
      errors: 100,
      p95_ms: 50,
      cost_usd: 40,
    })),
    ...Array.from({ length: 5 }, (_, i) => ({
      date: `2026-11-0${i + 2}`,
      service: "beta",
      region: "r1",
      requests: 10000,
      errors: 100,
      p95_ms: 500,
      cost_usd: 10,
    })),
    // beta already has a normal row on 11-01 up top; remove it so beta is the
    // missing service that day, and alpha has a row there. This stray alpha
    // row's numbers match beta's profile.
    { date: "2026-11-01", service: "Alpha", region: "r1", requests: 9800, errors: 90, p95_ms: 490, cost_usd: 9 },
  ];
  const { rows, issues } = cleanRows(withStray);
  assert.ok(issues.some((i) => i.type === "reattributed" && i.date === "2026-11-01" && i.to === "beta"));
  assert.equal(rows.filter((r) => r.date === "2026-11-01" && r.service === "beta").length, 1);
});

test("error-rate delta is a percentage-point difference, scoped to the service filter", () => {
  const all = buildDashboard(raw);
  const delta = all.summary.delta.errorRate;
  assert.ok(delta !== null && delta > 0 && delta < 0.01, `expected a small pp change, got ${delta}`);

  const reports = buildDashboard(raw, { service: "reports" });
  // reports is steady: its own delta must differ from the fleet-wide one.
  assert.notEqual(reports.summary.delta.errorRate, all.summary.delta.errorRate);
  assert.ok(reports.summary.delta.errorRate !== null && Math.abs(reports.summary.delta.errorRate) < 0.002);
});

test("one delta everywhere: KPI delta equals the search alert's last-7d change", () => {
  const data = buildDashboard(raw, { service: "search" });
  const alert = data.insights.find((i) => i.kind === "degrading");
  assert.ok(alert && alert.kind === "degrading");
  const alertPp = (alert.errorRateNow - alert.errorRateBefore) * 100;
  const kpiPp = (data.summary.delta.errorRate ?? 0) * 100;
  assert.ok(Math.abs(alertPp - kpiPp) < 0.005, `alert ${alertPp.toFixed(2)} pp vs KPI ${kpiPp.toFixed(2)} pp`);
  const alertMs = alert.p95Now - alert.p95Before;
  const kpiRatio = data.summary.delta.p95Median ?? 0;
  assert.ok(
    Math.abs(alertMs / alert.p95Before - kpiRatio) < 0.01,
    `alert ${alertMs} ms vs KPI ${(kpiRatio * 100).toFixed(0)}%`,
  );
});

test("landing view (full dataset) shows triangle deltas (last 7d vs prior 7d)", () => {
  const data = buildDashboard(raw);
  assert.ok(data.summary.delta.errorRate !== null && data.summary.delta.errorRate > 0);
  assert.ok(data.summary.delta.p95Median !== null && data.summary.delta.p95Median > 0);
  assert.ok(data.summary.delta.spend !== null);
});

// Date filters must never change the delta: it always describes the latest 7 days.
test("date filter does not change the delta", () => {
  const base = buildDashboard(raw, { service: "search" });
  const narrowed = buildDashboard(raw, { service: "search", from: "2026-10-01", to: "2026-10-14" });
  assert.equal(narrowed.summary.delta.errorRate, base.summary.delta.errorRate);
  assert.equal(narrowed.summary.delta.p95Median, base.summary.delta.p95Median);
});

test("inverted date range yields no rows and no degrading badge", () => {
  const data = buildDashboard(raw, { from: "2026-10-30", to: "2026-10-01" });
  assert.equal(data.rows.length, 0);
  // The delta is date-independent (last 7d vs prior 7d), so an empty
  // view still carries it — the UI hides KPIs behind the empty state anyway.
  const base = buildDashboard(raw);
  assert.equal(data.summary.delta.errorRate, base.summary.delta.errorRate);
  assert.equal(data.summary.delta.p95Median, base.summary.delta.p95Median);
  assert.equal(data.summary.delta.spend, base.summary.delta.spend);
  assert.ok(data.services.every((s) => s.status === "steady"));
  assert.deepEqual(data.insights, []);
});
