"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui-sdk-bridge";
import type { DashboardData, UsageRow } from "@/lib/usage";

type Filter = { service: string | null; from: string | null; to: string | null; q: string | null };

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

function deltaText(delta: number | null, format: (n: number) => string): string | null {
  if (delta === null || !Number.isFinite(delta) || delta === 0) return null;
  const tri = delta > 0 ? "▲" : "▼";
  return `${tri} ${format(Math.abs(delta))}`;
}

function MoonIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10v-.038c-.001-.445-.296-.835-.724-.958-.428-.123-.885.052-1.122.428c-1.205 1.911-3.457 2.891-5.678 2.47-2.22-.422-3.956-2.158-4.378-4.378-.421-2.221.559-4.473 2.47-5.678c.376-.237.551-.694.428-1.122-.123-.428-.513-.723-.958-.724z"
        opacity=".28"
      />
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M13.477 2.464c.309.458.188 1.079-.27 1.388c-1.674 1.127-2.506 3.15-2.11 5.129.396 1.979 1.942 3.525 3.921 3.921 1.979.396 4.002-.436 5.129-2.11c.309-.458.931-.579 1.389-.269.459.309.579.931.27 1.389c-1.579 2.341-4.41 3.504-7.179 2.949-2.769-.555-4.933-2.719-5.488-5.488-.555-2.769.609-5.6 2.95-7.179c.458-.309 1.079-.188 1.388.27Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <g clipPath="url(#icon-sun-a)">
        <path fill="currentColor" d="M12 5c-3.866 0-7 3.134-7 7s3.134 7 7 7 7-3.134 7-7-3.134-7-7-7Z" opacity=".28" />
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M12 0c.5523 0 1 .4477 1 1v1c0 .5523-.4477 1-1 1s-1-.4477-1-1V1c0-.5523.4477-1 1-1ZM3.5147 3.5147c.3905-.3905 1.0237-.3905 1.4142 0l.7071.7071c.3906.3906.3906 1.0237 0 1.4142-.3905.3906-1.0236.3906-1.4142 0l-.707-.707c-.3906-.3906-1.0238.3906-1.4143Zm16.9706 0c.3905.3905.3905 1.0237 0 1.4142l-.7071.7071c-.3906.3906-1.0237.3906-1.4142 0-.3906-.3905-.3906-1.0236 0-1.4142l.7071-.707c.3905-.3906 1.0237-.3906 1.4142 0ZM0 12c0-.5523.4477-1 1-1h1c.5523 0 1 .4477 1 1s-.4477 1-1 1H1c-.5523 0-1-.4477-1-1Zm21 0c0-.5523.4477-1 1-1h1c.5523 0 1 .4477 1 1s-.4477 1-1 1h-1c-.5523 0-1-.4477-1-1ZM5.636 18.364c.3906.3905.3906 1.0236 0 1.4142l-.707.7071c-.3906.3905-1.0238.3905-1.4143 0s-.3905-1.0237 0-1.4142l.7071-.7071c.3906-.3906 1.0237-.3906 1.4142 0Zm12.728 0c.3905-.3906 1.0236-.3906 1.4142 0l.7071.7071c.3905.3905 1.0237.3905 1.4142s-1.0237.3905-1.4142 0l-.7071-.7071c-.3906-.3906-.3906-1.0237 0-1.4142ZM12 21c.5523 0 1 .4477 1 1v1c0 .5523-.4477 1-1 1s-1-.4477-1-1v-1c0-.5523.4477-1 1-1Z"
          clipRule="evenodd"
        />
      </g>
      <defs>
        <clipPath id="icon-sun-a">
          <path fill="currentColor" d="M0 0h24v24H0z" />
        </clipPath>
      </defs>
    </svg>
  );
}

function fmtDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function humanRange(from: string, to: string): string {
  return `${fmtDate(from)} to ${fmtDate(to)}`;
}

type ChartVariant = "hero" | "card";

function AreaChart({
  values,
  dates,
  label,
  onsetIndex,
  variant,
}: {
  values: (number | null)[];
  dates: string[];
  label: string;
  onsetIndex?: number;
  variant: ChartVariant;
}) {
  const present = values.filter((v): v is number => v !== null);
  if (values.length < 2 || present.length < 2) return <p className="spark-empty">Not enough data</p>;
  const w = variant === "hero" ? 520 : 300;
  const h = variant === "hero" ? 150 : 64;
  const pad = variant === "hero" ? 8 : 4;
  const min = Math.min(...present);
  const max = Math.max(...present);
  const range = max - min || 1;
  const stepX = (w - pad * 2) / (values.length - 1);
  const y = (v: number) => h - pad - ((v - min) / range) * (h - pad * 2);
  const pts: { x: number; y: number }[] = [];
  values.forEach((v, i) => {
    if (v !== null) pts.push({ x: pad + i * stepX, y: y(v) });
  });
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const firstPt = pts[0]!;
  const lastPt = pts[pts.length - 1]!;
  const area = `${line} L${lastPt.x.toFixed(1)},${h} L${firstPt.x.toFixed(1)},${h} Z`;
  const stroke = variant === "hero" ? "var(--hero-line)" : "var(--chart-line)";
  const onsetX = onsetIndex !== undefined && onsetIndex > 0 ? pad + onsetIndex * stepX : null;
  const gid = variant === "hero" ? "heroFill" : "cardFill";
  return (
    <svg
      className={variant === "hero" ? "area-chart area-chart-hero" : "sparkline"}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={label}
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={variant === "hero" ? "var(--hero-fill-top)" : "var(--chart-fill-top)"} stopOpacity={variant === "hero" ? 0.55 : 0.35} />
          <stop offset="100%" stopColor={variant === "hero" ? "var(--hero-fill-top)" : "var(--chart-fill-top)"} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gid})`} stroke="none" />
      <path d={line} fill="none" stroke={stroke} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {onsetX !== null ? (
        <line x1={onsetX} y1={0} x2={onsetX} y2={h} stroke={variant === "hero" ? "#fff" : "var(--accent-text)"} strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      ) : null}
    </svg>
  );
}

function Sparkline({ rows, field, label, onset }: { rows: UsageRow[]; field: "errorRate" | "p95"; label: string; onset?: string }) {
  const values = rows.map((r) => (field === "errorRate" ? (r.requests > 0 ? r.errors / r.requests : null) : r.p95Ms));
  const onsetIndex = onset ? rows.findIndex((r) => r.date >= onset) : undefined;
  return <AreaChart values={values} dates={rows.map((r) => r.date)} label={label} onsetIndex={onsetIndex} variant="card" />;
}

type Props = {
  initial: DashboardData;
  filter: Filter;
};

export default function Dashboard({ initial, filter: initialFilter }: Props) {
  const [data, setData] = useState<DashboardData>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [searchInput, setSearchInput] = useState(initialFilter.q ?? "");
  const [fromInput, setFromInput] = useState(initialFilter.from ?? initial.meta.dateFrom);
  const [toInput, setToInput] = useState(initialFilter.to ?? initial.meta.dateTo);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // Single source of truth for every control. Each control patches this object;
  // URL and fetch both derive from it, so filters always compose.
  const [applied, setApplied] = useState<Filter>(initialFilter);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqRef = useRef(0);

  const services = initial.meta.services;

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

  const fetchData = useCallback(async (next: Filter) => {
    const params = new URLSearchParams();
    if (next.service) params.set("service", next.service);
    if (next.from) params.set("from", next.from);
    if (next.to) params.set("to", next.to);
    if (next.q) params.set("q", next.q);
    const query = params.toString();
    const seq = ++seqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/usage${query ? `?${query}` : ""}`);
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const json = (await res.json()) as DashboardData;
      if (seq !== seqRef.current) return;
      setData(json);
      // Commit the URL only after a successful fetch, so it never claims a
      // filter the numbers on screen don't reflect.
      window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
    } catch {
      if (seq !== seqRef.current) return;
      setError("Couldn't refresh data. Check your connection and try again.");
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, []);

  const patch = useCallback(
    (partial: Partial<Filter>) => {
      setApplied((prev) => {
        const next = { ...prev, ...partial };
        // Dates land immediately; text search debounces 300ms.
        if (debounceRef.current) clearTimeout(debounceRef.current);
        if ("q" in partial) {
          debounceRef.current = setTimeout(() => void fetchData(next), 300);
        } else {
          void fetchData(next);
        }
        return next;
      });
    },
    [fetchData],
  );

  const filterActive =
    applied.service !== null || applied.q !== null || applied.from !== null || applied.to !== null;

  const resetFilters = () => {
    setSearchInput("");
    setFromInput(initial.meta.dateFrom);
    setToInput(initial.meta.dateTo);
    setApplied({ service: null, from: null, to: null, q: null });
    void fetchData({ service: null, from: null, to: null, q: null });
  };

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

  const scopedFrom = applied.from ?? initial.meta.dateFrom;
  const scopedTo = applied.to ?? initial.meta.dateTo;
  const scopedLabel = applied.service ?? (applied.q ? `search "${applied.q}"` : "all services");
  const rowsInScope = data.rows.length;
  const isEmpty = rowsInScope === 0;

  const copyBrief = async () => {
    if (isEmpty) {
      setError("Nothing to copy: no data for these filters.");
      return;
    }
    const lines = [
      `Morning brief — ${scopedLabel} · ${humanRange(scopedFrom, scopedTo)}`,
      data.insights.length
        ? data.insights
            .map(
              (i) =>
                `Look first: ${i.kind === "degrading" ? i.service : ""} is getting worse since ${i.kind === "degrading" ? fmtDate(i.since) : ""} (error rate ${i.kind === "degrading" ? fmtPct(i.errorRateBefore) : ""} → ${i.kind === "degrading" ? fmtPct(i.errorRateNow) : ""}, p95 ${i.kind === "degrading" ? `${Math.round(i.p95Before)} → ${Math.round(i.p95Now)} ms` : ""}).`,
            )
            .join("\n")
        : "No service in scope is getting worse.",
      `Period (${scopedLabel}): error rate ${fmtPct(data.summary.errorRate)}, latency ${data.summary.p95Median === null ? "—" : `${Math.round(data.summary.p95Median)} ms`}, spend ${fmtMoney(data.summary.cost)}.`,
      `Data: ${rowsInScope} rows in scope (${initial.meta.cleanRows} of ${initial.meta.rawRows} rows used overall). See the on-page data-quality note for fixes.`,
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

  const qualityDetails = data.quality.map((issue, i) => {
    switch (issue.type) {
      case "duplicate-removed":
        return `${issue.date} · ${issue.service} (removed)`;
      case "reattributed":
        return `${issue.date} · ${issue.from} → ${issue.to}`;
      case "unattributed-row":
        return `${issue.date} · ${issue.service} (unattributed)`;
      case "missing-p95":
        return `${issue.date} · ${issue.service} (no p95 reading)`;
      case "negative-cost":
        return `${issue.date} · ${issue.service} · ${issue.region} · ${fmtMoney(issue.amount)}`;
      case "name-normalised":
        return `${issue.date} · ${issue.from} → ${issue.to}`;
      case "non-positive-p95":
        return `${issue.date} · ${issue.service} · ${issue.region} · ${issue.amount} ms`;
      default:
        return "";
    }
  });

  const degraded = data.insights.filter((i) => i.kind === "degrading");
  const evaluatedServices = data.services.filter((s) => s.days > 0).map((s) => s.service);

  return (
    <div className="shell">
      <a href="#content" className="skip-link">
        Skip to content
      </a>
      <header className="topbar">
        <div>
          <p className="eyebrow">Service usage</p>
          <h1>Morning brief</h1>
        </div>
        <div className="topbar-actions">
          <Button type="button" onClick={copyBrief} pendingAnnouncement="Copying brief"> <span aria-hidden="true">⧉</span> {copied ? "Copied" : "Copy morning brief"}
          </Button>
          <Button
            type="button"
            onClick={toggleTheme}
            pendingAnnouncement="Switching theme"
            aria-pressed={theme === "light"}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            className="theme-btn"
          >
            <span className="sr-only">{theme === "dark" ? "Light theme" : "Dark theme"}</span>
            <span aria-hidden="true">{theme === "dark" ? <SunIcon /> : <MoonIcon />}</span>
          </Button>
        </div>
      </header>

      <main id="content" tabIndex={-1}>
        {isEmpty ? (
          <section className="empty-state" aria-live="polite">
            <h2>No data for these filters</h2>
            <p>
              Nothing matches {scopedLabel} between {fmtDate(scopedFrom)} and {fmtDate(scopedTo)}. Try clearing the search or widening the dates.
            </p>
            <Button type="button" onClick={resetFilters} pendingAnnouncement="Clearing filters">
              Clear filters
            </Button>
          </section>
        ) : (
          <>
            <section className="alert" aria-live="polite">
              {degraded.length > 0 ? (
                degraded.map((insight) =>
                  insight.kind === "degrading" ? (
                    <div key={insight.service} className="alert-card">
                      <h2>{insight.service} is getting worse</h2>
                      <p>
                        Error rate {fmtPct(insight.errorRateBefore)} → {fmtPct(insight.errorRateNow)}, p95 {Math.round(insight.p95Before)} →
                        {" "}
                        {Math.round(insight.p95Now)} ms. p95 above 1.25× its median for {insight.worseDays} consecutive days from{" "}
                        {fmtDate(insight.since)}.
                      </p>
                      {filterActive ? (
                        <p className="alert-scope">
                          Latest 7 days of data, all services — not affected by the filters below.
                        </p>
                      ) : null}
                    </div>
                  ) : null,
                )
              ) : (
                <div className="alert-card is-ok">
                  <h2>No service in scope is getting worse</h2>
                  <p>
                    {evaluatedServices.length > 0
                      ? `${evaluatedServices.join(", ")} ${evaluatedServices.length === 1 ? "is" : "are"} within ${
                          evaluatedServices.length === 1 ? "its" : "their"
                        } recent baseline for error rate and latency.`
                      : "Every service is within its recent baseline for error rate and latency."}
                  </p>
                  {filterActive ? (
                    <p className="alert-scope">
                      Latest 7 days of data, all services — not affected by the filters below.
                    </p>
                  ) : null}
                </div>
              )}
            </section>

            <section className="kpis" aria-label="Headline numbers">
              <article className="kpi kpi-hero">
                <div className="hero-top">
                  <h2>Error rate</h2>
                  {deltaText(data.summary.delta.errorRate, (n) => `${(n * 100).toFixed(2)} pp`) ? (
                    <span className="delta-pill delta-on-hero mono">
                      {deltaText(data.summary.delta.errorRate, (n) => `${(n * 100).toFixed(2)} pp`)}
                    </span>
                  ) : null}
                </div>
                <p className="kpi-value">{fmtPct(data.summary.errorRate)}</p>
                <p className="hero-note">
                  {data.summary.delta.basis === "split-half"
                    ? `second half vs first half · ${humanRange(scopedFrom, scopedTo)}`
                    : `vs prior period · ${humanRange(scopedFrom, scopedTo)}`}
                </p>
                {data.trend.length >= 2 ? (
                  <AreaChart
                    values={data.trend.map((t) => t.errorRate)}
                    dates={data.trend.map((t) => t.date)}
                    label={`Daily error rate, ${data.trend[0]!.date} to ${data.trend[data.trend.length - 1]!.date}`}
                    variant="hero"
                  />
                ) : null}
              </article>
              <article className="kpi">
                <div className="kpi-head">
                  <h2>Latency (median p95)</h2>
                  {deltaText(data.summary.delta.p95Median, (n) => `${(n * 100).toFixed(0)}%`) ? (
                    <span
                      className={`delta-pill mono ${data.summary.delta.p95Median! > 0 ? "is-bad" : "is-good"}`}
                    >
                      {deltaText(data.summary.delta.p95Median, (n) => `${(n * 100).toFixed(0)}%`)}
                    </span>
                  ) : null}
                </div>
                <p className="kpi-value">{data.summary.p95Median === null ? "—" : `${Math.round(data.summary.p95Median)} ms`}</p>
                {data.trend.length >= 2 ? (
                  <AreaChart
                    values={data.trend.map((t) => t.p95)}
                    dates={data.trend.map((t) => t.date)}
                    label={`Daily median p95 latency, ${data.trend[0]!.date} to ${data.trend[data.trend.length - 1]!.date}`}
                    variant="card"
                  />
                ) : null}
              </article>
              <article className="kpi">
                <div className="kpi-head">
                  <h2>Spend</h2>
                  {deltaText(data.summary.delta.spend, (n) => `${(n * 100).toFixed(1)}%`) ? (
                    <span
                      className={`delta-pill mono ${data.summary.delta.spend! > 0 ? "is-bad" : "is-good"}`}
                    >
                      {deltaText(data.summary.delta.spend, (n) => `${(n * 100).toFixed(1)}%`)}
                    </span>
                  ) : null}
                </div>
                <p className="kpi-value">{fmtMoney(data.summary.cost)}</p>
                {data.trend.length >= 2 ? (
                  <AreaChart
                    values={data.trend.map((t) => t.cost)}
                    dates={data.trend.map((t) => t.date)}
                    label={`Daily spend, ${data.trend[0]!.date} to ${data.trend[data.trend.length - 1]!.date}`}
                    variant="card"
                  />
                ) : null}
              </article>
            </section>
          </>
        )}

        <form
          className="filters"
          role="search"
          aria-label="Filter services"
          onSubmit={(e) => {
            e.preventDefault();
            patch({ q: searchInput.trim() || null, from: fromInput || null, to: toInput || null });
          }}
        >
          <div className="field">
            <span id="service-label" className="field-label">
              Service
            </span>
            <Select
              value={applied.service}
              onValueChange={(value) => patch({ service: typeof value === "string" && value ? value : null })}
              placeholder="All services"
            >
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
              onChange={(e) => {
                setSearchInput(e.target.value);
                patch({ q: e.target.value.trim() || null });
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
                if (e.target.value) patch({ from: e.target.value });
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
                if (e.target.value) patch({ to: e.target.value });
              }}
            />
          </div>
          <div className="field field-actions">
            <Button type="button" onClick={resetFilters} pendingAnnouncement="Clearing filters">
              Reset
            </Button>
          </div>
          <div className="quality-pill-wrap">
            <button
              type="button"
              className="quality-pill mono"
              popoverTarget="quality-popover"
              aria-label={`data quality: ${qualityText()}. ${qualityDetails.length} fixes.`}
            >
              data cleaned · {qualityDetails.length} fix{qualityDetails.length === 1 ? "" : "es"}
            </button>
            <div id="quality-popover" popover="auto" className="quality-popover" role="dialog" aria-label="data fixes">
              <p className="quality-pop-title">what was fixed · {qualityText()}</p>
              <ul>
                {qualityDetails.map((text, i) => (
                  <li key={i} className="mono">{text}</li>
                ))}
              </ul>
            </div>
          </div>
          {loading ? <p aria-live="polite">Updating…</p> : null}
          {error ? (
            <p role="alert" className="error">
              {error}{" "}
              <button type="button" className="retry-btn" onClick={() => void fetchData(applied)}>
                Retry
              </button>
            </p>
          ) : null}
        </form>

        {!isEmpty ? (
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
                      const own = data.rows.filter((r) => r.service === svc.service);
                      const errFirst = own[0]?.requests ? own[0].errors / own[0].requests : null;
                      const errLastRow = own[own.length - 1];
                      const errLast = errLastRow && errLastRow.requests > 0 ? errLastRow.errors / errLastRow.requests : null;
                      const onset = svc.insight.kind === "degrading" ? svc.insight.since : undefined;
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
                              <button
                                type="button"
                                className="trend-btn"
                                onClick={toggle}
                                aria-expanded={isOpen}
                                aria-controls={`trend-${svc.service}`}
                                aria-label={`${isOpen ? "Hide" : "Show"} trend for ${svc.service}`}
                              >
                                {isOpen ? "Hide trend" : "Show trend"}
                              </button>
                            </td>
                          </tr>
                          {isOpen ? (
                            <tr className="trend-row">
                              <td colSpan={8}>
                                <div id={`trend-${svc.service}`} className="trend-grid">
                                  <figure>
                                    <figcaption>
                                      Error rate by day
                                      {errFirst !== null && errLast !== null ? (
                                        <span className="spark-values mono">
                                          {" "}
                                          {fmtPct(errFirst)} → {fmtPct(errLast)}
                                        </span>
                                      ) : null}
                                      <span className="spark-dates mono">
                                        {" "}
                                        {own[0] ? fmtDate(own[0].date) : ""} – {errLastRow ? fmtDate(errLastRow.date) : ""}
                                      </span>
                                    </figcaption>
                                    <Sparkline
                                      rows={own}
                                      field="errorRate"
                                      onset={onset}
                                      label={`${svc.service} error rate, ${own[0]?.date ?? ""} to ${errLastRow?.date ?? ""}: ${errFirst !== null ? fmtPct(errFirst) : "—"} to ${errLast !== null ? fmtPct(errLast) : "—"}${onset ? `, worse since ${onset}` : ""}`}
                                    />
                                  </figure>
                                  <figure>
                                    <figcaption>
                                      p95 latency by day
                                      {own[0]?.p95Ms !== null && errLastRow?.p95Ms != null ? (
                                        <span className="spark-values mono">
                                          {" "}
                                          {own[0]!.p95Ms} → {errLastRow!.p95Ms} ms
                                        </span>
                                      ) : null}
                                      <span className="spark-dates mono">
                                        {" "}
                                        {own[0] ? fmtDate(own[0].date) : ""} – {errLastRow ? fmtDate(errLastRow.date) : ""}
                                      </span>
                                    </figcaption>
                                    <Sparkline
                                      rows={own}
                                      field="p95"
                                      onset={onset}
                                      label={`${svc.service} p95 latency, ${own[0]?.date ?? ""} to ${errLastRow?.date ?? ""}: ${own[0]?.p95Ms ?? "—"} to ${errLastRow?.p95Ms ?? "—"} ms${onset ? `, worse since ${onset}` : ""}`}
                                    />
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
        ) : null}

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

      </main>
    </div>
  );
}
