import { useEffect, useMemo, useRef, useState } from "react";

const LINE_COLORS = [
  "#2563eb", // blue-600
  "#dc2626", // red-600
  "#059669", // emerald-600
  "#d97706", // amber-600
  "#7c3aed", // violet-600
  "#db2777", // pink-600
  "#0891b2", // cyan-600
  "#4f46e5", // indigo-600
  "#ea580c", // orange-600
  "#65a30d", // lime-600
];

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseIsoDayUtc(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD or YYYY-M-D (with optional time suffix) or YYYY/MM/DD
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const ts = Date.UTC(year, month - 1, day);
      return Number.isNaN(ts) ? null : ts;
    }
  }

  // MM/DD/YYYY
  const usMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (usMatch) {
    const month = Number(usMatch[1]);
    const day = Number(usMatch[2]);
    const year = Number(usMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const ts = Date.UTC(year, month - 1, day);
      return Number.isNaN(ts) ? null : ts;
    }
  }

  // Fallback for other valid date strings (e.g. "Oct 25, 2026")
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }

  return null;
}

function formatShortDate(ts) {
  return new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatFullDate(ts) {
  return new Date(ts).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function computeNiceYMax(maxVal) {
  if (maxVal <= 10) return 10;
  if (maxVal <= 25) return 25;
  if (maxVal <= 50) return 50;
  if (maxVal <= 100) return Math.ceil(maxVal / 20) * 20;
  if (maxVal <= 250) return Math.ceil(maxVal / 50) * 50;
  if (maxVal <= 999) return Math.min(999, Math.ceil(maxVal / 100) * 100);
  return 999;
}

/**
 * Interactive SVG line graph plotting each league member's plate progression
 * over time (date spotted vs highest plate number reached).
 */
export function LeagueProgressionChart({
  members = [],
  currentUserId,
  compact = false,
}) {
  const [hiddenUuids, setHiddenUuids] = useState({});
  const [fullScale, setFullScale] = useState(false);
  const [hoveredTs, setHoveredTs] = useState(null);
  const [containerWidth, setContainerWidth] = useState(640);
  const chartBoxRef = useRef(null);

  const toggleMember = (uid) => {
    setHiddenUuids((prev) => ({
      ...prev,
      [uid]: !prev[uid],
    }));
  };

  // Build per-member retroactive cumulative progression series across all dated plate finds
  const chartData = useMemo(() => {
    const series = members.map((member, idx) => {
      const color = LINE_COLORS[idx % LINE_COLORS.length];
      const byDay = new Map();

      const rawList = Array.isArray(member.progression)
        ? member.progression
        : [];

      for (const entry of rawList) {
        const ts = parseIsoDayUtc(entry.date);
        const plateNum = Number(entry.plate_num);
        if (ts === null || Number.isNaN(plateNum)) continue;

        const existing = byDay.get(ts);
        if (!existing) {
          byDay.set(ts, {
            ts,
            date: new Date(ts).toISOString().slice(0, 10),
            maxPlate: plateNum,
            minPlate: plateNum,
            count: 1,
          });
        } else {
          existing.maxPlate = Math.max(existing.maxPlate, plateNum);
          existing.minPlate = Math.min(existing.minPlate, plateNum);
          existing.count += 1;
        }
      }

      const days = Array.from(byDay.values()).sort((a, b) => a.ts - b.ts);
      // Cumulative plates spotted chronologically by date:
      // equals highest plate reached when logged in chronological order, and
      // stays accurate (never collapsing into a flat line) even with legacy/out-of-order dates.
      let runningTotal = 0;
      const cumulativePoints = days.map((pt) => {
        runningTotal += pt.count;
        return {
          ...pt,
          plate: runningTotal,
        };
      });

      return {
        uuid: member.uuid,
        displayName: member.display_name || "Player",
        isMe: Boolean(currentUserId && member.uuid === currentUserId),
        color,
        points: cumulativePoints,
        startAnchorTs:
          cumulativePoints.length > 0
            ? cumulativePoints[0].ts - MS_PER_DAY
            : null,
      };
    });

    const visibleSeries = series.filter((s) => !hiddenUuids[s.uuid]);

    const allTimestampsSet = new Set();
    let maxPlate = 0;
    let earliestStartTs = null;
    for (const s of visibleSeries) {
      if (
        s.startAnchorTs !== null &&
        (earliestStartTs === null || s.startAnchorTs < earliestStartTs)
      ) {
        earliestStartTs = s.startAnchorTs;
      }
      for (const pt of s.points) {
        allTimestampsSet.add(pt.ts);
        if (pt.plate > maxPlate) maxPlate = pt.plate;
      }
    }

    const allTimestamps = Array.from(allTimestampsSet).sort((a, b) => a - b);

    const minTs =
      earliestStartTs !== null
        ? earliestStartTs
        : allTimestamps.length > 0
          ? allTimestamps[0] - MS_PER_DAY
          : 0;
    const maxTs =
      allTimestamps.length > 0 ? allTimestamps[allTimestamps.length - 1] : 0;

    const yMax = fullScale ? 999 : computeNiceYMax(maxPlate);

    return {
      series,
      visibleSeries,
      allTimestamps,
      minTs,
      maxTs,
      yMax,
      hasAnyData: series.some((s) => s.points.length > 0),
      hasVisibleData: allTimestamps.length > 0,
    };
  }, [members, currentUserId, hiddenUuids, fullScale]);

  useEffect(() => {
    const el = chartBoxRef.current;
    if (!el) return;

    const updateWidth = () => {
      const measured = Math.round(el.getBoundingClientRect().width);
      if (measured > 0) {
        setContainerWidth(Math.max(260, Math.min(760, measured)));
      }
    };

    updateWidth();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, [chartData.hasAnyData]);

  // Responsive SVG dimensions (1:1 CSS pixels so labels stay readable on mobile)
  const isNarrow = containerWidth < 460;
  const width = containerWidth;
  const height = compact ? (isNarrow ? 190 : 220) : isNarrow ? 225 : 280;
  const pad = isNarrow
    ? { top: 16, right: 16, bottom: 34, left: 38 }
    : { top: 18, right: 24, bottom: 38, left: 48 };
  const plotW = Math.max(100, width - pad.left - pad.right);
  const plotH = Math.max(80, height - pad.top - pad.bottom);

  const getX = (ts) => {
    const span = chartData.maxTs - chartData.minTs;
    if (span <= 0) return pad.left + plotW / 2;
    return pad.left + ((ts - chartData.minTs) / span) * plotW;
  };

  const getY = (plate) => {
    if (chartData.yMax <= 0) return pad.top + plotH;
    return pad.top + plotH - (plate / chartData.yMax) * plotH;
  };

  // Y-axis ticks (5 evenly spaced)
  const yTicks = useMemo(() => {
    const steps = 4;
    const ticks = [];
    for (let i = 0; i <= steps; i++) {
      const val = Math.round((chartData.yMax / steps) * i);
      ticks.push(val);
    }
    return ticks;
  }, [chartData.yMax]);

  // X-axis ticks (fewer ticks on narrow screens so date labels never collide)
  const xTicks = useMemo(() => {
    if (!chartData.hasVisibleData) return [];
    const span = chartData.maxTs - chartData.minTs;
    if (span <= 0) {
      return [chartData.maxTs];
    }
    const spanDays = Math.max(1, Math.round(span / MS_PER_DAY));
    const maxTicks = isNarrow ? 3 : 6;
    const count = Math.min(maxTicks, spanDays + 1);
    const ticks = [];
    const seenLabels = new Set();
    for (let i = 0; i < count; i++) {
      const rawTs = chartData.minTs + (span / (count - 1)) * i;
      const dayTs = Math.round(rawTs / MS_PER_DAY) * MS_PER_DAY;
      const label = formatShortDate(dayTs);
      if (!seenLabels.has(label)) {
        seenLabels.add(label);
        ticks.push(dayTs);
      }
    }
    return ticks;
  }, [chartData, isNarrow]);

  // Nearest-date pointer/touch handler
  const updateHoveredFromClientX = (clientX, rect) => {
    if (!chartData.hasVisibleData || !rect || rect.width <= 0) return;
    const relX = ((clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(pad.left, Math.min(pad.left + plotW, relX));
    const ratio = (clampedX - pad.left) / plotW;
    const targetTs =
      chartData.minTs + ratio * (chartData.maxTs - chartData.minTs);

    let closest = chartData.allTimestamps[0];
    let bestDist = Math.abs(closest - targetTs);
    for (const ts of chartData.allTimestamps) {
      const dist = Math.abs(ts - targetTs);
      if (dist < bestDist) {
        bestDist = dist;
        closest = ts;
      }
    }
    setHoveredTs(closest);
  };

  const handlePointerDown = (e) => {
    updateHoveredFromClientX(e.clientX, e.currentTarget.getBoundingClientRect());
  };

  const handlePointerMove = (e) => {
    if (e.pointerType === "touch" && !e.isPrimary) return;
    updateHoveredFromClientX(e.clientX, e.currentTarget.getBoundingClientRect());
  };

  const handlePointerLeave = (e) => {
    if (e.pointerType === "mouse") {
      setHoveredTs(null);
    }
  };

  // Build hover readout per visible member at hoveredTs
  const hoverDetails = useMemo(() => {
    if (hoveredTs === null) return [];
    return chartData.visibleSeries
      .map((s) => {
        let exact = null;
        let latestAtOrBefore = null;
        for (const pt of s.points) {
          if (pt.ts === hoveredTs) {
            exact = pt;
            latestAtOrBefore = pt;
            break;
          }
          if (pt.ts < hoveredTs) {
            latestAtOrBefore = pt;
          } else {
            break;
          }
        }
        return {
          ...s,
          exact,
          current: latestAtOrBefore,
        };
      })
      .filter((item) => item.current !== null)
      .sort((a, b) => b.current.plate - a.current.plate);
  }, [hoveredTs, chartData.visibleSeries]);

  if (members.length === 0) {
    return null;
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Progression Over Time
          </h3>
          <p className="text-xs text-slate-400">
            Retroactive progression based on all logged plate dates
          </p>
        </div>

        {chartData.hasAnyData && (
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setFullScale(false)}
              className={`min-h-[32px] rounded-md px-2.5 py-1 transition sm:min-h-0 ${
                !fullScale
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Auto Zoom
            </button>
            <button
              type="button"
              onClick={() => setFullScale(true)}
              className={`min-h-[32px] rounded-md px-2.5 py-1 transition sm:min-h-0 ${
                fullScale
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              0–999 Scale
            </button>
          </div>
        )}
      </div>

      {!chartData.hasAnyData ? (
        <div className="flex h-32 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-white px-4 text-center text-xs text-slate-500">
          No dated plate finds logged in this league yet. Once members log
          plates, their progression lines will appear here.
        </div>
      ) : (
        <>
          <div
            ref={chartBoxRef}
            className="relative rounded-lg border border-slate-200/80 bg-white p-2 sm:p-3"
          >
            {!chartData.hasVisibleData ? (
              <div className="flex h-40 items-center justify-center text-xs text-slate-400">
                Select at least one member below to display their progression.
              </div>
            ) : (
              <svg
                viewBox={`0 0 ${width} ${height}`}
                className="h-auto w-full touch-pan-y select-none overflow-visible"
                role="img"
                aria-label="League member plate progression line graph"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerLeave={handlePointerLeave}
              >
                {/* Horizontal gridlines & Y labels */}
                {yTicks.map((val) => {
                  const y = getY(val);
                  return (
                    <g key={`y-${val}`}>
                      <line
                        x1={pad.left}
                        y1={y}
                        x2={pad.left + plotW}
                        y2={y}
                        stroke="#e2e8f0"
                        strokeDasharray={val === 0 ? undefined : "3 3"}
                      />
                      <text
                        x={pad.left - 8}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-400 text-[11px] font-mono"
                      >
                        {String(val).padStart(3, "0")}
                      </text>
                    </g>
                  );
                })}

                {/* X-axis date ticks */}
                {xTicks.map((ts, idx) => {
                  const x = getX(ts);
                  const anchor =
                    xTicks.length > 1 && idx === 0
                      ? "start"
                      : xTicks.length > 1 && idx === xTicks.length - 1
                        ? "end"
                        : "middle";
                  return (
                    <g key={`x-${ts}-${idx}`}>
                      <line
                        x1={x}
                        y1={pad.top + plotH}
                        x2={x}
                        y2={pad.top + plotH + 4}
                        stroke="#cbd5e1"
                      />
                      <text
                        x={x}
                        y={pad.top + plotH + 18}
                        textAnchor={anchor}
                        className="fill-slate-400 text-[10px] sm:text-[11px]"
                      >
                        {formatShortDate(ts)}
                      </text>
                    </g>
                  );
                })}

                {/* Hover vertical guide line */}
                {hoveredTs !== null && (
                  <line
                    x1={getX(hoveredTs)}
                    y1={pad.top}
                    x2={getX(hoveredTs)}
                    y2={pad.top + plotH}
                    stroke="#94a3b8"
                    strokeWidth="1.25"
                    strokeDasharray="4 3"
                  />
                )}

                {/* Member lines & data points */}
                {chartData.visibleSeries.map((s) => {
                  if (s.points.length === 0) return null;

                  const lineNodes = [
                    { ts: s.startAnchorTs, plate: 0 },
                    ...s.points,
                  ];

                  const pathD = lineNodes
                    .map(
                      (pt, i) =>
                        `${i === 0 ? "M" : "L"} ${getX(pt.ts).toFixed(1)} ${getY(pt.plate).toFixed(1)}`,
                    )
                    .join(" ");

                  const lastPt = s.points[s.points.length - 1];
                  const hasCarryForward = lastPt.ts < chartData.maxTs;

                  return (
                    <g key={s.uuid}>
                      <path
                        d={pathD}
                        fill="none"
                        stroke={s.color}
                        strokeWidth={s.isMe ? 3 : 2.25}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={0.92}
                      />
                      {hasCarryForward && (
                        <line
                          x1={getX(lastPt.ts)}
                          y1={getY(lastPt.plate)}
                          x2={getX(chartData.maxTs)}
                          y2={getY(lastPt.plate)}
                          stroke={s.color}
                          strokeWidth={s.isMe ? 2.25 : 1.75}
                          strokeDasharray="4 4"
                          opacity={0.55}
                        />
                      )}
                      {s.points.map((pt) => {
                        const isHovered = hoveredTs === pt.ts;
                        return (
                          <circle
                            key={`${s.uuid}-${pt.ts}`}
                            cx={getX(pt.ts)}
                            cy={getY(pt.plate)}
                            r={isHovered ? 5.5 : s.points.length === 1 ? 4.5 : 3.25}
                            fill={s.color}
                            stroke="#ffffff"
                            strokeWidth={isHovered ? 2 : 1.5}
                          />
                        );
                      })}
                    </g>
                  );
                })}
              </svg>
            )}

            {/* Hover / Tap Tooltip Banner */}
            {hoveredTs !== null && hoverDetails.length > 0 ? (
              <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-700">
                    {formatFullDate(hoveredTs)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setHoveredTs(null)}
                    className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 sm:hidden"
                    aria-label="Clear selected date"
                  >
                    Done
                  </button>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {hoverDetails.map((item) => (
                    <div key={item.uuid} className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="font-semibold text-slate-800">
                        {item.displayName}
                        {item.isMe ? " (You)" : ""}:
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        #{String(item.current.plate).padStart(3, "0")}
                      </span>
                      {item.exact ? (
                        <span className="text-[11px] font-medium text-emerald-700">
                          (+{item.exact.count} spotted)
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          (as of date)
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              chartData.hasVisibleData && (
                <p className="mt-1.5 text-center text-[11px] text-slate-400 sm:hidden">
                  Tap or slide across the chart to inspect a date
                </p>
              )
            )}
          </div>

          {/* Interactive Member Legend */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {chartData.series.map((s) => {
              const hidden = Boolean(hiddenUuids[s.uuid]);
              const latest =
                s.points.length > 0
                  ? String(s.points[s.points.length - 1].plate).padStart(3, "0")
                  : "—";
              return (
                <button
                  key={s.uuid}
                  type="button"
                  onClick={() => toggleMember(s.uuid)}
                  title={
                    hidden
                      ? `Show ${s.displayName}`
                      : `Hide ${s.displayName}`
                  }
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition sm:min-h-0 ${
                    hidden
                      ? "border-slate-200 bg-slate-100 text-slate-400 line-through"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{
                      backgroundColor: hidden ? "#cbd5e1" : s.color,
                    }}
                  />
                  <span>
                    {s.displayName}
                    {s.isMe ? " (You)" : ""}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {latest}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

export default LeagueProgressionChart;
