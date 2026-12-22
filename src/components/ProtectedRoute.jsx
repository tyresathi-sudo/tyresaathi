import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import Loading from "../pages/Loading.jsx";

// Wrap any route that needs login: <Route element={<ProtectedRoute />}>...
// Pass allowRoles={["admin"]} to also restrict by role (Phase 4/7 will use this).
export default function ProtectedRoute({ children, allowRoles }) {
  const { user, userData, role, isAdmin, loading } = useAuth();
  const location = useLocation();

  if (loading && !userData) return <Loading label="TyreSaathi start ho raha hai..." />;

  const isAuthenticated = !!(user || userData);

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const hasAllowedRole =
    !allowRoles ||
    allowRoles.includes(role) ||
    (allowRoles.includes("admin") && isAdmin);

  if (!hasAllowedRole) {
    return (
      <div className="auth-wrap">
        <div className="auth-card" style={{ textAlign: "center" }}>
          <h1 className="brand-font auth-title" style={{ fontSize: 20 }}>Access Nahi Hai</h1>
          <p className="auth-sub">Ye page sirf {Array.isArray(allowRoles) ? allowRoles.join(" / ") : String(allowRoles || "")} role ke liye hai.</p>
        </div>
      </div>
    );
  }

  return children;
}
