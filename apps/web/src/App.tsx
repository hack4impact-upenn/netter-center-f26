import { Routes, Route, Navigate, Outlet } from "react-router-dom";

import Login from "./pages/Login";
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
import { getToken } from "./services/api";

function RequireToken() {
  return getToken() ? <Outlet /> : <Navigate to="/login" replace />;
}

export default function App() {
  const { viewer } = useClearance();
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RequireToken />}>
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
