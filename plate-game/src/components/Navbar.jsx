import { useContext, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { FirebaseContext } from "../firebase";
import { api } from "../utils/api";

export const Navbar = ({ user, profile, onProfileUpdated }) => {
  const firebase = useContext(FirebaseContext);
  const navigate = useNavigate();

  const [editingProfile, setEditingProfile] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [usernameInput, setUsernameInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const displayName =
    profile?.display_name ||
    user?.displayName ||
    user?.email?.split("@")[0] ||
    "Player";

  const isCompleted = Boolean(profile?.completed);
  const logoPlateLabel = isCompleted
    ? "999★"
    : String(profile?.next_plate || "001").padStart(3, "0");

  const handleSignOut = async () => {
    try {
      await firebase.doSignOut();
      navigate("/login");
    } catch (err) {
      console.error("Sign out error:", err);
    }
  };

  const openProfileEditor = () => {
    setNameInput(profile?.general_info?.name || user?.displayName || "");
    setUsernameInput(profile?.general_info?.username || "");
    setSaveError("");
    setEditingProfile(true);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!user?.uid) return;
    setSaving(true);
    setSaveError("");
    try {
      await api.updateUserProfile(user.uid, {
        name: nameInput.trim(),
        username: usernameInput.trim(),
      });
      if (onProfileUpdated) {
        await onProfileUpdated();
      }
      setEditingProfile(false);
    } catch (err) {
      setSaveError(err.message || "Could not update profile.");
    } finally {
      setSaving(false);
    }
  };

  const linkClasses = ({ isActive }) =>
    `px-3.5 py-2 rounded-lg text-sm font-semibold transition ${
      isActive
        ? "bg-blue-600 text-white shadow-sm"
        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
    }`;

  const mobileTabClasses = ({ isActive }) =>
    `flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs font-bold transition ${
      isActive
        ? "text-blue-600"
        : "text-slate-500 hover:text-slate-800"
    }`;

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-3">
          {/* Brand + Desktop Nav */}
          <div className="flex min-w-0 items-center gap-6">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="flex shrink-0 items-center gap-2 text-left focus:outline-none sm:gap-2.5"
            >
              <span
                title={
                  isCompleted
                    ? "All 999 plates completed!"
                    : `Currently hunting plate #${logoPlateLabel}`
                }
                className={`plate-font inline-flex items-center justify-center rounded-md border-2 px-2 py-0.5 text-xs font-black shadow-xs ${
                  isCompleted
                    ? "border-amber-600 bg-amber-50 text-amber-900"
                    : "border-blue-800 bg-blue-50 text-blue-950"
                }`}
              >
                {logoPlateLabel}
              </span>
              <span className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
                Plate<span className="text-blue-600">Game</span>
              </span>
            </button>

            <nav className="hidden items-center gap-1.5 sm:flex">
              <NavLink to="/" end className={linkClasses}>
                My Plates
              </NavLink>
              <NavLink to="/leagues" className={linkClasses}>
                Leagues
              </NavLink>
            </nav>
          </div>

          {/* User Controls */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={openProfileEditor}
              title="Edit display name and username"
              aria-label="Edit profile"
              className="flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 transition sm:px-3"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white uppercase">
                {displayName.charAt(0)}
              </span>
              <span className="hidden max-w-[140px] truncate sm:inline">
                {displayName}
              </span>
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600 transition sm:text-sm"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Primary mobile navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur sm:hidden"
      >
        <div className="grid grid-cols-2">
          <NavLink to="/" end className={mobileTabClasses}>
            {({ isActive }) => (
              <>
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-full transition ${
                    isActive ? "bg-blue-50" : ""
                  }`}
                >
                  <svg
                    className="h-5 w-5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="6" width="18" height="12" rx="2" />
                    <path d="M7 12h2m2 0h2m2 0h2" />
                  </svg>
                </span>
                <span>My Plates</span>
              </>
            )}
          </NavLink>

          <NavLink to="/leagues" className={mobileTabClasses}>
            {({ isActive }) => (
              <>
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-full transition ${
                    isActive ? "bg-blue-50" : ""
                  }`}
                >
                  <svg
                    className="h-5 w-5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                    <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                    <path d="M4 22h16" />
                    <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                    <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                    <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                  </svg>
                </span>
                <span>Leagues</span>
              </>
            )}
          </NavLink>
        </div>
      </nav>

      {/* Edit Profile Modal */}
      {editingProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Edit Profile</h2>
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                aria-label="Close modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>
            <p className="mb-4 text-sm text-slate-500">
              This is how your league-mates will see you on the standings board.
            </p>
            {saveError && (
              <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                {saveError}
              </div>
            )}
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Full Name
                </label>
                <input
                  type="text"
                  autoComplete="name"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="e.g. Jack Fogerty"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:py-2 sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Username
                </label>
                <input
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="e.g. backbogerty"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:py-2 sm:text-sm"
                />
              </div>
              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:min-h-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 sm:min-h-0"
                >
                  {saving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
