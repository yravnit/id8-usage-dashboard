"use client";

import { Fragment, useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui-sdk-bridge";
import { TextMorph } from "torph/react";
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

// Display-only dropdown label; option values stay lowercase-hyphenated.
// "auth-api" -> "Auth API", "media-resize" -> "Media Resize", "ledger" -> "Ledger".
function serviceLabel(s: string): string {
  return s
    .split("-")
    .map((word) => (word === "api" ? "API" : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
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
  // Disc + 8 rays drawn from a single rotated ray path.
  const ray = "M12 0c.5523 0 1 .4477 1 1v1c0 .5523-.4477 1-1 1s-1-.4477-1-1V1c0-.5523.4477-1 1-1Z";
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M12 5c-3.866 0-7 3.134-7 7s3.134 7 7 7 7-3.134 7-7-3.134-7-7-7Z" opacity=".28" />
      <g fill="currentColor">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <path key={a} d={ray} transform={`rotate(${a} 12 12)`} />
        ))}
      </g>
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

const CHART_W = 520;

function AreaChart({
  values,
  dates,
  label,
  onsetIndex,
  onsetLabel,
  variant,
  formatValue,
  onHover,
}: {
  values: (number | null)[];
  dates: string[];
  label: string;
  onsetIndex?: number;
  onsetLabel?: string;
  variant: ChartVariant;
  formatValue: (v: number) => string;
  onHover?: (index: number | null) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const gid = `${variant}-fill-${uid}`;
  const clipId = `${variant}-clip-${uid}`;

  const present = values.filter((v): v is number => v !== null);
  const tooFew = values.length < 2 || present.length < 2;
  const h = variant === "hero" ? 120 : 100;
  const pad = variant === "hero" ? 8 : 4;

  const setHov = useCallback(
    (i: number | null) => {
      setHover(i);
      onHover?.(i);
    },
    [onHover],
  );

  // Draw-on is CSS-only: the line + fill sit in one group clipped by a rect
  // whose width animates 0 -> CHART_W, so the reveal tracks x (not path
  // length) and the fill can never slide ahead of the line. The clip is
  // applied unconditionally from the first render (SSR included) with a
  // `both` fill-mode animation starting at width 0, so there is never a
  // flash of the full graph before the draw. It runs together with the
  // trend shelf opening instead of behind its 0->auto clip. Re-renders and
  // filter changes reuse the same rect DOM node, so they never retrigger it.

  if (tooFew) return <p className="spark-empty">Not enough data</p>;
  const min = Math.min(...present);
  const max = Math.max(...present);
  const range = max - min || 1;
  const stepX = (CHART_W - pad * 2) / (values.length - 1);
  const y = (v: number) => h - pad - ((v - min) / range) * (h - pad * 2);
  const xAt = (i: number) => pad + i * stepX;

  // Segments split at nulls so missing readings stay gaps, never zero-filled.
  const segments: { x: number; y: number }[][] = [];
  values.forEach((v, i) => {
    if (v === null) return;
    const lastSeg = segments[segments.length - 1];
    if (lastSeg && values[i - 1] !== null) lastSeg.push({ x: xAt(i), y: y(v) });
    else segments.push([{ x: xAt(i), y: y(v) }]);
  });
  const linePaths = segments
    .filter((s) => s.length > 1)
    .map((s) => s.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "));
  const areaPaths = segments
    .filter((s) => s.length > 1)
    .map((s) => {
      const first = s[0]!;
      const last = s[s.length - 1]!;
      const segLine = s.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
      return `${segLine} L${last.x.toFixed(1)},${h} L${first.x.toFixed(1)},${h} Z`;
    });
  const stroke = variant === "hero" ? "var(--hero-line)" : "var(--chart-line)";
  const onsetX = onsetIndex !== undefined && onsetIndex > 0 ? xAt(onsetIndex) : null;

  const nearestFromClientX = (clientX: number): number => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    const vx = ((clientX - rect.left) / rect.width) * CHART_W;
    const idx = Math.round((vx - pad) / stepX);
    return Math.max(0, Math.min(values.length - 1, idx));
  };

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End" && e.key !== "Escape")
      return;
    e.preventDefault();
    if (e.key === "Escape") return setHov(null);
    if (e.key === "Home") return setHov(0);
    if (e.key === "End") return setHov(values.length - 1);
    const cur = hover ?? values.length - 1;
    setHov(Math.max(0, Math.min(values.length - 1, cur + (e.key === "ArrowRight" ? 1 : -1))));
  };

  const hoverVal = hover !== null ? values[hover] : null;
  const hoverX = hover !== null ? xAt(hover) : null;
  const hoverY = hoverVal !== null && hoverVal !== undefined ? y(hoverVal) : null;
  const prevVal = hover !== null && hover > 0 ? values[hover - 1] : null;
  const isOnset = onsetIndex !== undefined && hover === onsetIndex;
  const readout = (() => {
    if (hover === null) return null;
    const date = dates[hover] ? fmtDate(dates[hover]) : "";
    if (hoverVal === null || hoverVal === undefined) return `${date}: no reading`;
    let delta = "";
    if (prevVal !== null && prevVal !== undefined) {
      const d = hoverVal - prevVal;
      delta = ` (${d >= 0 ? "+" : "−"}${formatValue(Math.abs(d))} vs prev day)`;
    }
    const onsetNote = isOnset ? ` · worse since ${date}` : "";
    return `${date}${delta}${onsetNote}`;
  })();

  return (
    <div className="chart-wrap draw-on">
      <svg
        ref={svgRef}
        className={variant === "hero" ? "area-chart area-chart-hero" : "sparkline"}
        viewBox={`0 0 ${CHART_W} ${h}`}
        role="img"
        aria-label={label}
        preserveAspectRatio="none"
        tabIndex={0}
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse" && e.buttons === 0) return;
          setHov(nearestFromClientX(e.clientX));
        }}
        onPointerDown={(e) => setHov(nearestFromClientX(e.clientX))}
        onPointerLeave={() => setHov(null)}
        onFocus={() => setHov(hover ?? values.length - 1)}
        onBlur={() => setHov(null)}
        onKeyDown={onKeyDown}
      >
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0%"
              stopColor={variant === "hero" ? "var(--hero-fill-top)" : "var(--chart-fill-top)"}
              stopOpacity={variant === "hero" ? 0.55 : 0.35}
            />
            <stop
              offset="100%"
              stopColor={variant === "hero" ? "var(--hero-fill-top)" : "var(--chart-fill-top)"}
              stopOpacity="0"
            />
          </linearGradient>
          <clipPath id={clipId}>
            {/* Width 0 in markup: the from-frame applies before first paint,
                so the graph never flashes fully drawn. */}
            <rect className="draw-clip" x="0" y="0" width="0" height={h} />
          </clipPath>
        </defs>
        <g className="chart-content" clipPath={`url(#${clipId})`}>
          <g className="chart-area">
            {areaPaths.map((d, i) => (
              <path key={i} d={d} fill={`url(#${gid})`} stroke="none" />
            ))}
          </g>
          <g className="chart-line">
            {linePaths.map((d, i) => (
              <path
                key={i}
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        </g>
        {onsetX !== null ? (
          <line
            x1={onsetX}
            y1={0}
            x2={onsetX}
            y2={h}
            stroke={variant === "hero" ? "#fff" : "var(--accent-text)"}
            strokeWidth="1.5"
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
        {hoverX !== null ? (
          <g className="chart-hover" aria-hidden="true">
            <line
              x1={hoverX}
              y1={0}
              x2={hoverX}
              y2={h}
              stroke={variant === "hero" ? "#000" : "var(--chart-line)"}
              strokeWidth="1.5"
              opacity="0.55"
              vectorEffect="non-scaling-stroke"
            />
            {hoverY !== null ? (
              <circle
                cx={hoverX}
                cy={hoverY}
                r="4"
                fill={stroke}
                stroke={variant === "hero" ? "#000" : "var(--card-bg)"}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </g>
        ) : null}
      </svg>
      {readout ? (
        <p
          className={`chart-tip mono${variant === "hero" ? " chart-tip-hero" : ""}${hoverX !== null && hoverX > CHART_W * 0.62 ? " chart-tip-left" : hoverX !== null && hoverX < CHART_W * 0.18 ? " chart-tip-start" : ""}`}
          style={{ left: `${hoverX !== null ? (hoverX / CHART_W) * 100 : 0}%` }}
          aria-live="polite"
        >
          {readout}
        </p>
      ) : null}
      {onsetLabel && onsetX !== null ? <span className="sr-only">{onsetLabel}</span> : null}
    </div>
  );
}

function Sparkline({
  rows,
  field,
  label,
  onset,
}: {
  rows: UsageRow[];
  field: "errorRate" | "p95";
  label: string;
  onset?: string;
}) {
  const values = rows.map((r) => (field === "errorRate" ? (r.requests > 0 ? r.errors / r.requests : null) : r.p95Ms));
  const onsetIndex = onset ? rows.findIndex((r) => r.date >= onset) : undefined;
  const formatValue = field === "errorRate" ? (v: number) => fmtPct(v) : (v: number) => `${Math.round(v)} ms`;
  return (
    <AreaChart
      values={values}
      dates={rows.map((r) => r.date)}
      label={label}
      onsetIndex={onsetIndex}
      onsetLabel={onset ? `worse since ${fmtDate(onset)}` : undefined}
      variant="card"
      formatValue={formatValue}
    />
  );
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
  const [expanded, setExpanded] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [kpiHover, setKpiHover] = useState<{ field: "errorRate" | "p95" | "cost"; index: number } | null>(null);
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
    const frame = requestAnimationFrame(() => {
      document.documentElement.dataset.theme = resolved;
      setTheme(resolved);
    });
    return () => cancelAnimationFrame(frame);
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

  const filterActive = applied.service !== null || applied.q !== null || applied.from !== null || applied.to !== null;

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
        : "All systems in good health in this scope.",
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

  // One line per cleaned entry: date(service) -> what was done.
  const qualityLines = data.quality.map((issue) => {
    switch (issue.type) {
      case "duplicate-removed":
        return `${issue.date}(${issue.service}) -> Duplicate removed`;
      case "reattributed":
        return `${issue.date}(${issue.from} -> ${issue.to}) -> Service corrected`;
      case "unattributed-row":
        return `${issue.date}(${issue.service}) -> Left unattributed`;
      case "missing-p95":
        return `${issue.date}(${issue.service}) -> Latency missing`;
      case "negative-cost":
        return `${issue.date}(${issue.service}, ${issue.region}) -> Credit retained`;
      case "name-normalised":
        return `${issue.date}(${issue.from}) -> Lowercase normalized`;
      case "non-positive-p95":
        return `${issue.date}(${issue.service}, ${issue.region}) -> Latency ignored`;
      default:
        return "";
    }
  });

  const goToService = useCallback((service: string) => {
    setExpanded(service);
    setFlash(service);
    window.setTimeout(() => {
      const el = document.getElementById(`svc-row-${service}`);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 60);
    window.setTimeout(() => setFlash(null), 2400);
  }, []);

  const degraded = data.insights.filter((i) => i.kind === "degrading");
  const evaluatedServices = data.services.filter((s) => s.days > 0).map((s) => s.service);

  return (
    <div className="shell">
      <a href="#content" className="skip-link">
        skip to content
      </a>
      <header className="topbar">
        <div>
          <h1>Services Morning Brief</h1>
        </div>
        <div className="topbar-actions">
          <Button
            type="button"
            onClick={copyBrief}
            pendingAnnouncement="Copying brief"
            className={copied ? "copy-btn is-copied" : "copy-btn"}
          >
            {" "}
            <span aria-hidden="true" className="copy-icon">
              {copied ? "✓" : "⧉"}
            </span>{" "}
            {copied ? "Copied" : "Copy morning brief"}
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
            <span aria-hidden="true" className="theme-icon" key={theme}>
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
            </span>
          </Button>
        </div>
      </header>

      <main id="content" tabIndex={-1} className={loading ? "is-loading" : undefined}>
        {isEmpty ? (
          <section className="empty-state" aria-live="polite">
            <h2>no data for these filters</h2>
            <p>
              Nothing matches {scopedLabel} between {fmtDate(scopedFrom)} and {fmtDate(scopedTo)}. Try clearing the
              search or widening the dates.
            </p>
            <Button type="button" onClick={resetFilters} pendingAnnouncement="Clearing filters">
              clear filters
            </Button>
          </section>
        ) : (
          <>
            <section className="alert" aria-live="polite">
              {degraded.length > 0 ? (
                degraded.map((insight) =>
                  insight.kind === "degrading" ? (
                    <button
                      key={insight.service}
                      type="button"
                      className="alert-card alert-card-btn"
                      onClick={() => goToService(insight.service)}
                      aria-label={`Show ${insight.service} trend`}
                    >
                      <div className="alert-head">
                        <h2>{insight.service} is getting worse</h2>
                        <span className="alert-tri-wrap">
                          <span
                            className="delta-pill alert-tri is-bad mono"
                            aria-label={`error rate up ${((insight.errorRateNow - insight.errorRateBefore) * 100).toFixed(2)} percentage points in the last 7 days`}
                          >
                            ▲ +{((insight.errorRateNow - insight.errorRateBefore) * 100).toFixed(2)} pp
                          </span>
                          <span
                            className="delta-pill alert-tri is-bad mono"
                            aria-label={`p95 up ${Math.round(insight.p95Now - insight.p95Before)} milliseconds in the last 7 days`}
                          >
                            ▲ +{Math.round(insight.p95Now - insight.p95Before)} ms
                          </span>
                        </span>
                      </div>
                      <p>
                        error rate {fmtPct(insight.errorRateBefore)} → {fmtPct(insight.errorRateNow)}, p95{" "}
                        {Math.round(insight.p95Before)} → {Math.round(insight.p95Now)} ms. p95 above 1.25× its median
                        for {insight.worseDays} consecutive days from {fmtDate(insight.since)}.
                      </p>
                      {filterActive ? (
                        <p className="alert-scope">
                          Latest 7 days of data, all services — not affected by the filters below.
                        </p>
                      ) : null}
                    </button>
                  ) : null,
                )
              ) : (
                <div className="alert-card is-ok rise reveal-2">
                  <div className="alert-head">
                    <h2>All systems in good health in this scope</h2>
                    {deltaText(data.summary.delta.errorRate, (n) => `${(n * 100).toFixed(2)} pp`) ? (
                      <span className="alert-tri-wrap">
                        <span
                          className={`delta-pill alert-tri mono ${data.summary.delta.errorRate! > 0 ? "is-bad" : "is-good"}`}
                          aria-label={`error rate ${data.summary.delta.errorRate! > 0 ? "up" : "down"} ${(Math.abs(data.summary.delta.errorRate!) * 100).toFixed(2)} percentage points`}
                        >
                          {deltaText(data.summary.delta.errorRate, (n) => `${(n * 100).toFixed(2)} pp`)}
                        </span>
                        {deltaText(data.summary.delta.p95Median, (n) => `${(n * 100).toFixed(0)}%`) ? (
                          <span
                            className={`delta-pill alert-tri mono ${data.summary.delta.p95Median! > 0 ? "is-bad" : "is-good"}`}
                            aria-label={`latency ${data.summary.delta.p95Median! > 0 ? "up" : "down"} ${(Math.abs(data.summary.delta.p95Median!) * 100).toFixed(0)}%`}
                          >
                            {deltaText(data.summary.delta.p95Median, (n) => `${(n * 100).toFixed(0)}%`)}
                          </span>
                        ) : null}
                      </span>
                    ) : null}
                  </div>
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
              <article className="kpi kpi-hero rise reveal-3">
                <div className="hero-top">
                  <h2>Error rate</h2>
                  {deltaText(data.summary.delta.errorRate, (n) => `${(n * 100).toFixed(2)} pp`) ? (
                    <span className="delta-pill delta-on-hero mono">
                      {deltaText(data.summary.delta.errorRate, (n) => `${(n * 100).toFixed(2)} pp`)}
                    </span>
                  ) : null}
                </div>
                <p className="kpi-value">
                  <TextMorph>
                    {kpiHover?.field === "errorRate" && data.trend[kpiHover.index]?.errorRate != null
                      ? fmtPct(data.trend[kpiHover.index]!.errorRate!)
                      : fmtPct(data.summary.errorRate)}
                  </TextMorph>
                </p>
                <p className="hero-note">last 7 days vs prior 7 days · {humanRange(scopedFrom, scopedTo)}</p>
                {data.trend.length >= 2 ? (
                  <AreaChart
                    values={data.trend.map((t) => t.errorRate)}
                    dates={data.trend.map((t) => t.date)}
                    label={`Daily error rate, ${data.trend[0]!.date} to ${data.trend[data.trend.length - 1]!.date}`}
                    variant="hero"
                    formatValue={(v) => fmtPct(v)}
                    onHover={(i) => setKpiHover(i === null ? null : { field: "errorRate", index: i })}
                  />
                ) : null}
              </article>
              <article className="kpi rise reveal-4">
                <div className="kpi-head">
                  <h2>Latency (median p95)</h2>
                  {deltaText(data.summary.delta.p95Median, (n) => `${(n * 100).toFixed(0)}%`) ? (
                    <span
                      className={`delta-pill mono ${data.summary.delta.p95Median! > 0 ? "is-bad" : "is-good"}`}
                      aria-label={`latency ${data.summary.delta.p95Median! > 0 ? "up" : "down"} ${(Math.abs(data.summary.delta.p95Median!) * 100).toFixed(0)}% in the last 7 days`}
                    >
                      {deltaText(data.summary.delta.p95Median, (n) => `${(n * 100).toFixed(0)}%`)}
                    </span>
                  ) : null}
                </div>
                <p className="kpi-value">
                  <TextMorph>
                    {kpiHover?.field === "p95" && data.trend[kpiHover.index]?.p95 != null
                      ? `${Math.round(data.trend[kpiHover.index]!.p95!)} ms`
                      : data.summary.p95Median === null
                        ? "—"
                        : `${Math.round(data.summary.p95Median)} ms`}
                  </TextMorph>
                </p>
                {data.trend.length >= 2 ? (
                  <AreaChart
                    values={data.trend.map((t) => t.p95)}
                    dates={data.trend.map((t) => t.date)}
                    label={`Daily median p95 latency, ${data.trend[0]!.date} to ${data.trend[data.trend.length - 1]!.date}`}
                    variant="card"
                    formatValue={(v) => `${Math.round(v)} ms`}
                    onHover={(i) => setKpiHover(i === null ? null : { field: "p95", index: i })}
                  />
                ) : null}
              </article>
              <article className="kpi rise reveal-5">
                <div className="kpi-head">
                  <h2>Spend</h2>
                  {deltaText(data.summary.delta.spend, (n) => `${(n * 100).toFixed(1)}%`) ? (
                    <span className={`delta-pill mono ${data.summary.delta.spend! > 0 ? "is-bad" : "is-good"}`}>
                      {deltaText(data.summary.delta.spend, (n) => `${(n * 100).toFixed(1)}%`)}
                    </span>
                  ) : null}
                </div>
                <p className="kpi-value">
                  <TextMorph>
                    {kpiHover?.field === "cost" && data.trend[kpiHover.index]
                      ? fmtMoney(data.trend[kpiHover.index]!.cost)
                      : fmtMoney(data.summary.cost)}
                  </TextMorph>
                </p>
                {data.trend.length >= 2 ? (
                  <AreaChart
                    values={data.trend.map((t) => t.cost)}
                    dates={data.trend.map((t) => t.date)}
                    label={`Daily spend, ${data.trend[0]!.date} to ${data.trend[data.trend.length - 1]!.date}`}
                    variant="card"
                    formatValue={(v) => fmtMoney(v)}
                    onHover={(i) => setKpiHover(i === null ? null : { field: "cost", index: i })}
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
                    {serviceLabel(s)}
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
              placeholder="Name or Region"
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
              aria-label={`${qualityLines.length} Entries Cleaned: ${qualityLines.join(". ")}`}
            >
              {qualityLines.length} Entries Cleaned
            </button>
            <div
              id="quality-popover"
              popover="auto"
              className="quality-popover"
              role="dialog"
              aria-label="cleaned entries"
            >
              <ul>
                {qualityLines.map((text, i) => (
                  <li key={i} className="mono">
                    {text}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          {loading ? <p aria-live="polite">updating…</p> : null}
          {error ? (
            <p role="alert" className="error">
              {error}{" "}
              <button type="button" className="retry-btn" onClick={() => void fetchData(applied)}>
                retry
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
                <caption className="sr-only">per-service usage for the selected period, worst first</caption>
                <thead>
                  <tr>
                    <th scope="col">Service</th>
                    <th scope="col">Requests</th>
                    <th scope="col">Errors</th>
                    <th scope="col">Error rate</th>
                    <th scope="col">P95 latency</th>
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
                        no services match these filters. try clearing the search or widening the dates.
                      </td>
                    </tr>
                  ) : (
                    data.services.map((svc) => {
                      const isOpen = expanded === svc.service;
                      const toggle = () => setExpanded((prev) => (prev === svc.service ? null : svc.service));
                      const own = data.rows.filter((r) => r.service === svc.service);
                      const errFirst = own[0]?.requests ? own[0].errors / own[0].requests : null;
                      const errLastRow = own[own.length - 1];
                      const errLast =
                        errLastRow && errLastRow.requests > 0 ? errLastRow.errors / errLastRow.requests : null;
                      const onset = svc.insight.kind === "degrading" ? svc.insight.since : undefined;
                      return (
                        <Fragment key={svc.service}>
                          <tr
                            data-status={svc.status}
                            id={`svc-row-${svc.service}`}
                            className={flash === svc.service ? "row-flash" : undefined}
                          >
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
                              <span className={`badge badge-${svc.status}`}>
                                {svc.status === "degrading" ? "Getting worse" : "Steady"}
                              </span>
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
                                <span className="trend-chev" aria-hidden="true">
                                  ▾
                                </span>{" "}
                                {isOpen ? "Hide trend" : "Show trend"}
                              </button>
                            </td>
                          </tr>
                          {isOpen ? (
                            <tr className="trend-row">
                              <td colSpan={8}>
                                <div id={`trend-${svc.service}`} className="trend-shelf">
                                  <div className="trend-grid">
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
                                          {own[0] ? fmtDate(own[0].date) : ""} –{" "}
                                          {errLastRow ? fmtDate(errLastRow.date) : ""}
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
                                          {own[0] ? fmtDate(own[0].date) : ""} –{" "}
                                          {errLastRow ? fmtDate(errLastRow.date) : ""}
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
          <summary>
            <span aria-hidden="true" className="raw-chev">
              ▸
            </span>{" "}
            all rows ({data.rows.length})
          </summary>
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
                  <th scope="col">P95</th>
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
