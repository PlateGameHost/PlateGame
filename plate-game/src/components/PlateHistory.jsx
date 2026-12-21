import { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import { PlateAdder } from "./PlateAdder";
import { LeagueMemberPlateDisplay } from "./LeagueMemberPlateDisplay";
import { LeagueProgressionChart } from "./LeagueProgressionChart";
import { LicensePlateBadge } from "./LicensePlateBadge";
import { api } from "../utils/api";

function computeNextPlateFromRows(rows) {
  if (!rows || rows.length === 0) {
    return { nextPlate: "001", lastPlate: null, completed: false, highestNum: 0 };
  }
  let highestNum = 0;
  let lastPlate = null;
  for (const r of rows) {
    const num = parseInt(r.plate_num, 10);
    if (!Number.isNaN(num) && num > highestNum) {
      highestNum = num;
      lastPlate = r;
    }
  }
  const completed = highestNum >= 999;
  const nextPlate = completed ? null : String(highestNum + 1).padStart(3, "0");
  return { nextPlate, lastPlate, completed, highestNum };
}

export const PlateHistory = ({ uuid, onPlateChange }) => {
  const [rows, setRows] = useState([]);
  const [leagues, setLeagues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sort, setSort] = useState({ column: "plate_num", ascending: false });
  const [undoing, setUndoing] = useState(false);

  const loadData = useCallback(async () => {
    if (!uuid) return;
    setLoading(true);
    setError("");
    try {
      const [historyData, leaguesData] = await Promise.all([
        api.getPlateHistory(uuid),
        api.getUserLeagues(uuid),
      ]);
      setRows(Array.isArray(historyData) ? historyData : []);
      setLeagues(Array.isArray(leaguesData?.leagues) ? leaguesData.leagues : []);
    } catch (err) {
      setError(err.message || "Could not load your plate history.");
    } finally {
      setLoading(false);
    }
  }, [uuid]);

  useEffect(() => {
    if (!uuid) return;
    let cancelled = false;
    Promise.all([api.getPlateHistory(uuid), api.getUserLeagues(uuid)])
      .then(([historyData, leaguesData]) => {
        if (cancelled) return;
        setError("");
        setRows(Array.isArray(historyData) ? historyData : []);
        setLeagues(
          Array.isArray(leaguesData?.leagues) ? leaguesData.leagues : [],
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || "Could not load your plate history.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [uuid]);

  const { nextPlate, lastPlate, completed } = useMemo(
    () => computeNextPlateFromRows(rows),
    [rows],
  );

  const previousPlateDate = useMemo(() => {
    if (!lastPlate?.date) return "";
    // Only pass valid YYYY-MM-DD as min date
    return /^\d{4}-\d{2}-\d{2}$/.test(lastPlate.date) ? lastPlate.date : "";
  }, [lastPlate]);

  const handlePlateAdded = async (newPlate) => {
    setRows((prev) => [...prev, newPlate]);
    if (onPlateChange) {
      await onPlateChange();
    }
    // Refresh leagues so your updated target plate reflects immediately
    try {
      const leaguesData = await api.getUserLeagues(uuid);
      setLeagues(Array.isArray(leaguesData?.leagues) ? leaguesData.leagues : []);
    } catch {
      // Non-blocking refresh
    }
  };

  const handleUndoLast = async () => {
    if (!lastPlate) return;
    const confirmed = window.confirm(
      `Undo plate ${lastPlate.plate_num}? This will remove your most recently logged plate.`,
    );
    if (!confirmed) return;

    setUndoing(true);
    try {
      await api.deleteLastPlate(uuid);
      await loadData();
      if (onPlateChange) {
        await onPlateChange();
      }
    } catch (err) {
      setError(err.message || "Could not undo plate.");
    } finally {
      setUndoing(false);
    }
  };

  const toggleSort = (column) => {
    setSort((prev) => ({
      column,
      ascending: prev.column === column ? !prev.ascending : true,
    }));
  };

  const filteredAndSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? rows.filter(
          (row) =>
            String(row.plate_num || "")
              .toLowerCase()
              .includes(q) ||
            String(row.notes || "")
              .toLowerCase()
              .includes(q) ||
            String(row.date || "")
              .toLowerCase()
              .includes(q),
        )
      : rows;

    return [...filtered].sort((a, b) => {
      const valA = String(a[sort.column] || "");
      const valB = String(b[sort.column] || "");
      const cmp = valA.localeCompare(valB, undefined, { numeric: true });
      return sort.ascending ? cmp : -cmp;
    });
  }, [rows, searchQuery, sort]);

  const featuredLeague = leagues[0] || null;
  const pct = ((rows.length / 999) * 100).toFixed(1);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Hero Section: Current Target Plate + Quick Log Form */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col items-center justify-between rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs lg:col-span-5">
          <div className="w-full">
            <span className="inline-block rounded-full bg-blue-50 px-3 py-1 text-xs font-bold uppercase tracking-wider text-blue-700">
              {completed ? "Challenge Complete" : "Currently Hunting"}
            </span>
            <h1 className="mt-2 text-lg font-extrabold text-slate-900">
              {completed
                ? "All 999 Plates Spotted!"
                : "Find this plate number next"}
            </h1>
          </div>

          <div className="my-5">
            <LicensePlateBadge
              plateNum={nextPlate}
              completed={completed}
              size="lg"
            />
          </div>

          <div className="w-full space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>{rows.length} of 999 found</span>
              <span>{pct}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all ${
                  completed ? "bg-amber-500" : "bg-blue-600"
                }`}
                style={{
                  width: `${Math.min(100, Math.max((rows.length / 999) * 100, rows.length > 0 ? 1.5 : 0))}%`,
                }}
              />
            </div>
            {lastPlate && (
              <p className="pt-1 text-xs text-slate-500">
                Last found:{" "}
                <span className="font-mono font-bold text-slate-700">
                  {lastPlate.plate_num}
                </span>
                {lastPlate.date ? ` on ${lastPlate.date}` : ""}
              </p>
            )}
          </div>
        </div>

        <div className="lg:col-span-7">
          <PlateAdder
            uuid={uuid}
            currentPlate={nextPlate}
            completed={completed}
            previousPlateDate={previousPlateDate}
            onPlateAdded={handlePlateAdded}
          />
        </div>
      </section>

      {/* Featured League Preview */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                {featuredLeague
                  ? featuredLeague.league_name
                  : "Compete in a League"}
              </h2>
              {featuredLeague?.is_favourite && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                  ★ Favourite
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              {featuredLeague
                ? `${featuredLeague.member_count} member${featuredLeague.member_count === 1 ? "" : "s"} — see which plate everyone is hunting right now`
                : "Create or join a league to track what plate your friends are looking for."}
            </p>
          </div>

          <Link
            to="/leagues"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-blue-700 hover:border-blue-200 hover:bg-blue-50 transition"
          >
            {leagues.length > 1
              ? `View All ${leagues.length} Leagues →`
              : "Manage Leagues →"}
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
          </div>
        ) : featuredLeague && featuredLeague.members.length > 0 ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {featuredLeague.members.map((member, idx) => (
                <LeagueMemberPlateDisplay
                  key={member.uuid}
                  member={member}
                  currentUserId={uuid}
                  rank={idx + 1}
                  compact
                />
              ))}
            </div>
            <LeagueProgressionChart
              key={featuredLeague.league_id}
              members={featuredLeague.members}
              currentUserId={uuid}
              compact
            />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center">
            <p className="text-sm font-semibold text-slate-700">
              You aren&apos;t in any leagues yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Start a league with friends and share an invite link, or open a
              friend&apos;s link to join.
            </p>
            <Link
              to="/leagues"
              className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 transition"
            >
              Go to Leagues
            </Link>
          </div>
        )}
      </section>

      {/* Plate Find History Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5 sm:px-6">
          <div>
            <h2 className="text-base font-bold text-slate-900">Find History</h2>
            <p className="text-xs text-slate-500">
              {rows.length} plate{rows.length === 1 ? "" : "s"} logged in order
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search plate # or notes..."
              className="w-52 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
            />
            {lastPlate && (
              <button
                type="button"
                onClick={handleUndoLast}
                disabled={undoing}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 transition"
              >
                {undoing ? "Undoing..." : `Undo #${lastPlate.plate_num}`}
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Loading plate history...
          </div>
        ) : filteredAndSortedRows.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-slate-700">
              {rows.length === 0
                ? "No plates logged yet — go spot 001!"
                : "No plates match your search."}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {rows.length === 0
                ? "Use the form above whenever you spot the next plate number."
                : "Try clearing the search filter."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("plate_num")}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Plate #
                      {sort.column === "plate_num" && (
                        <span>{sort.ascending ? "↑" : "↓"}</span>
                      )}
                    </button>
                  </th>
                  <th className="px-5 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("date")}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Date
                      {sort.column === "date" && (
                        <span>{sort.ascending ? "↑" : "↓"}</span>
                      )}
                    </button>
                  </th>
                  <th className="px-5 py-3">Notes</th>
                  <th className="px-5 py-3 text-right">Photo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAndSortedRows.map((row) => {
                  const hasValidUrl =
                    typeof row.img === "string" &&
                    /^https?:\/\//i.test(row.img);
                  return (
                    <tr
                      key={row.plate_num}
                      className="hover:bg-slate-50/80 transition"
                    >
                      <td className="px-5 py-3">
                        <LicensePlateBadge plateNum={row.plate_num} size="xs" />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 font-medium text-slate-700">
                        {row.date || "—"}
                      </td>
                      <td className="max-w-md px-5 py-3 text-slate-600">
                        {row.notes || (
                          <span className="text-slate-300">No notes</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right">
                        {hasValidUrl ? (
                          <a
                            href={row.img}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            View Photo ↗
                          </a>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
};
