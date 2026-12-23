import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../utils/api";
import { LeagueMemberPlateDisplay } from "./LeagueMemberPlateDisplay";
import { LeagueProgressionChart } from "./LeagueProgressionChart";

function buildInviteLink(leagueId) {
  return `${window.location.origin}/join/${encodeURIComponent(leagueId)}`;
}

function parseLeagueIdInput(rawInput) {
  const trimmed = rawInput.trim();
  if (!trimmed) return "";
  // Accept full invite URLs like https://.../join/<leagueId> or raw league IDs
  const joinMatch = trimmed.match(/\/join\/([^/?#]+)/i);
  if (joinMatch && joinMatch[1]) {
    try {
      return decodeURIComponent(joinMatch[1]).trim();
    } catch {
      return joinMatch[1].trim();
    }
  }
  return trimmed;
}

export function Leagues({ uuid }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialLeagueParam = searchParams.get("league") || "";
  const joinedViaLink = searchParams.get("joined") === "1";

  const [leagues, setLeagues] = useState([]);
  const [selectedLeagueId, setSelectedLeagueId] = useState(initialLeagueParam);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [statusMsg, setStatusMsg] = useState(
    joinedViaLink ? "Welcome! You've joined the league via invite link." : "",
  );

  // Create League form state
  const [newLeagueName, setNewLeagueName] = useState("");
  const [creating, setCreating] = useState(false);

  // Join League form state (accepts invite link or league ID)
  const [joinInput, setJoinInput] = useState("");
  const [joining, setJoining] = useState(false);

  // Copy feedback
  const [copiedId, setCopiedId] = useState("");

  // Edit League modal state (creator-only)
  const [editingLeague, setEditingLeague] = useState(false);
  const [editLeagueName, setEditLeagueName] = useState("");
  const [savingLeague, setSavingLeague] = useState(false);
  const [removingMemberId, setRemovingMemberId] = useState("");
  const [deletingLeague, setDeletingLeague] = useState(false);
  const [editLeagueError, setEditLeagueError] = useState("");

  const fetchLeagues = useCallback(
    async (preferLeagueId = null) => {
      if (!uuid) return;
      setError("");
      try {
        const data = await api.getUserLeagues(uuid);
        const list = Array.isArray(data?.leagues) ? data.leagues : [];
        setLeagues(list);

        setSelectedLeagueId((prev) => {
          if (preferLeagueId && list.some((l) => l.league_id === preferLeagueId)) {
            return preferLeagueId;
          }
          if (prev && list.some((l) => l.league_id === prev)) {
            return prev;
          }
          return list[0]?.league_id || "";
        });
      } catch (err) {
        setError(err.message || "Could not load your leagues.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [uuid],
  );

  useEffect(() => {
    if (!uuid) return;
    let cancelled = false;
    api
      .getUserLeagues(uuid)
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data?.leagues) ? data.leagues : [];
        setError("");
        setLeagues(list);
        setSelectedLeagueId((prev) => {
          if (
            initialLeagueParam &&
            list.some((l) => l.league_id === initialLeagueParam)
          ) {
            return initialLeagueParam;
          }
          if (prev && list.some((l) => l.league_id === prev)) {
            return prev;
          }
          return list[0]?.league_id || "";
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || "Could not load your leagues.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [uuid, initialLeagueParam]);

  useEffect(() => {
    if (joinedViaLink && initialLeagueParam) {
      // Clean up the one-time `joined=1` query flag while preserving `league`
      setSearchParams({ league: initialLeagueParam }, { replace: true });
    }
  }, [joinedViaLink, initialLeagueParam, setSearchParams]);

  const handleSelectLeague = (leagueId) => {
    setSelectedLeagueId(leagueId);
    setSearchParams({ league: leagueId }, { replace: true });
  };

  const handleCopyInviteLink = async (leagueId) => {
    const inviteUrl = buildInviteLink(leagueId);
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedId(leagueId);
      setTimeout(() => setCopiedId(""), 2500);
    } catch {
      window.prompt("Copy this invite link:", inviteUrl);
    }
  };

  const handleShareInviteLink = async (league) => {
    const inviteUrl = buildInviteLink(league.league_id);
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Join ${league.league_name} on PlateGame`,
          text: `Join my PlateGame league "${league.league_name}" and track license plates 001 to 999!`,
          url: inviteUrl,
        });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }
    await handleCopyInviteLink(league.league_id);
  };

  const handleCreateLeague = async (e) => {
    e.preventDefault();
    const name = newLeagueName.trim();
    if (!name) return;

    setCreating(true);
    setError("");
    setStatusMsg("");
    try {
      const res = await api.createLeague(uuid, name);
      setNewLeagueName("");
      const inviteUrl = buildInviteLink(res.league_id);
      let copiedNote = "";
      try {
        await navigator.clipboard.writeText(inviteUrl);
        setCopiedId(res.league_id);
        setTimeout(() => setCopiedId(""), 2500);
        copiedNote = " Invite link copied to your clipboard!";
      } catch {
        copiedNote = " Copy the invite link below to invite friends.";
      }
      setStatusMsg(`Created "${name}"!${copiedNote}`);
      setSearchParams({ league: res.league_id }, { replace: true });
      await fetchLeagues(res.league_id);
    } catch (err) {
      setError(err.message || "Could not create league.");
    } finally {
      setCreating(false);
    }
  };

  const handleJoinLeague = async (e) => {
    e.preventDefault();
    const lid = parseLeagueIdInput(joinInput);
    if (!lid) return;

    setJoining(true);
    setError("");
    setStatusMsg("");
    try {
      const res = await api.joinLeague(uuid, lid);
      setJoinInput("");
      setStatusMsg(
        res.already_member
          ? `You're already in "${res.league?.league_name || lid}".`
          : `Joined "${res.league?.league_name || lid}"!`,
      );
      setSearchParams({ league: lid }, { replace: true });
      await fetchLeagues(lid);
    } catch (err) {
      setError(err.message || "Could not join league.");
    } finally {
      setJoining(false);
    }
  };

  const handleToggleFavourite = async (league) => {
    const nextFav = league.is_favourite ? "" : league.league_id;
    try {
      await api.setFavouriteLeague(uuid, nextFav);
      await fetchLeagues(league.league_id);
    } catch (err) {
      setError(err.message || "Could not update favourite league.");
    }
  };

  const handleLeaveLeague = async (league) => {
    const confirmed = window.confirm(
      `Leave "${league.league_name}"? You can always rejoin later with an invite link.`,
    );
    if (!confirmed) return;

    try {
      await api.leaveLeague(uuid, league.league_id);
      setStatusMsg(`Left "${league.league_name}".`);
      await fetchLeagues();
    } catch (err) {
      setError(err.message || "Could not leave league.");
    }
  };

  const openEditLeague = (league) => {
    setEditLeagueName(league.league_name || "");
    setEditLeagueError("");
    setEditingLeague(true);
  };

  const closeEditLeague = () => {
    if (savingLeague || deletingLeague || removingMemberId) return;
    setEditingLeague(false);
    setEditLeagueError("");
  };

  const handleSaveLeagueName = async (e) => {
    e.preventDefault();
    if (!selectedLeague) return;
    const trimmed = editLeagueName.trim();
    if (!trimmed) {
      setEditLeagueError("League name cannot be empty.");
      return;
    }

    setSavingLeague(true);
    setEditLeagueError("");
    setError("");
    try {
      await api.updateLeague(uuid, selectedLeague.league_id, trimmed);
      setStatusMsg(`Updated league name to "${trimmed}".`);
      setEditingLeague(false);
      await fetchLeagues(selectedLeague.league_id);
    } catch (err) {
      setEditLeagueError(err.message || "Could not update league.");
    } finally {
      setSavingLeague(false);
    }
  };

  const handleRemoveMember = async (member) => {
    if (!selectedLeague) return;
    const confirmed = window.confirm(
      `Remove ${member.display_name} from "${selectedLeague.league_name}"?`,
    );
    if (!confirmed) return;

    setRemovingMemberId(member.uuid);
    setEditLeagueError("");
    try {
      await api.removeLeagueMember(uuid, selectedLeague.league_id, member.uuid);
      setStatusMsg(
        `Removed ${member.display_name} from "${selectedLeague.league_name}".`,
      );
      await fetchLeagues(selectedLeague.league_id);
    } catch (err) {
      setEditLeagueError(err.message || "Could not remove member.");
    } finally {
      setRemovingMemberId("");
    }
  };

  const handleDeleteLeague = async () => {
    if (!selectedLeague) return;
    const confirmed = window.confirm(
      `Permanently delete "${selectedLeague.league_name}"? All members will be removed from this league (their plate histories stay intact).`,
    );
    if (!confirmed) return;

    setDeletingLeague(true);
    setEditLeagueError("");
    try {
      const deletedName = selectedLeague.league_name;
      await api.deleteLeague(uuid, selectedLeague.league_id);
      setEditingLeague(false);
      setStatusMsg(`Deleted league "${deletedName}".`);
      await fetchLeagues();
    } catch (err) {
      setEditLeagueError(err.message || "Could not delete league.");
    } finally {
      setDeletingLeague(false);
    }
  };

  const selectedLeague =
    leagues.find((l) => l.league_id === selectedLeagueId) || leagues[0] || null;
  const isSelectedLeagueCreator = Boolean(
    selectedLeague && uuid && selectedLeague.created_by === uuid,
  );
  const selectedInviteUrl = selectedLeague
    ? buildInviteLink(selectedLeague.league_id)
    : "";

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-3.5 pt-4 pb-24 sm:space-y-6 sm:px-6 sm:py-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            Leagues
          </h1>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            Track every league member and see which license plate (001–999) they
            are looking for next.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setRefreshing(true);
            fetchLeagues(selectedLeagueId);
          }}
          disabled={refreshing}
          className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-50 transition sm:min-h-0"
        >
          {refreshing ? "Refreshing..." : "↻ Refresh Standings"}
        </button>
      </div>

      {/* Feedback Banners */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
          {statusMsg}
        </div>
      )}

      {/* Create & Join Forms */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <form
          onSubmit={handleCreateLeague}
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <h2 className="text-sm font-bold text-slate-900">
            Create a New League
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Start a group and get an instant invite link to send to friends.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={newLeagueName}
              onChange={(e) => setNewLeagueName(e.target.value)}
              placeholder="e.g. Road Trip Crew"
              required
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-base focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:py-2 sm:text-sm"
            />
            <button
              type="submit"
              disabled={creating}
              className="min-h-[44px] shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition sm:min-h-0"
            >
              {creating ? "Creating..." : "Create"}
            </button>
          </div>
        </form>

        <form
          onSubmit={handleJoinLeague}
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <h2 className="text-sm font-bold text-slate-900">
            Join via Invite Link
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Paste a friend&apos;s invite link (or League ID) below, or simply
            open the link in your browser.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
              placeholder="https://.../join/road-trip-a1b2c3"
              required
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-base focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:py-2 sm:text-sm"
            />
            <button
              type="submit"
              disabled={joining}
              className="min-h-[44px] shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition sm:min-h-0"
            >
              {joining ? "Joining..." : "Join"}
            </button>
          </div>
        </form>
      </section>

      {/* Main Content: League List + Selected League Standings */}
      {loading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-48 animate-pulse rounded-2xl bg-white lg:col-span-4" />
          <div className="h-64 animate-pulse rounded-2xl bg-white lg:col-span-8" />
        </div>
      ) : leagues.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <div className="text-3xl">🚗</div>
          <h2 className="mt-3 text-base font-bold text-slate-900">
            No leagues yet
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Create your first league above or open a friend&apos;s invite link
            to see everyone&apos;s target plate.
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sidebar: User's Leagues (horizontal swipe strip on mobile, sidebar on desktop) */}
          <aside className="space-y-2 lg:col-span-4">
            <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500">
              Your Leagues ({leagues.length})
            </h2>
            <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1 lg:block lg:space-y-2 lg:overflow-visible lg:pb-0">
              {leagues.map((league) => {
                const isSelected = league.league_id === selectedLeague?.league_id;
                return (
                  <button
                    key={league.league_id}
                    type="button"
                    onClick={() => handleSelectLeague(league.league_id)}
                    className={`min-w-[168px] max-w-[230px] shrink-0 rounded-xl border p-3.5 text-left transition lg:w-full lg:max-w-none lg:p-4 ${
                      isSelected
                        ? "border-blue-500 bg-blue-50/70 shadow-xs ring-1 ring-blue-500/20"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {league.is_favourite && (
                            <span
                              className="text-amber-500"
                              title="Favourite league"
                            >
                              ★
                            </span>
                          )}
                          <h3 className="truncate text-sm font-bold text-slate-900">
                            {league.league_name}
                          </h3>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-slate-400">
                          {league.member_count}{" "}
                          {league.member_count === 1 ? "player" : "players"}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                        {league.member_count}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Main Panel: Selected League Members & Their Target Plates */}
          {selectedLeague && (
            <div className="space-y-4 lg:col-span-8">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-extrabold text-slate-900 sm:text-xl">
                        {selectedLeague.league_name}
                      </h2>
                      {selectedLeague.is_favourite && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                          ★ Favourite
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isSelectedLeagueCreator && (
                      <button
                        type="button"
                        onClick={() => openEditLeague(selectedLeague)}
                        className="min-h-[38px] rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition sm:min-h-0"
                      >
                        Edit League
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleToggleFavourite(selectedLeague)}
                      className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition sm:min-h-0 ${
                        selectedLeague.is_favourite
                          ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {selectedLeague.is_favourite
                        ? "★ Favourited"
                        : "☆ Set Favourite"}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleLeaveLeague(selectedLeague)}
                      className="min-h-[38px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600 transition sm:min-h-0"
                    >
                      Leave
                    </button>
                  </div>
                </div>

                {/* Invite Link Box */}
                <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/50 p-3.5">
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                        Invite Friends via Link
                      </p>
                      <p className="mt-0.5 truncate font-mono text-xs text-slate-600">
                        {selectedInviteUrl}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyInviteLink(selectedLeague.league_id)
                        }
                        className="min-h-[42px] flex-1 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-blue-700 transition sm:min-h-0 sm:flex-none"
                      >
                        {copiedId === selectedLeague.league_id
                          ? "✓ Link Copied!"
                          : "Copy Invite Link"}
                      </button>
                      {typeof navigator !== "undefined" &&
                        typeof navigator.share === "function" && (
                          <button
                            type="button"
                            onClick={() => handleShareInviteLink(selectedLeague)}
                            className="min-h-[42px] flex-1 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 transition sm:min-h-0 sm:flex-none"
                          >
                            Share
                          </button>
                        )}
                    </div>
                  </div>
                </div>

                {/* Progression Line Graph */}
                <div className="mt-5">
                  <LeagueProgressionChart
                    key={selectedLeague.league_id}
                    members={selectedLeague.members}
                    currentUserId={uuid}
                  />
                </div>

                {/* Members List */}
                <div className="mt-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Members &amp; Target Plates ({selectedLeague.members.length})
                    </h3>
                    <span className="text-xs text-slate-400">
                      Ranked by progress (001 → 999)
                    </span>
                  </div>

                  {selectedLeague.members.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
                      No active member profiles found in this league yet. Share
                      the invite link above to invite players!
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {selectedLeague.members.map((member, index) => (
                        <LeagueMemberPlateDisplay
                          key={member.uuid}
                          member={member}
                          currentUserId={uuid}
                          rank={index + 1}
                          expandable
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Edit League Modal (Creator Only) */}
      {editingLeague && selectedLeague && isSelectedLeagueCreator && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Edit league ${selectedLeague.league_name}`}
          onClick={closeEditLeague}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-slate-900">Edit League</h2>
              <button
                type="button"
                onClick={closeEditLeague}
                aria-label="Close edit league modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            {editLeagueError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
                {editLeagueError}
              </div>
            )}

            <form onSubmit={handleSaveLeagueName} className="space-y-3">
              <div>
                <label
                  htmlFor="edit_league_name"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  League Name
                </label>
                <input
                  id="edit_league_name"
                  type="text"
                  value={editLeagueName}
                  onChange={(e) => setEditLeagueName(e.target.value)}
                  placeholder="e.g. Road Trip Crew"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:py-2 sm:text-sm"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeEditLeague}
                  disabled={savingLeague || deletingLeague}
                  className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:min-h-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLeague || deletingLeague}
                  className="min-h-[44px] rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 sm:min-h-0"
                >
                  {savingLeague ? "Saving..." : "Save Name"}
                </button>
              </div>
            </form>

            {/* Manage Other Members */}
            {selectedLeague.members.filter((m) => m.uuid !== uuid).length >
              0 && (
              <div className="mt-6 border-t border-slate-200 pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Manage Members
                </h3>
                <div className="mt-2.5 space-y-2">
                  {selectedLeague.members
                    .filter((m) => m.uuid !== uuid)
                    .map((member) => (
                      <div
                        key={member.uuid}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-800">
                            {member.display_name}
                          </p>
                          <p className="text-xs text-slate-400">
                            {member.plates_found_count} / 999 spotted
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(member)}
                          disabled={
                            removingMemberId === member.uuid || deletingLeague
                          }
                          className="min-h-[34px] shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 transition"
                        >
                          {removingMemberId === member.uuid
                            ? "Removing..."
                            : "Remove"}
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Danger Zone: Delete League */}
            <div className="mt-6 border-t border-slate-200 pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-red-600">
                Danger Zone
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Deleting this league removes it for all members. Everyone keeps
                their spotted plates.
              </p>
              <button
                type="button"
                onClick={handleDeleteLeague}
                disabled={deletingLeague || savingLeague}
                className="mt-3 min-h-[42px] w-full rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 transition sm:min-h-0"
              >
                {deletingLeague ? "Deleting League..." : "Delete League"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default Leagues;
