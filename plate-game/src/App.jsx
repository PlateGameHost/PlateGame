import { useState, useEffect, useCallback, useContext } from "react";
import "./App.css";
import { Login } from "./components/Login";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import {
  Navigate,
  Route,
  Routes,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { PlateHistory } from "./components/PlateHistory";
import { CreateAccount } from "./components/CreateAccount";
import { Leagues } from "./components/Leagues";
import { JoinLeague } from "./components/JoinLeague";
import { Navbar } from "./components/Navbar";
import { FirebaseContext } from "./firebase";
import { api } from "./utils/api";

const POST_LOGIN_REDIRECT_KEY = "plategame_post_login_redirect";

function getSafeRedirect(raw) {
  if (typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//")) {
    return raw;
  }
  return "/";
}

function AuthRoute({ user, children }) {
  const [searchParams] = useSearchParams();
  if (user) {
    return <Navigate to={getSafeRedirect(searchParams.get("redirect"))} replace />;
  }
  return children;
}

function App() {
  const firebase = useContext(FirebaseContext);
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadUserProfile = useCallback(async (firebaseUser) => {
    if (!firebaseUser) {
      setProfile(null);
      return;
    }
    try {
      const data = await api.getUserProfile(firebaseUser.uid);
      setProfile(data);
    } catch {
      // Ensure Firestore user document exists on first login
      try {
        await api.ensureUser(firebaseUser.uid, {
          name: firebaseUser.displayName || "",
          username: (firebaseUser.email || "").split("@")[0] || "",
          email: firebaseUser.email || "",
        });
        const data = await api.getUserProfile(firebaseUser.uid);
        setProfile(data);
      } catch (err) {
        console.error("Failed to initialize user profile:", err);
      }
    }
  }, []);

  useEffect(() => {
    if (!firebase?.doGetRedirectResult) return;
    firebase
      .doGetRedirectResult()
      .then(async (result) => {
        if (!result?.user) return;
        const redirectUser = result.user;
        try {
          await api.ensureUser(redirectUser.uid, {
            name: redirectUser.displayName || "",
            username: (redirectUser.email || "").split("@")[0] || "",
            email: redirectUser.email || "",
          });
        } catch (err) {
          console.error("Failed to ensure user after redirect sign-in:", err);
        }
        try {
          const savedRedirect = sessionStorage.getItem(POST_LOGIN_REDIRECT_KEY);
          if (savedRedirect) {
            sessionStorage.removeItem(POST_LOGIN_REDIRECT_KEY);
            navigate(getSafeRedirect(savedRedirect), { replace: true });
          }
        } catch {
          // Ignore storage access errors in private/restricted browsers
        }
      })
      .catch((err) => {
        console.error("Google redirect sign-in check failed:", err);
      });
  }, [firebase, navigate]);

  useEffect(() => {
    const auth = getAuth();
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser || null);
      if (firebaseUser) {
        await loadUserProfile(firebaseUser);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, [loadUserProfile]);

  const refreshProfile = useCallback(async () => {
    if (user) {
      await loadUserProfile(user);
    }
  }, [user, loadUserProfile]);

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-200 border-t-blue-600" />
          <p className="text-sm font-medium text-slate-500">
            Loading PlateGame...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50">
      {user && (
        <Navbar
          user={user}
          profile={profile}
          onProfileUpdated={refreshProfile}
        />
      )}

      <Routes>
        <Route
          path="/login"
          element={
            <AuthRoute user={user}>
              <Login />
            </AuthRoute>
          }
        />
        <Route
          path="/create-account"
          element={
            <AuthRoute user={user}>
              <CreateAccount />
            </AuthRoute>
          }
        />
        <Route
          path="/join/:leagueId"
          element={<JoinLeague user={user} />}
        />
        <Route
          path="/"
          element={
            user ? (
              <PlateHistory uuid={user.uid} onPlateChange={refreshProfile} />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route
          path="/plate-history"
          element={
            user ? (
              <PlateHistory uuid={user.uid} onPlateChange={refreshProfile} />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route
          path="/leagues"
          element={
            user ? (
              <Leagues uuid={user.uid} />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route path="*" element={<Navigate to={user ? "/" : "/login"} replace />} />
      </Routes>
    </div>
  );
}

export default App;
