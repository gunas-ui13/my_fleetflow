import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  UserCheck,
  Plus,
  ShieldCheck,
  ShieldAlert,
  Truck,
  Phone,
  AlertTriangle,
  Mail,
  KeyRound,
  FileText,
  ExternalLink,
  CheckCircle2,
  BarChart3,
  CalendarCheck,
  History,
  X,
  Loader2,
} from "lucide-react";
import apiClient from "../api/client";
import AppShell from "../components/AppShell";

const BACKEND_BASE = import.meta.env.VITE_API_BASE_URL
  ? import.meta.env.VITE_API_BASE_URL.replace("/api/v1", "")
  : "https://my-fleetflow.onrender.com";

export default function Drivers() {
  const navigate = useNavigate();
  const userRole = (localStorage.getItem("role") || "").trim();
  const isFleetManager = userRole === "Fleet Manager";

  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);

  const [showAddModal, setShowAddModal] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [licenseType, setLicenseType] = useState("HMV");
  const [licenseExpiry, setLicenseExpiry] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [issuedCreds, setIssuedCreds] = useState(null);

  // Driver Insights Modal State (Performance, Attendance, Activity Logs)
  const [selectedDriver, setSelectedDriver] = useState(null);
  const [activeTab, setActiveTab] = useState("analytics"); // analytics | attendance | logs
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [analytics, setAnalytics] = useState(null);
  const [attendance, setAttendance] = useState({ total_days_logged: 0, present_days: 0, attendance_rate_pct: 0, records: [] });
  const [activityLogs, setActivityLogs] = useState([]);

  // Mark Attendance Form (Fleet Manager only)
  const todayStr = new Date().toISOString().split("T")[0];
  const [attDate, setAttDate] = useState(todayStr);
  const [attStatus, setAttStatus] = useState("Present");
  const [attNotes, setAttNotes] = useState("");
  const [attSaving, setAttSaving] = useState(false);

  const fetchAll = async () => {
    try {
      const [drvRes, vehRes] = await Promise.all([
        apiClient.get("/drivers/"),
        apiClient.get("/vehicles/"),
      ]);
      setDrivers(drvRes.data);
      setVehicles(vehRes.data);
    } catch (err) {
      if (err.response?.status === 401) {
        localStorage.clear();
        navigate("/");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const openDriverInsights = async (driver) => {
    setSelectedDriver(driver);
    setActiveTab("analytics");
    setInsightsLoading(true);
    try {
      const [anRes, atRes, lgRes] = await Promise.all([
        apiClient.get(`/drivers/${driver.id}/analytics`),
        apiClient.get(`/drivers/${driver.id}/attendance`),
        apiClient.get(`/drivers/${driver.id}/activity-logs`),
      ]);
      setAnalytics(anRes.data);
      setAttendance(atRes.data);
      setActivityLogs(lgRes.data);
    } catch (err) {
      console.error("Failed to load driver insights:", err);
    } finally {
      setInsightsLoading(false);
    }
  };

  const handleMarkAttendance = async (e) => {
    e.preventDefault();
    if (!selectedDriver) return;
    setAttSaving(true);
    try {
      await apiClient.post(`/drivers/${selectedDriver.id}/attendance`, {
        attendance_date: attDate,
        status: attStatus,
        notes: attNotes || null,
      });
      setAttNotes("");
      const [atRes, lgRes] = await Promise.all([
        apiClient.get(`/drivers/${selectedDriver.id}/attendance`),
        apiClient.get(`/drivers/${selectedDriver.id}/activity-logs`),
      ]);
      setAttendance(atRes.data);
      setActivityLogs(lgRes.data);
    } catch (err) {
      alert(err.response?.data?.detail || "Could not mark attendance.");
    } finally {
      setAttSaving(false);
    }
  };

  const handleRegisterDriver = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    try {
      await apiClient.post("/drivers/", {
        full_name: fullName,
        email: email.trim().toLowerCase(),
        password,
        phone,
        license_number: licenseNumber,
        license_type: licenseType,
        license_expiry: licenseExpiry,
      });
      setIssuedCreds({
        name: fullName,
        email: email.trim().toLowerCase(),
        password,
      });
      setShowAddModal(false);
      setFullName("");
      setEmail("");
      setPassword("");
      setPhone("");
      setLicenseNumber("");
      setLicenseExpiry("");
      fetchAll();
    } catch (err) {
      const detail = err.response?.data?.detail;
      if (Array.isArray(detail)) {
        setErrorMsg(detail.map((d) => `${d.loc?.slice(-1)[0]}: ${d.msg}`).join(", "));
      } else {
        setErrorMsg(typeof detail === "string" ? detail : "Failed to register driver.");
      }
    }
  };

  const handleAssignVehicle = async (driverId, vehicleIdStr) => {
    try {
      await apiClient.patch(`/drivers/${driverId}/assign-vehicle`, {
        vehicle_id: vehicleIdStr ? parseInt(vehicleIdStr, 10) : null,
      });
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.detail || "Vehicle assignment failed");
    }
  };

  const handleStatusChange = async (driverId, newStatus) => {
    try {
      await apiClient.patch(`/drivers/${driverId}/status`, { status: newStatus });
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.detail || "Status update failed");
    }
  };

  const statusPill = (status) => {
    const map = {
      Available: "bg-emerald-50 text-emerald-700 border-emerald-200",
      "On Duty": "bg-indigo-50 text-indigo-700 border-indigo-200",
      "Off Duty": "bg-slate-100 text-slate-600 border-slate-200",
      Suspended: "bg-rose-50 text-rose-700 border-rose-200",
    };
    return map[status] || "bg-slate-100 text-slate-600";
  };

  const attPill = (status) => {
    const map = {
      Present: "bg-emerald-50 text-emerald-700 border-emerald-200",
      Absent: "bg-rose-50 text-rose-700 border-rose-200",
      "On Leave": "bg-amber-50 text-amber-700 border-amber-200",
      "Half Day": "bg-indigo-50 text-indigo-700 border-indigo-200",
    };
    return map[status] || "bg-slate-100 text-slate-600";
  };

  const getAvailableVehiclesForDriver = (currentDriver) => {
    const takenByOthers = new Set(
      drivers
        .filter(
          (other) =>
            other.id !== currentDriver.id &&
            other.assigned_vehicle_id !== null &&
            other.status !== "Off Duty" &&
            other.status !== "Suspended"
        )
        .map((other) => other.assigned_vehicle_id)
    );

    return vehicles.filter(
      (v) => v.status !== "Maintenance" && !takenByOthers.has(v.id)
    );
  };

  const compliantCount = drivers.filter((d) => d.is_license_valid).length;
  const onDutyCount = drivers.filter((d) => d.status === "On Duty").length;

  return (
    <AppShell
      title="Driver Roster & Compliance"
      subtitle={
        isFleetManager
          ? "Provision driver login credentials, verify HMV/LMV permits & KYC uploads, and assign vehicles."
          : "View live driver availability, license compliance, and vehicle pairings."
      }
      actions={
        isFleetManager && (
          <button
            onClick={() => {
              setErrorMsg("");
              setShowAddModal(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 text-xs font-bold shadow-md flex items-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" /> Onboard Driver
          </button>
        )
      }
    >
      {/* Shareable Driver Credentials Banner */}
      {issuedCreds && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <span className="font-bold">
                Driver account provisioned for {issuedCreds.name}!
              </span>{" "}
              Share these login credentials — Email:{" "}
              <span className="font-mono font-bold bg-white px-2 py-0.5 rounded border border-emerald-200">
                {issuedCreds.email}
              </span>{" "}
              | Temp Password:{" "}
              <span className="font-mono font-bold bg-white px-2 py-0.5 rounded border border-emerald-200">
                {issuedCreds.password}
              </span>
            </div>
          </div>
          <button
            onClick={() => setIssuedCreds(null)}
            className="text-emerald-700 font-bold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top 3 Compliance & Duty KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Registered Drivers</span>
            <UserCheck className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">{drivers.length}</div>
          <span className="text-xs text-slate-400">Active driver profiles</span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active On-Duty Pairings</span>
            <Truck className="w-4 h-4 text-teal-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">{onDutyCount}</div>
          <span className="text-xs text-teal-600 font-semibold">Paired with fleet assets</span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Valid License Compliance</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {compliantCount} / {drivers.length}
          </div>
          <span className="text-xs text-emerald-600 font-semibold">Active HMV/LMV permits</span>
        </div>
      </div>

      {/* Driver Roster Table */}
      <div className="bg-white rounded-2xl border border-indigo-100/90 shadow-xs overflow-hidden">
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-50/70 via-white to-teal-50/70 border-b border-indigo-100/70">
          <h2 className="text-base font-bold text-slate-900">
            Commercial Driver Directory ({drivers.length})
          </h2>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">Loading driver roster...</div>
        ) : drivers.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            {isFleetManager
              ? 'No drivers onboarded yet. Click "Onboard Driver" to issue credentials and register an operator.'
              : "No drivers registered yet."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="px-6 py-3.5">Driver & Login</th>
                  <th className="px-6 py-3.5">License & Class</th>
                  <th className="px-6 py-3.5">KYC Docs</th>
                  <th className="px-6 py-3.5">Assigned Vehicle</th>
                  <th className="px-6 py-3.5">Duty Status</th>
                  {isFleetManager && (
                    <th className="px-6 py-3.5 text-right">Insights</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {drivers.map((d) => {
                  const eligibleVehicles = getAvailableVehiclesForDriver(d);
                  return (
                    <tr key={d.id} className="hover:bg-indigo-50/30 transition">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          {d.profile_photo_url ? (
                            <img
                              src={`${BACKEND_BASE}${d.profile_photo_url}`}
                              alt={d.full_name}
                              className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0">
                              {d.full_name.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="font-bold text-slate-900">{d.full_name}</div>
                            <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                              <span className="flex items-center gap-1">
                                <Phone className="w-3 h-3 text-indigo-500" /> {d.phone}
                              </span>
                              {d.email && (
                                <span className="text-slate-400">• {d.email}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <div className="font-mono text-xs font-bold text-slate-800">
                          {d.license_number}
                        </div>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className="text-[11px] font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
                            {d.license_type} • Exp: {d.license_expiry}
                          </span>
                          {d.is_license_valid ? (
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                          )}
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          {d.license_doc_url ? (
                            <a
                              href={`${BACKEND_BASE}${d.license_doc_url}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 font-semibold hover:underline"
                            >
                              <FileText className="w-3 h-3" /> License <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-400">
                              No License
                            </span>
                          )}
                          {d.id_proof_url ? (
                            <a
                              href={`${BACKEND_BASE}${d.id_proof_url}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold hover:underline"
                            >
                              <FileText className="w-3 h-3" /> ID Proof <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-400">
                              No ID
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        {isFleetManager ? (
                          <select
                            value={d.assigned_vehicle_id || ""}
                            onChange={(e) => handleAssignVehicle(d.id, e.target.value)}
                            className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-600 cursor-pointer"
                          >
                            <option value="">Unassigned</option>
                            {eligibleVehicles.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.registration_number} ({v.vehicle_type})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs font-semibold text-slate-700">
                            {d.assigned_vehicle
                              ? `${d.assigned_vehicle.registration_number} (${d.assigned_vehicle.vehicle_type})`
                              : "Unassigned"}
                          </span>
                        )}
                      </td>

                      <td className="px-6 py-4">
                        {isFleetManager ? (
                          <select
                            value={d.status}
                            onChange={(e) => handleStatusChange(d.id, e.target.value)}
                            className={`text-xs font-bold px-3 py-1.5 rounded-full border focus:outline-none cursor-pointer ${statusPill(
                              d.status
                            )}`}
                          >
                            <option value="Available">Available</option>
                            <option value="On Duty">On Duty</option>
                            <option value="Off Duty">Off Duty</option>
                            <option value="Suspended">Suspended</option>
                          </select>
                        ) : (
                          <span
                            className={`inline-flex text-xs font-bold px-3 py-1 rounded-full border ${statusPill(
                              d.status
                            )}`}
                          >
                            {d.status}
                          </span>
                        )}
                      </td>

                      {isFleetManager && (
                        <td className="px-6 py-4 text-right">
                          <button
                            onClick={() => openDriverInsights(d)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold transition"
                          >
                            <BarChart3 className="w-3.5 h-3.5" /> Insights
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Driver Insights Modal (Fleet Manager only) */}
      {isFleetManager && selectedDriver && (
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 z-50"
          onClick={() => setSelectedDriver(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-100 overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5 bg-gradient-to-r from-indigo-600 via-violet-600 to-teal-500" />
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">
                  {selectedDriver.full_name} — Driver Insights
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Driver ID #{selectedDriver.id} • {selectedDriver.license_number} ({selectedDriver.license_type})
                </p>
              </div>
              <button
                onClick={() => setSelectedDriver(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-6 pt-3 border-b border-slate-100 flex gap-2">
              <button
                onClick={() => setActiveTab("analytics")}
                className={`px-3.5 py-2 text-xs font-bold rounded-t-xl border-b-2 flex items-center gap-1.5 transition ${
                  activeTab === "analytics"
                    ? "border-indigo-600 text-indigo-700 bg-indigo-50/50"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" /> Performance
              </button>
              <button
                onClick={() => setActiveTab("attendance")}
                className={`px-3.5 py-2 text-xs font-bold rounded-t-xl border-b-2 flex items-center gap-1.5 transition ${
                  activeTab === "attendance"
                    ? "border-indigo-600 text-indigo-700 bg-indigo-50/50"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <CalendarCheck className="w-3.5 h-3.5" /> Attendance ({attendance.attendance_rate_pct}%)
              </button>
              <button
                onClick={() => setActiveTab("logs")}
                className={`px-3.5 py-2 text-xs font-bold rounded-t-xl border-b-2 flex items-center gap-1.5 transition ${
                  activeTab === "logs"
                    ? "border-indigo-600 text-indigo-700 bg-indigo-50/50"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <History className="w-3.5 h-3.5" /> Activity Logs ({activityLogs.length})
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1">
              {insightsLoading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading driver insights...
                </div>
              ) : activeTab === "analytics" && analytics ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                      <div className="text-[11px] font-semibold text-slate-500">Total Trips</div>
                      <div className="text-2xl font-extrabold text-slate-900 mt-1">{analytics.total_trips}</div>
                    </div>
                    <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-100">
                      <div className="text-[11px] font-semibold text-emerald-700">Delivered</div>
                      <div className="text-2xl font-extrabold text-emerald-800 mt-1">{analytics.delivered}</div>
                    </div>
                    <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-100">
                      <div className="text-[11px] font-semibold text-indigo-700">In Transit</div>
                      <div className="text-2xl font-extrabold text-indigo-800 mt-1">{analytics.in_transit}</div>
                    </div>
                    <div className="p-4 rounded-2xl bg-rose-50 border border-rose-100">
                      <div className="text-[11px] font-semibold text-rose-700">Delayed / Cancel</div>
                      <div className="text-2xl font-extrabold text-rose-800 mt-1">
                        {analytics.delayed} / {analytics.cancelled}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-4 rounded-2xl border border-slate-200/80 bg-white">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-600 mb-2">
                        <span>Trip Completion Rate</span>
                        <span className="font-extrabold text-indigo-700">{analytics.completion_rate_pct}%</span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 rounded-full"
                          style={{ width: `${Math.min(100, analytics.completion_rate_pct)}%` }}
                        />
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl border border-slate-200/80 bg-white">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-600 mb-2">
                        <span>On-Time Delivery Rate</span>
                        <span className="font-extrabold text-teal-700">{analytics.on_time_rate_pct}%</span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-500 rounded-full"
                          style={{ width: `${Math.min(100, analytics.on_time_rate_pct)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : activeTab === "attendance" ? (
                <div className="space-y-5">
                  <form
                    onSubmit={handleMarkAttendance}
                    className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
                  >
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Date</label>
                      <input
                        type="date"
                        required
                        value={attDate}
                        onChange={(e) => setAttDate(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-600"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Status</label>
                      <select
                        value={attStatus}
                        onChange={(e) => setAttStatus(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-600"
                      >
                        <option value="Present">Present</option>
                        <option value="Absent">Absent</option>
                        <option value="On Leave">On Leave</option>
                        <option value="Half Day">Half Day</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Notes</label>
                      <input
                        type="text"
                        placeholder="Optional note..."
                        value={attNotes}
                        onChange={(e) => setAttNotes(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-600"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={attSaving}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition disabled:opacity-60"
                    >
                      {attSaving ? "Saving..." : "Mark Attendance"}
                    </button>
                  </form>

                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-700">
                      Attendance History ({attendance.present_days} / {attendance.total_days_logged} days present)
                    </div>
                    {attendance.records.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-2xl">
                        No attendance records logged yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden">
                        {attendance.records.map((rec) => (
                          <div key={rec.id} className="px-4 py-3 flex items-center justify-between text-xs bg-white">
                            <div>
                              <span className="font-bold text-slate-800">{rec.date}</span>
                              {rec.notes && <span className="text-slate-400 ml-2">• {rec.notes}</span>}
                            </div>
                            <span className={`px-2.5 py-0.5 rounded-full border font-bold text-[11px] ${attPill(rec.status)}`}>
                              {rec.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activityLogs.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-2xl">
                      No activity logged for this driver yet.
                    </div>
                  ) : (
                    activityLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 flex items-start justify-between gap-3"
                      >
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-100 text-indigo-700">
                            {log.action.replace(/_/g, " ")}
                          </span>
                          <p className="text-xs font-medium text-slate-800 mt-1.5">{log.details}</p>
                        </div>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          {new Date(log.created_at).toLocaleString()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Onboard Driver & Provision Credentials Modal (Fleet Manager only) */}
      {isFleetManager && showAddModal && (
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 z-50"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-100 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5 bg-gradient-to-r from-indigo-600 via-violet-600 to-teal-500" />
            <div className="p-6 sm:p-7">
              <h3 className="text-lg font-extrabold text-slate-900">
                Onboard Driver & Issue Login Credentials
              </h3>
              <p className="text-xs text-slate-500 mt-1 mb-5">
                Creates both the driver&apos;s FleetFlow login account and verified commercial profile.
              </p>

              {errorMsg && (
                <div className="mb-4 p-3 rounded-xl bg-rose-50 text-rose-600 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}
                </div>
              )}

              <form onSubmit={handleRegisterDriver} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Anil Kumar"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Mobile Number
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., 9876543210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-indigo-50/60 border border-indigo-100">
                  <div>
                    <label className="block text-xs font-semibold text-indigo-950 mb-1 flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-indigo-600" /> Driver Login Email
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="anil.driver@fleetflow.in"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-indigo-200 rounded-xl focus:outline-none focus:border-indigo-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-indigo-950 mb-1 flex items-center gap-1">
                      <KeyRound className="w-3.5 h-3.5 text-indigo-600" /> Temporary Password
                    </label>
                    <input
                      type="text"
                      required
                      minLength={6}
                      placeholder="Driver@123"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-indigo-200 rounded-xl focus:outline-none focus:border-indigo-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      License Number
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="KA01-20223456234"
                      value={licenseNumber}
                      onChange={(e) => setLicenseNumber(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Permit Class
                    </label>
                    <select
                      value={licenseType}
                      onChange={(e) => setLicenseType(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
                    >
                      <option value="HMV">HMV (Heavy Truck)</option>
                      <option value="TRANS">Transport / Trailer</option>
                      <option value="LMV">LMV (Light Van)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    License Expiry Date
                  </label>
                  <input
                    type="date"
                    required
                    value={licenseExpiry}
                    onChange={(e) => setLicenseExpiry(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="px-4 py-2 text-sm font-medium text-slate-500 hover:bg-slate-100 rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 text-sm font-semibold bg-gradient-to-r from-indigo-600 to-violet-600 text-white rounded-xl hover:from-indigo-500 hover:to-violet-500 shadow-sm"
                  >
                    Create Driver & Credentials
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}