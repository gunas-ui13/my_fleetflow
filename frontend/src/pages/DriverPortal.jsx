import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Truck,
  Package,
  Upload,
  ShieldCheck,
  Phone,
  CheckCircle2,
  AlertTriangle,
  FileText,
  ExternalLink,
  Settings as SettingsIcon,
  ArrowRight,
  BarChart3,
  CalendarCheck,
  History,
  Plus,
} from "lucide-react";
import apiClient from "../api/client";
import AppShell from "../components/AppShell";

const BACKEND_BASE = import.meta.env.VITE_API_BASE_URL
  ? import.meta.env.VITE_API_BASE_URL.replace("/api/v1", "")
  : "https://my-fleetflow.onrender.com";

export default function DriverPortal() {
  const navigate = useNavigate();
  const [driver, setDriver] = useState(null);
  const [shipments, setShipments] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [attendance, setAttendance] = useState({
    total_days_logged: 0,
    present_days: 0,
    attendance_rate_pct: 0,
    records: [],
  });
  const [activityLogs, setActivityLogs] = useState([]);
  const [activeTab, setActiveTab] = useState("analytics"); // analytics | attendance | logs
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [toastMsg, setToastMsg] = useState("");
  const [uploadingDoc, setUploadingDoc] = useState("");

  // Self-service vehicle registration state
  const [showVehicleForm, setShowVehicleForm] = useState(false);
  const [vehReg, setVehReg] = useState("");
  const [vehType, setVehType] = useState("Heavy Truck");
  const [vehCapacity, setVehCapacity] = useState("");
  const [vehFuel, setVehFuel] = useState("Diesel");
  const [vehSubmitting, setVehSubmitting] = useState(false);
  const [vehError, setVehError] = useState("");

  const fetchPortal = async () => {
    try {
      const res = await apiClient.get("/drivers/me/portal");
      const drv = res.data.driver;
      setDriver(drv);
      setShipments(res.data.shipments || []);

      if (drv?.id) {
        const [anRes, atRes, lgRes] = await Promise.all([
          apiClient.get(`/drivers/${drv.id}/analytics`),
          apiClient.get(`/drivers/${drv.id}/attendance`),
          apiClient.get(`/drivers/${drv.id}/activity-logs`),
        ]);
        setAnalytics(anRes.data);
        setAttendance(atRes.data);
        setActivityLogs(lgRes.data);
      }
    } catch (err) {
      if (err.response?.status === 401) {
        localStorage.clear();
        navigate("/");
        return;
      }
      setErrorMsg(
        err.response?.data?.detail || "Unable to load driver profile. Contact Administrator."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPortal();
  }, []);

  const notify = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 4000);
  };

  const handleRegisterVehicle = async (e) => {
    e.preventDefault();
    setVehError("");
    setVehSubmitting(true);
    try {
      await apiClient.post("/drivers/me/register-vehicle", {
        registration_number: vehReg.trim().toUpperCase(),
        vehicle_type: vehType,
        capacity_kg: parseFloat(vehCapacity),
        fuel_type: vehFuel,
      });
      setShowVehicleForm(false);
      setVehReg("");
      setVehCapacity("");
      notify("Vehicle registered and linked to your profile!");
      await fetchPortal();
    } catch (err) {
      setVehError(err.response?.data?.detail || "Could not register vehicle.");
    } finally {
      setVehSubmitting(false);
    }
  };

  const handleFileUpload = async (docType, file) => {
    if (!file) return;
    setUploadingDoc(docType);
    try {
      const formData = new FormData();
      formData.append("doc_type", docType);
      formData.append("file", file);
      const res = await apiClient.post("/drivers/me/documents", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setDriver(res.data);
      notify("Document uploaded and visible to Fleet Administrator.");

      // Refresh activity logs so the DOCUMENT_UPLOADED entry appears right away
      if (res.data?.id) {
        const lgRes = await apiClient.get(`/drivers/${res.data.id}/activity-logs`);
        setActivityLogs(lgRes.data);
      }
    } catch (err) {
      alert(err.response?.data?.detail || "Upload failed.");
    } finally {
      setUploadingDoc("");
    }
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

  if (loading) {
    return (
      <AppShell title="My Driver Console" subtitle="Loading your assigned vehicle and credentials...">
        <div className="p-12 text-center text-sm text-slate-400">Loading driver portal...</div>
      </AppShell>
    );
  }

  if (errorMsg) {
    return (
      <AppShell title="My Driver Console" subtitle="Driver Account Status">
        <div className="p-6 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title="My Driver Console"
      subtitle="View your assigned vehicle, active trips, performance metrics, and verification documents."
    >
      {toastMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2 shadow-xs">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Top Row: Assigned Vehicle Card + License Status Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Assigned Vehicle (7 Cols) */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-indigo-100/90 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Truck className="w-5 h-5 text-indigo-600" />
              <span>Assigned Vehicle</span>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
              Duty: {driver.status}
            </span>
          </div>

          {driver.assigned_vehicle ? (
            <div className="p-5 rounded-2xl bg-gradient-to-r from-indigo-50/80 via-white to-teal-50/80 border border-indigo-100 grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400">Registration</div>
                <div className="font-mono text-base font-extrabold text-slate-900 mt-1">
                  {driver.assigned_vehicle.registration_number}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400">Vehicle Class</div>
                <div className="text-sm font-bold text-slate-800 mt-1">
                  {driver.assigned_vehicle.vehicle_type}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400">Payload / Fuel</div>
                <div className="text-sm font-bold text-slate-800 mt-1">
                  {driver.assigned_vehicle.capacity_kg} kg • {driver.assigned_vehicle.fuel_type}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400">Operational State</div>
                <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                  {driver.assigned_vehicle.status}
                </span>
              </div>
            </div>
          ) : (
            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-4">
              <div className="text-center space-y-1">
                <div className="text-sm font-bold text-slate-700">
                  No Vehicle Currently Assigned
                </div>
                <p className="text-xs text-slate-500">
                  Have your own vehicle? Register it below to link it to your profile and Fleet Manager&apos;s registry.
                </p>
              </div>

              {!showVehicleForm ? (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      setVehError("");
                      setShowVehicleForm(true);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Register My Vehicle</span>
                  </button>
                </div>
              ) : (
                <form onSubmit={handleRegisterVehicle} className="space-y-3 bg-white p-4 rounded-xl border border-slate-200">
                  {vehError && (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs">
                      {vehError}
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Registration Number
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., KA-05-MN-1122"
                      value={vehReg}
                      onChange={(e) => setVehReg(e.target.value)}
                      className="w-full border border-slate-200 bg-slate-50 rounded-xl px-3 py-2 text-xs focus:bg-white focus:outline-none focus:border-indigo-600"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Vehicle Type
                      </label>
                      <select
                        value={vehType}
                        onChange={(e) => setVehType(e.target.value)}
                        className="w-full border border-slate-200 bg-slate-50 rounded-xl px-3 py-2 text-xs focus:bg-white focus:outline-none focus:border-indigo-600"
                      >
                        <option value="Heavy Truck">Heavy Truck</option>
                        <option value="Container Carrier">Container Carrier</option>
                        <option value="Delivery Van">Delivery Van</option>
                        <option value="Refrigerated Truck">Refrigerated Truck</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Fuel Type
                      </label>
                      <select
                        value={vehFuel}
                        onChange={(e) => setVehFuel(e.target.value)}
                        className="w-full border border-slate-200 bg-slate-50 rounded-xl px-3 py-2 text-xs focus:bg-white focus:outline-none focus:border-indigo-600"
                      >
                        <option value="Diesel">Diesel</option>
                        <option value="Electric">Electric</option>
                        <option value="CNG">CNG</option>
                        <option value="Petrol">Petrol</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Capacity (kg)
                      </label>
                      <input
                        type="number"
                        required
                        min="100"
                        placeholder="e.g., 5000"
                        value={vehCapacity}
                        onChange={(e) => setVehCapacity(e.target.value)}
                        className="w-full border border-slate-200 bg-slate-50 rounded-xl px-3 py-2 text-xs focus:bg-white focus:outline-none focus:border-indigo-600"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setVehError("");
                        setShowVehicleForm(false);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 rounded-xl"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={vehSubmitting}
                      className="px-4 py-1.5 text-xs font-bold bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-60"
                    >
                      {vehSubmitting ? "Registering..." : "Save Vehicle"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Commercial Permit Summary (5 Cols) */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-base font-bold text-slate-900">
              <ShieldCheck className="w-5 h-5 text-teal-600" />
              <span>License & Compliance</span>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                driver.is_license_valid
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-rose-50 text-rose-700 border border-rose-200"
              }`}
            >
              {driver.is_license_valid ? "Valid Permit" : "Expired"}
            </span>
          </div>

          <div className="text-xs space-y-2 text-slate-600 pt-1">
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span>License Number</span>
              <span className="font-mono font-bold text-slate-900">{driver.license_number}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span>Permit Category</span>
              <span className="font-bold text-indigo-700">{driver.license_type}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span>Valid Until</span>
              <span className="font-bold text-slate-900">{driver.license_expiry}</span>
            </div>
          </div>
        </div>
      </div>

      {/* My Performance, Attendance & Activity Logs */}
      <div className="bg-white rounded-2xl border border-indigo-100/90 shadow-xs overflow-hidden">
        <div className="px-6 pt-4 bg-gradient-to-r from-indigo-50/70 via-white to-teal-50/70 border-b border-indigo-100/70 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-900 pb-3">
            My Performance, Attendance & Activity
          </h2>
          <div className="flex gap-2">
            <button
              onClick={() => setActiveTab("analytics")}
              className={`px-3.5 py-2 text-xs font-bold rounded-t-xl border-b-2 flex items-center gap-1.5 transition ${
                activeTab === "analytics"
                  ? "border-indigo-600 text-indigo-700 bg-white"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> Performance
            </button>
            <button
              onClick={() => setActiveTab("attendance")}
              className={`px-3.5 py-2 text-xs font-bold rounded-t-xl border-b-2 flex items-center gap-1.5 transition ${
                activeTab === "attendance"
                  ? "border-indigo-600 text-indigo-700 bg-white"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <CalendarCheck className="w-3.5 h-3.5" /> Attendance ({attendance.attendance_rate_pct}%)
            </button>
            <button
              onClick={() => setActiveTab("logs")}
              className={`px-3.5 py-2 text-xs font-bold rounded-t-xl border-b-2 flex items-center gap-1.5 transition ${
                activeTab === "logs"
                  ? "border-indigo-600 text-indigo-700 bg-white"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <History className="w-3.5 h-3.5" /> Activity Logs ({activityLogs.length})
            </button>
          </div>
        </div>

        <div className="p-6">
          {activeTab === "analytics" && analytics && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                  <div className="text-[11px] font-semibold text-slate-500">Total Trips</div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1">
                    {analytics.total_trips}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-100">
                  <div className="text-[11px] font-semibold text-emerald-700">Delivered</div>
                  <div className="text-2xl font-extrabold text-emerald-800 mt-1">
                    {analytics.delivered}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-100">
                  <div className="text-[11px] font-semibold text-indigo-700">In Transit</div>
                  <div className="text-2xl font-extrabold text-indigo-800 mt-1">
                    {analytics.in_transit}
                  </div>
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
                    <span className="font-extrabold text-indigo-700">
                      {analytics.completion_rate_pct}%
                    </span>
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
                    <span className="font-extrabold text-teal-700">
                      {analytics.on_time_rate_pct}%
                    </span>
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
          )}

          {activeTab === "attendance" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                <span>
                  Attendance History ({attendance.present_days} / {attendance.total_days_logged} days present)
                </span>
                <span className="text-indigo-700">{attendance.attendance_rate_pct}% Rate</span>
              </div>
              {attendance.records.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-2xl">
                  No attendance records logged yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden">
                  {attendance.records.map((rec) => (
                    <div
                      key={rec.id}
                      className="px-4 py-3 flex items-center justify-between text-xs bg-white"
                    >
                      <div>
                        <span className="font-bold text-slate-800">{rec.date}</span>
                        {rec.notes && <span className="text-slate-400 ml-2">• {rec.notes}</span>}
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border font-bold text-[11px] ${attPill(
                          rec.status
                        )}`}
                      >
                        {rec.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "logs" && (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {activityLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-2xl">
                  No activity logged for your profile yet.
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

      {/* Assigned Shipments */}
      <div className="bg-white rounded-2xl border border-indigo-100/90 shadow-xs overflow-hidden">
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-50/70 via-white to-teal-50/70 border-b border-indigo-100/70 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Package className="w-4 h-4 text-indigo-600" />
            <span>My Assigned Shipments ({shipments.length})</span>
          </div>
          <button
            onClick={() => navigate("/shipments")}
            className="text-xs font-bold text-indigo-600 hover:text-indigo-800"
          >
            Open Live Transit Controls →
          </button>
        </div>

        {shipments.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No shipments assigned to your vehicle right now.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {shipments.map((s) => (
              <div key={s.id} className="px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="font-mono text-xs font-bold text-indigo-700">
                    {s.tracking_number}
                  </div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">
                    {s.origin_address} → {s.destination_address}
                  </div>
                  <div className="text-xs text-slate-500">Cargo Payload: {s.weight_kg} kg</div>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {s.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Driver Documents & Account Shortcut Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Document Uploads (Photo, License, ID Proof) */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <FileText className="w-5 h-5 text-indigo-600" />
            <span>Driver KYC & Verification Documents</span>
          </div>
          <p className="text-xs text-slate-500">
            Uploaded documents sync directly with your Fleet Administrator&apos;s Driver Roster.
          </p>

          {[
            { key: "photo", label: "Driver Profile Photo", url: driver.profile_photo_url },
            { key: "license", label: "Commercial Driving License Scan", url: driver.license_doc_url },
            { key: "id_proof", label: "Government ID Proof (Aadhaar / PAN)", url: driver.id_proof_url },
          ].map((doc) => (
            <div
              key={doc.key}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-xs font-bold text-slate-800">{doc.label}</div>
                {doc.url ? (
                  <a
                    href={`${BACKEND_BASE}${doc.url}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline mt-0.5"
                  >
                    Uploaded • View File <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span className="text-[11px] text-amber-600 font-medium">Pending upload</span>
                )}
              </div>

              <label className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer flex items-center gap-1.5 transition">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingDoc === doc.key ? "Uploading..." : "Upload"}</span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.pdf"
                  className="hidden"
                  onChange={(e) => handleFileUpload(doc.key, e.target.files?.[0])}
                />
              </label>
            </div>
          ))}
        </div>

        {/* Account & Settings Shortcut */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-base font-bold text-slate-900">
              <SettingsIcon className="w-5 h-5 text-teal-600" />
              <span>Account & Settings</span>
            </div>

            <div className="text-xs space-y-2.5 text-slate-600 pt-1">
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span>Full Name</span>
                <span className="font-bold text-slate-900">{driver.full_name}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-indigo-500" /> Mobile Number
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {driver.phone || "Not set"}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              Update your name, phone number, notification preferences, theme, and login password from the unified Settings page.
            </p>
          </div>

          <button
            onClick={() => navigate("/settings")}
            className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition"
          >
            <span>Open Profile & Security Settings</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </AppShell>
  );
}