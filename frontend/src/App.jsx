import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Dashboard from "./pages/Dashboard";
import Shipments from "./pages/Shipments";
import RoutePlanner from "./pages/RoutePlanner";
import TripScheduling from "./pages/TripScheduling";
import LiveTracking from "./pages/LiveTracking";
import Drivers from "./pages/Drivers";
import Maintenance from "./pages/Maintenance";
import Analytics from "./pages/Analytics";
import FleetPerformance from "./pages/FleetPerformance";
import FuelMonitoring from "./pages/FuelMonitoring";
import BackgroundJobs from "./pages/BackgroundJobs";
import UserManagement from "./pages/UserManagement";
import DriverPortal from "./pages/DriverPortal";
import Reports from "./pages/Reports";
import Alerts from "./pages/Alerts";
import Settings from "./pages/Settings";

const ROLE_HOME = {
  Administrator: "/dashboard",
  "Fleet Manager": "/fleet-performance",
  Dispatcher: "/shipments",
  Driver: "/driver-portal",
};

function ProtectedRoute({ allowedRoles, children }) {
  const token = localStorage.getItem("token");
  const role = (localStorage.getItem("role") || "").trim();

  if (!token || !role) {
    return <Navigate to="/" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to={ROLE_HOME[role] || "/"} replace />;
  }

  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/register" element={<Register />} />

        {/* Driver-only landing page */}
        <Route
          path="/driver-portal"
          element={
            <ProtectedRoute allowedRoles={["Driver"]}>
              <DriverPortal />
            </ProtectedRoute>
          }
        />

        {/* Admin (stats + provision) & Fleet Manager (account list) */}
        <Route
          path="/users"
          element={
            <ProtectedRoute allowedRoles={["Administrator", "Fleet Manager"]}>
              <UserManagement />
            </ProtectedRoute>
          }
        />

        <Route
          path="/dashboard"
          element={
            <ProtectedRoute
              allowedRoles={["Administrator", "Fleet Manager", "Dispatcher"]}
            >
              <Dashboard />
            </ProtectedRoute>
          }
        />

        <Route
          path="/shipments"
          element={
            <ProtectedRoute allowedRoles={["Fleet Manager", "Dispatcher"]}>
              <Shipments />
            </ProtectedRoute>
          }
        />

        <Route
          path="/route-planner"
          element={
            <ProtectedRoute allowedRoles={["Fleet Manager", "Dispatcher"]}>
              <RoutePlanner />
            </ProtectedRoute>
          }
        />

        <Route
          path="/scheduling"
          element={
            <ProtectedRoute allowedRoles={["Fleet Manager", "Dispatcher"]}>
              <TripScheduling />
            </ProtectedRoute>
          }
        />

        <Route
          path="/live-tracking"
          element={
            <ProtectedRoute
              allowedRoles={["Fleet Manager", "Dispatcher", "Driver"]}
            >
              <LiveTracking />
            </ProtectedRoute>
          }
        />

        <Route
          path="/drivers"
          element={
            <ProtectedRoute allowedRoles={["Fleet Manager", "Dispatcher"]}>
              <Drivers />
            </ProtectedRoute>
          }
        />

        <Route
          path="/maintenance"
          element={
            <ProtectedRoute allowedRoles={["Fleet Manager"]}>
              <Maintenance />
            </ProtectedRoute>
          }
        />

        <Route
          path="/analytics"
          element={
            <ProtectedRoute allowedRoles={["Fleet Manager"]}>
              <Analytics />
            </ProtectedRoute>
          }
        />

        <Route
          path="/fleet-performance"
          element={
            <ProtectedRoute allowedRoles={["Fleet Manager"]}>
              <FleetPerformance />
            </ProtectedRoute>
          }
        />

        <Route
          path="/fuel-monitoring"
          element={
            <ProtectedRoute allowedRoles={["Fleet Manager"]}>
              <FuelMonitoring />
            </ProtectedRoute>
          }
        />

        <Route
          path="/reports"
          element={
            <ProtectedRoute allowedRoles={["Fleet Manager"]}>
              <Reports />
            </ProtectedRoute>
          }
        />

        <Route
          path="/alerts"
          element={
            <ProtectedRoute
              allowedRoles={[
                "Administrator",
                "Fleet Manager",
                "Dispatcher",
                "Driver",
              ]}
            >
              <Alerts />
            </ProtectedRoute>
          }
        />

        <Route
          path="/settings"
          element={
            <ProtectedRoute
              allowedRoles={[
                "Administrator",
                "Fleet Manager",
                "Dispatcher",
                "Driver",
              ]}
            >
              <Settings />
            </ProtectedRoute>
          }
        />

        {/* Fleet Manager (manage & trigger) & Administrator (read-only monitoring) */}
        <Route
          path="/jobs"
          element={
            <ProtectedRoute allowedRoles={["Administrator", "Fleet Manager"]}>
              <BackgroundJobs />
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}