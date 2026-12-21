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

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="flex items-center gap-2.5 text-left focus:outline-none"
            >
              <span className="plate-font inline-flex items-center justify-center rounded-md border-2 border-blue-800 bg-blue-50 px-2 py-0.5 text-xs font-black text-blue-950 shadow-xs">
                001
              </span>
              <span className="text-lg font-extrabold tracking-tight text-slate-900">
                Plate<span className="text-blue-600">Game</span>
              </span>
            </button>

            <nav className="flex items-center gap-1.5">
              <NavLink to="/" end className={linkClasses}>
                My Plates
              </NavLink>
              <NavLink to="/leagues" className={linkClasses}>
                Leagues
              </NavLink>
            </nav>
          </div>

          {/* User Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={openProfileEditor}
              title="Edit display name and username"
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 transition"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white uppercase">
                {displayName.charAt(0)}
              </span>
              <span className="hidden sm:inline max-w-[140px] truncate">
                {displayName}
              </span>
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600 transition"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Edit Profile Modal */}
      {editingProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Edit Profile</h2>
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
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
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="e.g. Jack Fogerty"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Username
                </label>
                <input
                  type="text"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="e.g. backbogerty"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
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
