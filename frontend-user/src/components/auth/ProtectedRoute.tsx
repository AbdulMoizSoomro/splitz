import { useEffect } from "react";
import { Navigate, Outlet } from "react-router-dom";
import { useAuthStore } from "../../store/authStore";
import { authService } from "../../features/auth/authService";
import { RouteFallback } from "../layout/RouteFallback";

/**
 * Gates the signed-in pages. The token is in an HttpOnly cookie that script cannot read, so the
 * first visit asks the server whether a session exists, and waits for the answer rather than
 * bouncing a signed-in user to the login page on every reload.
 */
const ProtectedRoute = () => {
  const status = useAuthStore((state) => state.status);

  useEffect(() => {
    if (status === "unknown") {
      void authService.restoreSession();
    }
  }, [status]);

  if (status === "unknown") {
    return <RouteFallback />;
  }

  if (status === "anonymous") {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
