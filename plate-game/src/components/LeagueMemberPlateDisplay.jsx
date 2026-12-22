import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../utils/api";
import { LicensePlateBadge } from "./LicensePlateBadge";
import { PhotoLightbox } from "./PhotoLightbox";

const INITIAL_VISIBLE_PLATES = 40;
const LOAD_MORE_STEP = 40;

function formatRelativeTimeAgo(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return "";
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return "";

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const findUtc = Date.UTC(year, month - 1, day);
  if (Number.isNaN(findUtc)) return "";

  const now = new Date();
  const todayUtc = Date.UTC(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  const diffDays = Math.floor((todayUtc - findUtc) / (24 * 60 * 60 * 1000));
  if (diffDays < 0) return "";
  if (diffDays === 0) return "today";
  if (diffDays === 1) return "1 day ago";
  if (diffDays < 30) return `${diffDays} days ago`;
  if (diffDays < 365) {
    const months = Math.floor(diffDays / 30);
    return months === 1 ? "1 month ago" : `${months} months ago`;
  }
  const years = Math.floor(diffDays / 365);
  return years === 1 ? "1 year ago" : `${years} years ago`;
}

/**
 * Displays a league member along with their progress and the exact 3-digit
 * license plate they are currently looking for (001-999).
 *
 * Accepts either a pre-loaded `member` object (preferred, avoids N+1 fetches)
 * or a `uuid` prop for standalone lookups.
 * When `expandable` is true, users can expand the card to browse this member's
 * full plate history (lazy-loaded on demand).
 */
export const LeagueMemberPlateDisplay = ({
  member: preloadedMember,
  uuid,
  currentUserId,
  rank,
  compact = false,
  expandable = false,
}) => {
  const [fetchedMember, setFetchedMember] = useState(null);
  const [fetchingUuid, setFetchingUuid] = useState(null);
  const [error, setError] = useState("");

  // Expandable plate history state
  const [expanded, setExpanded] = useState(false);
  const [historyRows, setHistoryRows] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [newestFirst, setNewestFirst] = useState(true);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_PLATES);
  const [selectedPhotoRow, setSelectedPhotoRow] = useState(null);
  const lastFetchedSignatureRef = useRef("");

  useEffect(() => {
    if (preloadedMember || !uuid) {
      return;
    }

    let cancelled = false;
    api
      .getUserProfile(uuid)
      .then((data) => {
        if (!cancelled) {
          setError("");
          setFetchedMember({
            uuid: data.uuid || uuid,
            name: data.general_info?.name || "",
            username: data.general_info?.username || "",
            email: data.general_info?.email || "",
            display_name:
              data.display_name || data.general_info?.name || "Player",
            plates_found_count: data.plates_found_count ?? 0,
            last_plate: data.last_plate ?? null,
            last_plate_date: data.last_plate_date ?? null,
            next_plate: data.next_plate ?? "001",
            completed: Boolean(data.completed),
          });
          setFetchingUuid(uuid);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || "Failed to load member");
          setFetchingUuid(uuid);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [preloadedMember, uuid]);

  const member =
    preloadedMember || (fetchingUuid === uuid ? fetchedMember : null);
  const loading = !preloadedMember && Boolean(uuid) && fetchingUuid !== uuid;

  const memberUuid = member?.uuid || "";
  const foundCount = member?.plates_found_count ?? 0;
  const currentSignature = `${memberUuid}:${foundCount}:${member?.last_plate || ""}`;

  const loadMemberHistory = useCallback(async () => {
    if (!memberUuid) return;
    lastFetchedSignatureRef.current = currentSignature;
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const data = await api.getPlateHistory(memberUuid);
      setHistoryRows(Array.isArray(data) ? data : []);
    } catch (err) {
      setHistoryError(err.message || "Could not load plate history.");
    } finally {
      setHistoryLoading(false);
    }
  }, [memberUuid, currentSignature]);

  useEffect(() => {
    if (
      expandable &&
      expanded &&
      memberUuid &&
      foundCount > 0 &&
      lastFetchedSignatureRef.current !== currentSignature
    ) {
      loadMemberHistory();
    }
  }, [
    expandable,
    expanded,
    memberUuid,
    foundCount,
    currentSignature,
    loadMemberHistory,
  ]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const filtered = q
      ? historyRows.filter(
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
      : historyRows;

    return [...filtered].sort((a, b) => {
      const cmp = String(a.plate_num || "").localeCompare(
        String(b.plate_num || ""),
        undefined,
        { numeric: true },
      );
      return newestFirst ? -cmp : cmp;
    });
  }, [historyRows, historySearch, newestFirst]);

  if (loading) {
    return (
      <div className="animate-pulse rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="h-4 w-32 rounded bg-slate-200" />
            <div className="h-3 w-20 rounded bg-slate-100" />
          </div>
          <div className="h-12 w-24 rounded-lg bg-slate-200" />
        </div>
      </div>
    );
  }

  if (error || !member) {
    return null;
  }

  const isMe = Boolean(currentUserId && member.uuid === currentUserId);
  const pct = Math.min(100, (foundCount / 999) * 100);
  const lastFindAgo = formatRelativeTimeAgo(member.last_plate_date);

  const rankBadgeStyle =
    rank === 1
      ? "bg-amber-100 text-amber-800 border-amber-300"
      : rank === 2
        ? "bg-slate-200 text-slate-700 border-slate-300"
        : rank === 3
          ? "bg-orange-100 text-orange-800 border-orange-300"
          : "bg-slate-100 text-slate-600 border-slate-200";

  const visibleHistory = filteredHistory.slice(0, visibleCount);
  const remainingCount = filteredHistory.length - visibleHistory.length;

  return (
    <div
      className={`overflow-hidden rounded-xl border transition ${
        isMe
          ? "border-blue-300 bg-blue-50/40 ring-1 ring-blue-200"
          : "border-slate-200 bg-white hover:border-slate-300"
      }`}
    >
      <div className={compact ? "p-3.5" : "p-3.5 sm:p-5"}>
        <div className="flex items-center justify-between gap-3 sm:gap-4">
          {/* Left: Rank + Identity + Progress */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 sm:gap-2.5">
              {typeof rank === "number" && (
                <span
                  className={`inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full border px-1.5 text-xs font-bold ${rankBadgeStyle}`}
                >
                  #{rank}
                </span>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <h3 className="truncate text-sm font-bold text-slate-900 sm:text-base">
                    {member.display_name}
                  </h3>
                  {isMe && (
                    <span className="shrink-0 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                      You
                    </span>
                  )}
                </div>
                {member.username && member.username !== member.display_name && (
                  <p className="truncate text-xs text-slate-500">
                    @{member.username}
                  </p>
                )}
              </div>
            </div>

            {/* Progress Bar */}
            <div className="mt-2.5 sm:mt-3">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs text-slate-500">
                <span>
                  <strong className="font-semibold text-slate-700">
                    {foundCount}
                  </strong>{" "}
                  / 999 spotted
                </span>
                {!compact && member.last_plate && (
                  <span className="text-[11px] sm:text-xs">
                    Last:{" "}
                    <span className="font-mono font-semibold text-slate-700">
                      {member.last_plate}
                    </span>
                    {member.last_plate_date ? (
                      <>
                        {" "}
                        ({member.last_plate_date}
                        {lastFindAgo ? ` · ${lastFindAgo}` : ""})
                      </>
                    ) : null}
                  </span>
                )}
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                <div
                  className={`h-full rounded-full transition-all ${
                    member.completed ? "bg-amber-500" : "bg-blue-600"
                  }`}
                  style={{ width: `${Math.max(pct, foundCount > 0 ? 1.5 : 0)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Right: Target Plate Badge */}
          <div className="flex shrink-0 flex-col items-center">
            <span className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {member.completed ? "Finished" : "Looking For"}
            </span>
            <LicensePlateBadge
              plateNum={member.next_plate}
              completed={member.completed}
              size={compact ? "sm" : "md"}
            />
          </div>
        </div>
      </div>

      {/* Expandable Plate History Drawer */}
      {expandable && (
        <div className="border-t border-slate-200/80 bg-slate-50/60">
          {foundCount === 0 ? (
            <div className="px-4 py-2 text-xs text-slate-400 sm:px-5">
              No plates logged yet
            </div>
          ) : (
            <>
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => {
                  setExpanded((prev) => !prev);
                  setVisibleCount(INITIAL_VISIBLE_PLATES);
                }}
                className="flex min-h-[40px] w-full items-center justify-between gap-2 px-4 py-2 text-left text-xs font-semibold text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 transition sm:px-5"
              >
                <span>
                  {expanded
                    ? `Hide plate history (${foundCount})`
                    : `View plate history (${foundCount} spotted)`}
                </span>
                <svg
                  className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                    expanded ? "rotate-180" : ""
                  }`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {expanded && (
                <div className="border-t border-slate-200/80 bg-white px-3.5 py-3 sm:px-5">
                  {historyLoading ? (
                    <div className="space-y-2 py-2">
                      <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
                      <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
                      <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
                    </div>
                  ) : historyError ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      <span>{historyError}</span>
                      <button
                        type="button"
                        onClick={loadMemberHistory}
                        className="rounded-md bg-white px-2.5 py-1 font-bold text-red-700 ring-1 ring-red-200 hover:bg-red-100"
                      >
                        Retry
                      </button>
                    </div>
                  ) : historyRows.length === 0 ? (
                    <p className="py-3 text-center text-xs text-slate-400">
                      No plates found in history.
                    </p>
                  ) : (
                    <>
                      {/* Filter & Sort Controls */}
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        {historyRows.length > 5 ? (
                          <input
                            type="search"
                            value={historySearch}
                            onChange={(e) => {
                              setHistorySearch(e.target.value);
                              setVisibleCount(INITIAL_VISIBLE_PLATES);
                            }}
                            placeholder={`Search ${member.display_name}'s plates...`}
                            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-base focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:max-w-xs sm:text-xs"
                          />
                        ) : (
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Plate History
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => setNewestFirst((prev) => !prev)}
                          className="min-h-[34px] shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition sm:min-h-0"
                        >
                          {newestFirst ? "Newest first ↓" : "Oldest first ↑"}
                        </button>
                      </div>

                      {filteredHistory.length === 0 ? (
                        <p className="py-4 text-center text-xs text-slate-400">
                          No plates match &ldquo;{historySearch}&rdquo;.
                        </p>
                      ) : (
                        <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200/80">
                          {visibleHistory.map((row) => {
                            const hasValidUrl =
                              typeof row.img === "string" &&
                              /^https?:\/\//i.test(row.img);
                            return (
                              <div
                                key={row.plate_num}
                                className="flex flex-col gap-1.5 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                              >
                                <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
                                  <LicensePlateBadge
                                    plateNum={row.plate_num}
                                    size="xs"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                      <span className="text-xs font-semibold text-slate-700">
                                        {row.date || "—"}
                                      </span>
                                      {row.notes && (
                                        <span className="text-xs text-slate-500 break-words">
                                          {row.notes}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {hasValidUrl && (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedPhotoRow(row)}
                                    className="inline-flex min-h-[34px] w-fit shrink-0 items-center gap-1.5 self-start rounded-lg border border-blue-200 bg-blue-50 py-1 pr-2.5 pl-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition sm:self-center"
                                  >
                                    <img
                                      src={row.img}
                                      alt={`Plate ${row.plate_num}`}
                                      loading="lazy"
                                      className="h-6 w-6 rounded object-cover"
                                    />
                                    <span>Photo</span>
                                  </button>
                                )}
                              </div>
                            );
                          })}

                          {remainingCount > 0 && (
                            <div className="bg-slate-50 p-2 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setVisibleCount(
                                    (prev) => prev + LOAD_MORE_STEP,
                                  )
                                }
                                className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 transition"
                              >
                                Show more ({remainingCount} remaining)
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      <PhotoLightbox
        plate={selectedPhotoRow}
        ownerName={member.display_name}
        onClose={() => setSelectedPhotoRow(null)}
      />
    </div>
  );
};
