import { useEffect, useState } from "react";
import { Routes, Route, Navigate, Outlet } from "react-router-dom";

import Login from "./pages/Login";
import AcceptInvite from "./pages/AcceptInvite";
import Notifications from "./pages/Notifications";
import { Shell } from "./components/layout/Shell";
import { useClearance } from "./state/clearance";
import Dashboard from "./pages/Dashboard";
import ReviewQueue from "./pages/ReviewQueue";
import Students from "./pages/Students";
import Roster from "./pages/Roster";
import Settings from "./pages/Settings";
import MyClass from "./pages/MyClass";
import Student from "./pages/Student";
import Templates from "./pages/Templates";
import { ApiError, get, getToken, setToken } from "./services/api";
import type { Role } from "./types";

type Me = { user: { id: string; email: string; name: string | null; role: Role } };

/** Holds the pages back until the API has said who is signed in. */
function RequireSignIn() {
  const { setViewer } = useClearance();
  const [state, setState] = useState<"loading" | "ready" | "signedOut" | "failed">(
    getToken() ? "loading" : "signedOut"
  );

  useEffect(() => {
    if (!getToken()) return;
    get<Me>("/api/auth/me")
      .then(({ user }) => {
        // Course assignments aren't stored yet, so no account has any.
        setViewer({ ...user, name: user.name || user.email, courseIds: [] });
        setState("ready");
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          setToken(null);
          setState("signedOut");
        } else {
          setState("failed");
        }
      });
  }, [setViewer]);

  if (state === "signedOut") return <Navigate to="/login" replace />;
  if (state === "failed") {
    return <p className="status error">Couldn't reach the server. Reload to try again.</p>;
  }
  return state === "ready" ? <Outlet /> : <p className="muted">Loading…</p>;
}

export default function App() {
  const { viewer } = useClearance();
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/invite" element={<AcceptInvite />} />
      <Route element={<RequireSignIn />}>
        <Route element={<Shell />}>
          {viewer.role === "admin" ? (
            <>
              <Route index element={<Dashboard />} />
              <Route path="/review" element={<ReviewQueue />} />
              <Route path="/students" element={<Students />} />
              <Route path="/students/:id" element={<Student />} />
              <Route path="/roster" element={<Roster />} />
              <Route path="/templates" element={<Templates />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/notifications" element={<Notifications />} />
            </>
          ) : (
            <>
              <Route index element={<Navigate to="/class" replace />} />
              <Route path="/class/:courseId?" element={<MyClass />} />
            </>
          )}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}
