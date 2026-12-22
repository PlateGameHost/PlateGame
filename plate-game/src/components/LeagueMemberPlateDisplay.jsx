import { useEffect, useState } from "react";
import { api } from "../utils/api";
import { LicensePlateBadge } from "./LicensePlateBadge";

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
 */
export const LeagueMemberPlateDisplay = ({
  member: preloadedMember,
  uuid,
  currentUserId,
  rank,
  compact = false,
}) => {
  const [fetchedMember, setFetchedMember] = useState(null);
  const [fetchingUuid, setFetchingUuid] = useState(null);
  const [error, setError] = useState("");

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
            display_name: data.display_name || data.general_info?.name || "Player",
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

  const member = preloadedMember || (fetchingUuid === uuid ? fetchedMember : null);
  const loading = !preloadedMember && Boolean(uuid) && fetchingUuid !== uuid;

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
  const foundCount = member.plates_found_count ?? 0;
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

  return (
    <div
      className={`rounded-xl border transition ${
        isMe
          ? "border-blue-300 bg-blue-50/40 ring-1 ring-blue-200"
          : "border-slate-200 bg-white hover:border-slate-300"
      } ${compact ? "p-3.5" : "p-3.5 sm:p-5"}`}
    >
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
  );
};
