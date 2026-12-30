import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Wrench,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Clock,
  IndianRupee,
  Trash2,
  Download,
  BellRing,
  BarChart3,
} from "lucide-react";
import apiClient from "../api/client";
import AppShell from "../components/AppShell";

const CATEGORIES = [
  { value: "OIL_CHANGE", label: "Oil & Filter Change" },
  { value: "BRAKE_SERVICE", label: "Brake Pad & Air-Brake Inspection" },
  { value: "TIRE_REPLACEMENT", label: "Tire Rotation & Replacement" },
  { value: "ENGINE_SERVICE", label: "Engine & Transmission Diagnostics" },
  { value: "GENERAL_INSPECTION", label: "Preventative Safety Inspection" },
];

export default function Maintenance() {
  const navigate = useNavigate();
  const [logs, setLogs] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [alertData, setAlertData] = useState({
    total_alerts: 0,
    critical_count: 0,
    warning_count: 0,
    upcoming_count: 0,
    alerts: [],
    category_report: [],
  });
  const [loading, setLoading] = useState(true);

  // Schedule Maintenance Form
  const [vehicleId, setVehicleId] = useState("");
  const [category, setCategory] = useState("OIL_CHANGE");
  const [scheduledDate, setScheduledDate] = useState("");
  const [cost, setCost] = useState("");
  const [description, setDescription] = useState("");
  const [lockVehicleNow, setLockVehicleNow] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const fetchAll = async () => {
    try {
      const vehRes = await apiClient.get("/vehicles/");
      setVehicles(vehRes.data);
    } catch (err) {
      if (err.response?.status === 401) {
        localStorage.clear();
        navigate("/");
        return;
      }
      console.error("Vehicles fetch error:", err);
    }

    try {
      const [logRes, alertRes] = await Promise.all([
        apiClient.get("/maintenance/"),
        apiClient.get("/maintenance/alerts"),
      ]);
      setLogs(logRes.data);
      setAlertData(alertRes.data);
    } catch (err) {
      console.error("Maintenance fetch error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const handleScheduleService = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    try {
      await apiClient.post("/maintenance/", {
        vehicle_id: parseInt(vehicleId, 10),
        category,
        description,
        cost: parseFloat(cost || "0"),
        scheduled_date: new Date(scheduledDate).toISOString(),
        lock_vehicle_now: lockVehicleNow,
      });
      setVehicleId("");
      setDescription("");
      setCost("");
      setScheduledDate("");
      setLockVehicleNow(false);
      setSuccessMsg("Maintenance service scheduled successfully.");
      fetchAll();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErrorMsg(typeof detail === "string" ? detail : "Failed to schedule maintenance.");
    }
  };

  const handleStatusChange = async (logId, newStatus) => {
    try {
      await apiClient.patch(`/maintenance/${logId}/status`, { status: newStatus });
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.detail || "Could not update maintenance status.");
    }
  };

  const handleDelete = async (logId) => {
    try {
      await apiClient.delete(`/maintenance/${logId}`);
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.detail || "Delete failed.");
    }
  };

  const handleDownloadCsv = async () => {
    try {
      const res = await apiClient.get("/maintenance/report/export", {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", "fleetflow_maintenance_report.csv");
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      alert("Could not download maintenance report.");
    }
  };

  const statusPill = (status) => {
    if (status === "COMPLETED") return "bg-emerald-50 text-emerald-700 border-emerald-200";
    if (status === "IN_PROGRESS") return "bg-amber-50 text-amber-700 border-amber-200";
    return "bg-indigo-50 text-indigo-700 border-indigo-200";
  };

  const alertSeverityStyle = (severity) => {
    if (severity === "CRITICAL") return "bg-rose-50 border-rose-200 text-rose-800";
    if (severity === "WARNING") return "bg-amber-50 border-amber-200 text-amber-800";
    return "bg-indigo-50 border-indigo-200 text-indigo-800";
  };

  const activeBayCount = logs.filter((l) => l.status === "IN_PROGRESS").length;
  const overdueCount = logs.filter((l) => l.is_overdue).length;
  const totalCost = logs.reduce((acc, item) => acc + (item.cost || 0), 0);

  return (
    <AppShell
      title="Preventative Maintenance & Alerts"
      subtitle="Schedule servicing, monitor overdue inspection alerts, and export maintenance cost reports."
      actions={
        <button
          onClick={handleDownloadCsv}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 text-xs font-bold shadow-md flex items-center gap-1.5 transition"
        >
          <Download className="w-4 h-4" /> Export Maintenance Report (CSV)
        </button>
      }
    >
      {/* Top 3 Maintenance KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Vehicles In Service Bay</span>
            <Wrench className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">{activeBayCount}</div>
          <span className="text-xs text-amber-600 font-semibold">Locked from dispatch</span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Maintenance Alerts</span>
            <BellRing className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {alertData.total_alerts}
          </div>
          <span className="text-xs text-rose-600 font-semibold">
            {overdueCount} overdue • {alertData.upcoming_count} due within 7 days
          </span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Maintenance Spend</span>
            <IndianRupee className="w-4 h-4 text-teal-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            ₹{totalCost.toLocaleString()}
          </div>
          <span className="text-xs text-teal-600 font-semibold">
            Across {logs.length} service orders
          </span>
        </div>
      </div>

      {/* Automated Alerts & Category Cost Report Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <BellRing className="w-4 h-4 text-rose-600" />
              <span>Automated Maintenance Alerts ({alertData.total_alerts})</span>
            </div>
            <span className="text-[11px] font-semibold text-slate-400">
              Overdue, Bay & 7-Day Window
            </span>
          </div>

          {alertData.alerts.length === 0 ? (
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200/70 text-xs font-medium text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              No overdue or urgent maintenance alerts. All scheduled vehicles are compliant.
            </div>
          ) : (
            <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
              {alertData.alerts.map((al) => (
                <div
                  key={al.id}
                  className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${alertSeverityStyle(
                    al.severity
                  )}`}
                >
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span className="font-semibold">{al.message}</span>
                  </div>
                  <span className="font-bold uppercase text-[10px] px-2 py-0.5 rounded-full bg-white/70 shrink-0">
                    {al.severity}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <BarChart3 className="w-4 h-4 text-indigo-600" />
              <span>Cost Breakdown by Category</span>
            </div>
          </div>

          {alertData.category_report.length === 0 ? (
            <div className="p-4 text-xs text-slate-400">
              Schedule service orders to view cost distribution by service type.
            </div>
          ) : (
            <div className="space-y-2.5">
              {alertData.category_report.map((row) => (
                <div
                  key={row.category}
                  className="flex items-center justify-between text-xs bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-100"
                >
                  <div>
                    <span className="font-bold text-slate-800">
                      {row.category.replace("_", " ")}
                    </span>
                    <span className="text-slate-400 ml-2">({row.count} orders)</span>
                  </div>
                  <span className="font-extrabold text-teal-700">
                    ₹{row.total_cost.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Split Workspace: Left Schedule Form | Right Service Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
            <Wrench className="w-5 h-5 text-indigo-600" />
            <span>Schedule Service Order</span>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> {successMsg}
            </div>
          )}

          <form onSubmit={handleScheduleService} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Target Vehicle
              </label>
              <select
                required
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
              >
                <option value="" className="text-slate-900 bg-white">
                  Select fleet vehicle...
                </option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id} className="text-slate-900 bg-white">
                    {v.registration_number} — {v.vehicle_type} ({v.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Service Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value} className="text-slate-900 bg-white">
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Service Date & Time
                </label>
                <input
                  type="datetime-local"
                  required
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="w-full px-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Est. Cost (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="e.g., 4500"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Technician Notes
              </label>
              <input
                type="text"
                placeholder="e.g., 50,000 km scheduled oil & brake check"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
              />
            </div>

            <label className="flex items-center gap-2.5 p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 cursor-pointer">
              <input
                type="checkbox"
                checked={lockVehicleNow}
                onChange={(e) => setLockVehicleNow(e.target.checked)}
                className="rounded text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs font-semibold text-amber-900">
                Move vehicle to Maintenance bay immediately
              </span>
            </label>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-sm font-semibold shadow-sm flex items-center justify-center gap-2 transition"
            >
              <Plus className="w-4 h-4" /> Schedule Maintenance
            </button>
          </form>
        </div>

        <div className="lg:col-span-8 bg-white rounded-2xl border border-indigo-100/90 overflow-hidden shadow-xs">
          <div className="px-6 py-4 bg-gradient-to-r from-indigo-50/70 via-white to-teal-50/70 border-b border-indigo-100/70 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Maintenance & Inspection Logs ({logs.length})
            </h2>
            <span className="text-xs text-slate-500">Auto-syncs Vehicle Availability</span>
          </div>

          {loading ? (
            <div className="p-10 text-center text-sm text-slate-400">
              Loading maintenance records...
            </div>
          ) : logs.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-400">
              No maintenance logs scheduled yet. Use the form on the left to book a service slot.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {logs.map((item) => (
                <div
                  key={item.id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-indigo-50/30 transition"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 text-xs">
                      <span className="font-mono font-bold text-slate-900">
                        {item.vehicle_registration}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-md">
                        {item.category.replace("_", " ")}
                      </span>
                      {item.is_overdue && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-bold">
                          OVERDUE
                        </span>
                      )}
                    </div>

                    <div className="text-sm font-semibold text-slate-800">
                      {item.description || "Scheduled preventative maintenance check"}
                    </div>

                    <div className="text-xs text-slate-500 flex items-center gap-3">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-indigo-500" />
                        Scheduled: {new Date(item.scheduled_date).toLocaleString()}
                      </span>
                      <span>•</span>
                      <span className="font-semibold text-teal-700">
                        Cost: ₹{item.cost.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <select
                      value={item.status}
                      onChange={(e) => handleStatusChange(item.id, e.target.value)}
                      className={`text-xs font-bold px-3 py-1.5 rounded-full border focus:outline-none cursor-pointer ${statusPill(
                        item.status
                      )}`}
                    >
                      <option value="SCHEDULED">Scheduled</option>
                      <option value="IN_PROGRESS">In Progress (Bay)</option>
                      <option value="COMPLETED">Completed</option>
                    </select>

                    <button
                      onClick={() => handleDelete(item.id)}
                      className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                      title="Delete record"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}