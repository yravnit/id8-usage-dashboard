"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui-sdk-bridge";
import type { DashboardData, UsageRow } from "@/lib/usage";

function fmtInt(n: number): string {
  return n.toLocaleString("en-US");
}

function fmtMoney(n: number): string {
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  return `${sign}$${abs.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function fmtPct(rate: number, digits = 2): string {
  return `${(rate * 100).toFixed(digits)}%`;
}

function fmtDelta(delta: number | null, format: (n: number) => string): string {
  if (delta === null || !Number.isFinite(delta)) return "no prior period";
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
  return `${sign}${format(Math.abs(delta))} vs prior`;
}

function fmtDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function Sparkline({ rows, field }: { rows: UsageRow[]; field: "errorRate" | "p95" }) {
  const points = rows.map((r) => {
    if (field === "errorRate") return r.requests > 0 ? r.errors / r.requests : null;
    return r.p95Ms;
  });
  const values = points.filter((v): v is number => v !== null);
  if (values.length < 2) return <p className="spark-empty">Not enough data</p>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const w = 260;
  const h = 56;
  const step = w / (points.length - 1);
  const segments: string[] = [];
  let current = "";
  points.forEach((v, i) => {
    const x = i * step;
    if (v === null) {
      if (current) segments.push(current);
      current = "";
      return;
    }
    const y = h - 4 - ((v - min) / range) * (h - 8);
    current += `${current ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)} `;
  });
  if (current) segments.push(current);
  return (
    <svg className="sparkline" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${field === "errorRate" ? "Error rate" : "Latency"} trend`} preserveAspectRatio="none">
      {segments.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="var(--accent)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

type Props = {
  initial: DashboardData;
  filter: { service: string | null; from: string | null; to: string | null; q: string | null };
};

export default function Dashboard({ initial, filter }: Props) {
  const [data, setData] = useState<DashboardData>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [searchInput, setSearchInput] = useState(filter.q ?? "");
  const [fromInput, setFromInput] = useState(filter.from ?? initial.meta.dateFrom);
  const [toInput, setToInput] = useState(filter.to ?? initial.meta.dateTo);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const services = useMemo(() => initial.meta.services, [initial]);
  const currentService = filter.service ?? "";

  useEffect(() => {
    const stored = localStorage.getItem("theme");
    const resolved: "dark" | "light" =
      stored === "light" || stored === "dark"
        ? stored
        : window.matchMedia("(prefers-color-scheme: light)").matches
          ? "light"
          : "dark";
    setTheme(resolved);
    document.documentElement.dataset.theme = resolved;
  }, []);

  useEffect(() => {
    setData(initial);
  }, [initial]);

  const push = useCallback(
    (next: { service?: string | null; from?: string | null; to?: string | null; q?: string | null }) => {
      const params = new URLSearchParams();
      const service = next.service !== undefined ? next.service : filter.service;
      const from = next.from !== undefined ? next.from : filter.from;
      const to = next.to !== undefined ? next.to : filter.to;
      const q = next.q !== undefined ? next.q : filter.q;
      if (service) params.set("service", service);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (q) params.set("q", q);
      const query = params.toString();
      window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
      const url = `/api/usage${query ? `?${query}` : ""}`;
      setLoading(true);
      setError(null);
      fetch(url)
        .then(async (res) => {
          if (!res.ok) throw new Error(`Request failed (${res.status})`);
          return (await res.json()) as DashboardData;
        })
        .then((json) => setData(json))
        .catch((e) => setError(e instanceof Error ? e.message : "Could not load data."))
        .finally(() => setLoading(false));
    },
    [filter],
  );

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      /* storage unavailable */
    }
  };

  const copyBrief = async () => {
    const lines = [
      `Morning brief — ${initial.meta.dateFrom} to ${initial.meta.dateTo}`,
      data.insights.length
        ? data.insights
            .map(
              (i) =>
                `Look first: ${i.kind === "degrading" ? i.service : ""} is getting worse since ${i.kind === "degrading" ? fmtDate(i.since) : ""} (error rate ${i.kind === "degrading" ? fmtPct(i.errorRateBefore) : ""} → ${i.kind === "degrading" ? fmtPct(i.errorRateNow) : ""}, p95 ${i.kind === "degrading" ? `${Math.round(i.p95Before)} → ${Math.round(i.p95Now)} ms` : ""}).`,
            )
            .join("\n")
        : "No service is getting worse.",
      `Period: error rate ${fmtPct(data.summary.errorRate)}, latency ${data.summary.p95Median === null ? "—" : `${Math.round(data.summary.p95Median)} ms`}, spend ${fmtMoney(data.summary.cost)}.`,
      `Data: ${data.meta.cleanRows} of ${data.meta.rawRows} rows used. See the on-page data-quality note for fixes.`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy failed. Select the page text manually instead.");
    }
  };

  const qualityText = () => {
    const counts = new Map<string, number>();
    for (const issue of data.quality) counts.set(issue.type, (counts.get(issue.type) ?? 0) + 1);
    const parts: string[] = [`${data.meta.cleanRows} of ${data.meta.rawRows} rows used`];
    if (counts.get("duplicate-removed")) parts.push(`removed ${counts.get("duplicate-removed")} duplicate`);
    if (counts.get("reattributed")) parts.push(`re-labelled ${counts.get("reattributed")} row`);
    if (counts.get("name-normalised")) parts.push(`normalised ${counts.get("name-normalised")} name`);
    if (counts.get("missing-p95")) parts.push(`${counts.get("missing-p95")} missing latency readings`);
    if (counts.get("negative-cost")) parts.push(`${counts.get("negative-cost")} negative cost kept as credit`);
    if (counts.get("unattributed-row")) parts.push(`${counts.get("unattributed-row")} unattributed row${counts.get("unattributed-row") === 1 ? "" : "s"}`);
    return parts.join(" · ");
  };

  const degraded = data.insights.filter((i) => i.kind === "degrading");

  return (
    <div className="shell">
      <a href="#content" className="skip-link">
        Skip to content
      </a>
      <header className="topbar">
        <div>
          <p className="eyebrow">Service usage</p>
          <h1 id="content" tabIndex={-1}>
            Morning brief
          </h1>
          <p className="subtitle">
            {initial.meta.dateFrom} → {initial.meta.dateTo} · {fmtInt(initial.meta.cleanRows)} observations · {initial.meta.services.length} services
          </p>
        </div>
        <div className="topbar-actions">
          <Button type="button" onClick={copyBrief} pendingAnnouncement="Copying brief">
            {copied ? "Copied" : "Copy morning brief"}
          </Button>
          <Button type="button" onClick={toggleTheme} pendingAnnouncement="Switching theme">
            {theme === "dark" ? "Light" : "Dark"} theme
          </Button>
        </div>
      </header>

      <section className="alert" aria-live="polite">
        {degraded.length > 0 ? (
          degraded.map((insight) =>
            insight.kind === "degrading" ? (
              <div key={insight.service} className="alert-card">
                <h2>
                  <span className="alert-dot" aria-hidden="true" />
                  {insight.service} is getting worse
                </h2>
                <p>
                  Error rate {fmtPct(insight.errorRateBefore)} → {fmtPct(insight.errorRateNow)}, p95 {Math.round(insight.p95Before)} →
                  {" "}
                  {Math.round(insight.p95Now)} ms, first seen {fmtDate(insight.since)} ({insight.worseDays} of the last 7 days worse).
                </p>
              </div>
            ) : null,
          )
        ) : (
          <div className="alert-card is-ok">
            <h2>No service is getting worse</h2>
            <p>Every service is within its recent baseline for error rate and latency.</p>
          </div>
        )}
      </section>

      <section className="kpis" aria-label="Headline numbers">
        <article className="kpi">
          <h2>Error rate</h2>
          <p className="kpi-value mono">{fmtPct(data.summary.errorRate)}</p>
          <p className="kpi-delta">{fmtDelta(data.summary.delta.errorRate, (n) => `${(n * 100).toFixed(2)} pp`)}</p>
        </article>
        <article className="kpi">
          <h2>Latency (median p95)</h2>
          <p className="kpi-value mono">{data.summary.p95Median === null ? "—" : `${Math.round(data.summary.p95Median)} ms`}</p>
          <p className="kpi-delta">{fmtDelta(data.summary.delta.p95Median, (n) => `${(n * 100).toFixed(0)}%`)}</p>
        </article>
        <article className="kpi">
          <h2>Spend</h2>
          <p className="kpi-value mono">{fmtMoney(data.summary.cost)}</p>
          <p className="kpi-delta">{fmtDelta(data.summary.delta.spend, (n) => `${(n * 100).toFixed(1)}%`)}</p>
        </article>
      </section>

      <form
        className="filters"
        role="search"
        aria-label="Filter services"
        onSubmit={(e) => {
          e.preventDefault();
          setLoading(true);
        }}
      >
        <div className="field">
          <label htmlFor="service-label">Service</label>
          <Select
            value={currentService || null}
            onValueChange={(value) => push({ service: typeof value === "string" && value ? value : null })}
            placeholder="All services"
          >
            <span id="service-label" className="sr-only">
              Service
            </span>
            <SelectTrigger aria-labelledby="service-label">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All services</SelectItem>
              {services.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="field">
          <label htmlFor="search">Search</label>
          <input
            id="search"
            type="search"
            value={searchInput}
            placeholder="Name or region"
            onChange={(e) => setSearchInput(e.target.value)}
            onBlur={() => push({ q: searchInput.trim() || null })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                push({ q: searchInput.trim() || null });
              }
            }}
          />
        </div>

        <div className="field">
          <label htmlFor="from">From</label>
          <input
            id="from"
            type="date"
            value={fromInput}
            min={initial.meta.dateFrom}
            max={initial.meta.dateTo}
            onChange={(e) => {
              setFromInput(e.target.value);
              if (e.target.value) push({ from: e.target.value });
            }}
          />
        </div>
        <div className="field">
          <label htmlFor="to">To</label>
          <input
            id="to"
            type="date"
            value={toInput}
            min={initial.meta.dateFrom}
            max={initial.meta.dateTo}
            onChange={(e) => {
              setToInput(e.target.value);
              if (e.target.value) push({ to: e.target.value });
            }}
          />
        </div>
        <div className="field field-apply">
          <Button
            type="button"
            onClick={() => push({ q: searchInput.trim() || null, from: fromInput || null, to: toInput || null })}
            pendingAnnouncement="Applying filters"
          >
            Apply
          </Button>
          <Button
            type="button"
            onClick={() => {
              setSearchInput("");
              setFromInput(initial.meta.dateFrom);
              setToInput(initial.meta.dateTo);
              push({ service: null, q: null, from: null, to: null });
            }}
            pendingAnnouncement="Clearing filters"
          >
            Reset
          </Button>
        </div>
        {loading ? <p aria-live="polite">Updating…</p> : null}
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : null}
      </form>

      <p className="quality">{qualityText()}</p>

      <section className="table-wrap" aria-labelledby="services-heading">
        <h2 id="services-heading" className="sr-only">
          Services
        </h2>
        <div className="table-scroll" tabIndex={0} role="region" aria-labelledby="services-heading">
          <table>
            <caption className="sr-only">
              Per-service usage for the selected period, worst first
            </caption>
            <thead>
              <tr>
                <th scope="col">Service</th>
                <th scope="col">Requests</th>
                <th scope="col">Errors</th>
                <th scope="col">Error rate</th>
                <th scope="col">p95 latency</th>
                <th scope="col">Spend</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Trend</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.services.length === 0 ? (
                <tr>
                  <td colSpan={8} className="empty">
                    No services match these filters. Try clearing the search or widening the dates.
                  </td>
                </tr>
              ) : (
                data.services.map((svc) => {
                  const isOpen = expanded.has(svc.service);
                  const toggle = () =>
                    setExpanded((prev) => {
                      const next = new Set(prev);
                      if (next.has(svc.service)) next.delete(svc.service);
                      else next.add(svc.service);
                      return next;
                    });
                  return (
                    <Fragment key={svc.service}>
                      <tr data-status={svc.status}>
                        <th scope="row">
                          <span className="svc-name">{svc.service}</span>
                          <span className="svc-region mono">{svc.region}</span>
                        </th>
                        <td className="mono">{fmtInt(svc.requests)}</td>
                        <td className="mono">{fmtInt(svc.errors)}</td>
                        <td className="mono">{fmtPct(svc.errorRate)}</td>
                        <td className="mono">{svc.p95Median === null ? "—" : `${Math.round(svc.p95Median)} ms`}</td>
                        <td className="mono">{fmtMoney(svc.cost)}</td>
                        <td>
                          <span className={`badge badge-${svc.status}`}>{svc.status === "degrading" ? "Getting worse" : "Steady"}</span>
                        </td>
                        <td>
                          <button type="button" className="trend-btn" onClick={toggle} aria-expanded={isOpen} aria-controls={`trend-${svc.service}`}>
                            {isOpen ? "Hide trend" : "Show trend"}
                          </button>
                        </td>
                      </tr>
                      {isOpen ? (
                        <tr className="trend-row">
                          <td colSpan={8}>
                            <div id={`trend-${svc.service}`} className="trend-grid">
                              <figure>
                                <figcaption>Error rate by day</figcaption>
                                <Sparkline rows={data.rows.filter((r) => r.service === svc.service)} field="errorRate" />
                              </figure>
                              <figure>
                                <figcaption>p95 latency by day</figcaption>
                                <Sparkline rows={data.rows.filter((r) => r.service === svc.service)} field="p95" />
                              </figure>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <details className="raw-details">
        <summary>All rows ({data.rows.length})</summary>
        <div className="raw-scroll" tabIndex={0} role="region" aria-label="All daily rows">
          <table className="raw-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Service</th>
                <th scope="col">Region</th>
                <th scope="col">Requests</th>
                <th scope="col">Errors</th>
                <th scope="col">Error rate</th>
                <th scope="col">p95</th>
                <th scope="col">Cost</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={`${r.date}-${r.service}`}>
                  <td className="mono">{r.date}</td>
                  <td>{r.service}</td>
                  <td className="mono">{r.region}</td>
                  <td className="mono">{fmtInt(r.requests)}</td>
                  <td className="mono">{fmtInt(r.errors)}</td>
                  <td className="mono">{fmtPct(r.requests > 0 ? r.errors / r.requests : 0)}</td>
                  <td className="mono">{r.p95Ms === null ? "—" : `${r.p95Ms} ms`}</td>
                  <td className="mono">{fmtMoney(r.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <footer className="foot">
        <p>
          Source: <span className="mono">data/service-usage.json</span> · API: <span className="mono">/api/usage</span>
        </p>
      </footer>
    </div>
  );
}
