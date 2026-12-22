import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../utils/api";
import { LicensePlateBadge } from "./LicensePlateBadge";

export function JoinLeague({ user }) {
  const { leagueId } = useParams();
  const navigate = useNavigate();

  const [league, setLeague] = useState(null);
  const [loadedLeagueId, setLoadedLeagueId] = useState(null);
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!leagueId) return;
    let cancelled = false;

    api
      .getLeagueInfo(leagueId)
      .then((data) => {
        if (!cancelled) {
          setError("");
          setLeague(data);
          setLoadedLeagueId(leagueId);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLeague(null);
          setError(err.message || "This invite link is invalid or the league no longer exists.");
          setLoadedLeagueId(leagueId);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [leagueId]);

  const loading = Boolean(leagueId) && loadedLeagueId !== leagueId;
  const alreadyMember = Boolean(
    user && league?.members?.some((m) => m.uuid === user.uid),
  );
  const redirectParam = encodeURIComponent(`/join/${leagueId || ""}`);

  const handleJoin = async () => {
    if (!user?.uid || !leagueId) return;
    setJoining(true);
    setError("");
    try {
      await api.joinLeague(user.uid, leagueId);
      navigate(`/leagues?league=${encodeURIComponent(leagueId)}&joined=1`, {
        replace: true,
      });
    } catch (err) {
      setError(err.message || "Could not join this league.");
      setJoining(false);
    }
  };

  return (
    <div
      className={`flex items-center justify-center bg-gradient-to-br from-slate-100 via-blue-50/40 to-slate-100 p-4 ${
        user ? "min-h-[calc(100dvh-57px)] pb-24 sm:pb-6" : "min-h-dvh"
      }`}
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl shadow-slate-200/60 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <LicensePlateBadge plateNum="001" size="sm" label="LEAGUE INVITE" />

          {loading ? (
            <div className="mt-6 flex flex-col items-center gap-3 py-4">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-200 border-t-blue-600" />
              <p className="text-sm font-medium text-slate-500">
                Loading league invite...
              </p>
            </div>
          ) : error && !league ? (
            <div className="mt-5 w-full space-y-4">
              <h1 className="text-xl font-extrabold text-slate-900">
                Invite Link Not Found
              </h1>
              <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {error}
              </p>
              <div className="pt-2">
                <Link
                  to={user ? "/leagues" : "/login"}
                  className="inline-flex rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 transition"
                >
                  {user ? "Go to My Leagues" : "Sign In"}
                </Link>
              </div>
            </div>
          ) : (
            <>
              <span className="mt-4 inline-block rounded-full bg-blue-50 px-3 py-1 text-xs font-bold uppercase tracking-wider text-blue-700">
                You&apos;ve been invited
              </span>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900">
                {league?.league_name}
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                {league?.member_count || 0}{" "}
                {league?.member_count === 1 ? "player" : "players"} spotting
                plates from 001 to 999
              </p>

              {/* Preview of current league members & their target plates */}
              {league?.members && league.members.length > 0 && (
                <div className="mt-5 w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-left">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Current Members
                  </p>
                  <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                    {league.members.map((member) => (
                      <div
                        key={member.uuid}
                        className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-800">
                            {member.display_name}
                          </p>
                          <p className="text-xs text-slate-400">
                            {member.plates_found_count} / 999 found
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-[10px] font-bold uppercase text-slate-400">
                            {member.completed ? "Done" : "Needs"}
                          </span>
                          <LicensePlateBadge
                            plateNum={member.next_plate}
                            completed={member.completed}
                            size="xs"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {error && (
                <div className="mt-4 w-full rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              {/* Actions */}
              <div className="mt-6 w-full space-y-2.5">
                {!user ? (
                  <>
                    <Link
                      to={`/create-account?redirect=${redirectParam}`}
                      className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-blue-600 py-2.5 text-center text-sm font-bold text-white shadow-sm hover:bg-blue-700 transition"
                    >
                      Create Account to Join
                    </Link>
                    <Link
                      to={`/login?redirect=${redirectParam}`}
                      className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white py-2.5 text-center text-sm font-bold text-slate-700 hover:bg-slate-50 transition"
                    >
                      Sign In to Join
                    </Link>
                  </>
                ) : alreadyMember ? (
                  <>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800">
                      You&apos;re already a member of this league!
                    </div>
                    <Link
                      to={`/leagues?league=${encodeURIComponent(league.league_id)}`}
                      className="block w-full rounded-xl bg-blue-600 py-2.5 text-center text-sm font-bold text-white shadow-sm hover:bg-blue-700 transition"
                    >
                      Open League Standings →
                    </Link>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleJoin}
                      disabled={joining}
                      className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 transition"
                    >
                      {joining
                        ? "Joining League..."
                        : `Join ${league?.league_name}`}
                    </button>
                    <Link
                      to="/leagues"
                      className="block w-full rounded-xl py-2 text-center text-xs font-semibold text-slate-500 hover:text-slate-700"
                    >
                      Cancel
                    </Link>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default JoinLeague;
