import { useMemo, useState } from "react";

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
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ts = Date.UTC(year, month - 1, day);
  return Number.isNaN(ts) ? null : ts;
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

  const toggleMember = (uid) => {
    setHiddenUuids((prev) => ({
      ...prev,
      [uid]: !prev[uid],
    }));
  };

  // Build per-member daily progression series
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
            date: entry.date.slice(0, 10),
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

      const points = Array.from(byDay.values()).sort((a, b) => a.ts - b.ts);
      // Ensure monotonic cumulative progression if older dates had out-of-order entries
      let runningMax = 0;
      const monotonicPoints = points.map((pt) => {
        runningMax = Math.max(runningMax, pt.maxPlate);
        return {
          ...pt,
          plate: runningMax,
        };
      });

      return {
        uuid: member.uuid,
        displayName: member.display_name || "Player",
        isMe: Boolean(currentUserId && member.uuid === currentUserId),
        color,
        points: monotonicPoints,
      };
    });

    const visibleSeries = series.filter((s) => !hiddenUuids[s.uuid]);

    const allTimestampsSet = new Set();
    let maxPlate = 0;
    for (const s of visibleSeries) {
      for (const pt of s.points) {
        allTimestampsSet.add(pt.ts);
        if (pt.plate > maxPlate) maxPlate = pt.plate;
      }
    }

    const allTimestamps = Array.from(allTimestampsSet).sort((a, b) => a - b);

    let minTs = allTimestamps.length > 0 ? allTimestamps[0] : 0;
    let maxTs =
      allTimestamps.length > 0 ? allTimestamps[allTimestamps.length - 1] : 0;

    // Pad X-axis if all finds occurred on a single day
    if (allTimestamps.length === 1) {
      minTs -= MS_PER_DAY;
      maxTs += MS_PER_DAY;
    }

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

  // SVG dimensions
  const width = 760;
  const height = compact ? 220 : 280;
  const pad = { top: 18, right: 24, bottom: 38, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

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

  // X-axis ticks (up to 6 evenly spaced dates)
  const xTicks = useMemo(() => {
    if (!chartData.hasVisibleData) return [];
    if (chartData.allTimestamps.length === 1) {
      return [chartData.allTimestamps[0]];
    }
    const count = Math.min(6, Math.max(2, chartData.allTimestamps.length));
    const span = chartData.maxTs - chartData.minTs;
    const ticks = [];
    for (let i = 0; i < count; i++) {
      ticks.push(Math.round(chartData.minTs + (span / (count - 1)) * i));
    }
    return ticks;
  }, [chartData]);

  // Nearest-date hover handler
  const handleMouseMove = (e) => {
    if (!chartData.hasVisibleData) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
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
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Progression Over Time
          </h3>
          <p className="text-xs text-slate-400">
            Highest plate spotted by date across league members
          </p>
        </div>

        {chartData.hasAnyData && (
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setFullScale(false)}
              className={`rounded-md px-2.5 py-1 transition ${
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
              className={`rounded-md px-2.5 py-1 transition ${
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
          <div className="relative rounded-lg border border-slate-200/80 bg-white p-2 sm:p-3">
            {!chartData.hasVisibleData ? (
              <div className="flex h-40 items-center justify-center text-xs text-slate-400">
                Select at least one member below to display their progression.
              </div>
            ) : (
              <svg
                viewBox={`0 0 ${width} ${height}`}
                className="h-auto w-full select-none overflow-visible"
                role="img"
                aria-label="League member plate progression line graph"
                onMouseMove={handleMouseMove}
                onMouseLeave={() => setHoveredTs(null)}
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
                        y={pad.top + plotH + 20}
                        textAnchor="middle"
                        className="fill-slate-400 text-[11px]"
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

                  const pathD = s.points
                    .map(
                      (pt, i) =>
                        `${i === 0 ? "M" : "L"} ${getX(pt.ts).toFixed(1)} ${getY(pt.plate).toFixed(1)}`,
                    )
                    .join(" ");

                  return (
                    <g key={s.uuid}>
                      {s.points.length > 1 && (
                        <path
                          d={pathD}
                          fill="none"
                          stroke={s.color}
                          strokeWidth={s.isMe ? 3 : 2.25}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          opacity={0.92}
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

            {/* Hover Tooltip Banner */}
            {hoveredTs !== null && hoverDetails.length > 0 && (
              <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <div className="mb-1.5 font-bold text-slate-700">
                  {formatFullDate(hoveredTs)}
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
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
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
