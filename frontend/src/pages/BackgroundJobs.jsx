import { useCallback, useEffect, useState } from "react";
import {
  Cpu,
  Play,
  RefreshCw,
  CheckCircle2,
  Clock,
  Code2,
  AlertTriangle,
  Truck,
  Package,
  IndianRupee,
  Eye,
  Bell,
} from "lucide-react";
import apiClient from "../api/client";
import AppShell from "../components/AppShell";

const JOBS_CATALOG = [
  {
    key: "maintenance_audit",
    title: "Overdue Maintenance Audit",
    schedule: "Every 30 mins (Celery Beat)",
    description:
      "Scans all non-completed service orders in PostgreSQL and flags overdue maintenance tasks.",
  },
  {
    key: "kpi_snapshot",
    title: "Executive Fleet KPI Snapshot",
    schedule: "Daily at 08:00 IST (Celery Beat)",
    description:
      "Compiles fleet availability, shipment throughput, cargo tonnage, and fuel/maintenance spend.",
  },
];

const JOB_TITLE_MAP = Object.fromEntries(
  JOBS_CATALOG.map((job) => [job.key, job.title])
);

const mapHistoryRow = (row) => ({
  id: row.id,
  title: JOB_TITLE_MAP[row.job_name] || row.job_name,
  jobKey: row.job_name,
  taskId: row.task_id,
  status: row.status,
  broker: row.broker,
  result: row.result || null,
  error: row.error || null,
  triggeredBy: row.triggered_by || null,
  dispatchedAt: row.created_at
    ? new Date(row.created_at).toLocaleString()
    : "—",
});

export default function BackgroundJobs() {
  const userRole = (localStorage.getItem("role") || "").trim();
  const isFleetManager = userRole === "Fleet Manager";

  const [runs, setRuns] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [runningJob, setRunningJob] = useState(null);
  const [refreshingId, setRefreshingId] = useState(null);
  const [openRawIds, setOpenRawIds] = useState({});

  const isPollableTask = (run) =>
    run.status !== "SUCCESS" &&
    run.status !== "FAILURE" &&
    run.taskId !== "local-inline-fallback" &&
    run.taskId !== "local-eager-worker";

  const fetchHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await apiClient.get("/jobs/history");
      const list = Array.isArray(res.data) ? res.data : [];
      setRuns(list.map(mapHistoryRow));
    } catch {
      // Keep existing state if history endpoint is temporarily unreachable
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const toggleRaw = (id) => {
    setOpenRawIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleDispatch = async (jobKey, title) => {
    if (!isFleetManager) return;
    setRunningJob(jobKey);
    try {
      const res = await apiClient.post(`/jobs/dispatch/${jobKey}`);
      const newRun = {
        id: res.data.log_id ?? Date.now(),
        title,
        jobKey,
        taskId: res.data.task_id,
        status: res.data.status,
        broker: res.data.broker,
        result: res.data.result || null,
        error: null,
        triggeredBy: res.data.triggered_by || null,
        dispatchedAt: res.data.created_at
          ? new Date(res.data.created_at).toLocaleString()
          : new Date().toLocaleString(),
      };
      setRuns((prev) => [newRun, ...prev]);

      if (res.data.result?.notifications_created > 0) {
        window.dispatchEvent(new Event("fleetflow-alerts-change"));
      }
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to dispatch Celery job.");
    } finally {
      setRunningJob(null);
    }
  };

  const handleRefreshRun = async (run) => {
    const canPoll = isPollableTask(run);
    if (!canPoll && !isFleetManager) return;

    setRefreshingId(run.id);
    try {
      if (canPoll) {
        const res = await apiClient.get(`/jobs/status/${run.taskId}`);
        const nextResult = res.data.result ?? run.result;
        setRuns((prev) =>
          prev.map((r) =>
            r.id === run.id
              ? {
                  ...r,
                  status: res.data.state,
                  result: nextResult,
                  error: res.data.error || null,
                }
              : r
          )
        );
        if (res.data.state === "SUCCESS" && nextResult?.notifications_created > 0) {
          window.dispatchEvent(new Event("fleetflow-alerts-change"));
        }
      } else {
        const res = await apiClient.post(`/jobs/dispatch/${run.jobKey}`);
        const rerun = {
          id: res.data.log_id ?? Date.now(),
          title: run.title,
          jobKey: run.jobKey,
          taskId: res.data.task_id,
          status: res.data.status,
          broker: res.data.broker,
          result: res.data.result || null,
          error: null,
          triggeredBy: res.data.triggered_by || null,
          dispatchedAt: res.data.created_at
            ? new Date(res.data.created_at).toLocaleString()
            : new Date().toLocaleString(),
        };
        setRuns((prev) => [rerun, ...prev]);

        if (res.data.result?.notifications_created > 0) {
          window.dispatchEvent(new Event("fleetflow-alerts-change"));
        }
      }
    } catch (err) {
      alert(err.response?.data?.detail || "Could not refresh task.");
    } finally {
      setRefreshingId(null);
    }
  };

  const renderStatusBadge = (status) => {
    if (status === "SUCCESS") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {status}
        </span>
      );
    }
    if (status === "FAILURE") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
          <AlertTriangle className="w-3.5 h-3.5" />
          {status}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
        <Clock className="w-3.5 h-3.5" />
        {status}
      </span>
    );
  };

  const renderFormattedResult = (run) => {
    const res = run.result;
    if (!res) return null;

    if (run.jobKey === "kpi_snapshot") {
      return (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Fleet Availability</span>
              <Truck className="w-3.5 h-3.5 text-indigo-600" />
            </div>
            <div className="text-lg font-extrabold text-slate-900 mt-1">
              {res.available_vehicles} / {res.total_vehicles} Ready
            </div>
            <div className="text-[11px] text-indigo-600 font-semibold">
              {res.in_transit_vehicles} currently in transit
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Shipment Throughput</span>
              <Package className="w-3.5 h-3.5 text-teal-600" />
            </div>
            <div className="text-lg font-extrabold text-slate-900 mt-1">
              {res.delivered_shipments} / {res.total_shipments} Delivered
            </div>
            <div className="text-[11px] text-teal-700 font-semibold">
              {Number(res.total_cargo_kg || 0).toLocaleString()} kg total cargo
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Maintenance Spend</span>
              <IndianRupee className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <div className="text-lg font-extrabold text-slate-900 mt-1">
              ₹{Number(res.maintenance_spend_inr || 0).toLocaleString()}
            </div>
            <div className="text-[11px] text-amber-700 font-semibold">
              Logged service orders
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Logged Fuel Spend</span>
              <IndianRupee className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <div className="text-lg font-extrabold text-slate-900 mt-1">
              ₹{Number(res.logged_fuel_spend_inr || 0).toLocaleString()}
            </div>
            <div className="text-[11px] text-emerald-700 font-semibold">
              Verified refill receipts
            </div>
          </div>
        </div>
      );
    }

    if (run.jobKey === "maintenance_audit") {
      return (
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] text-slate-500">Open Service Orders</div>
              <div className="text-lg font-extrabold text-slate-900 mt-0.5">
                {res.open_orders} Active
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] text-slate-500">Overdue Alerts</div>
              <div
                className={`text-lg font-extrabold mt-0.5 ${
                  res.overdue_count > 0 ? "text-rose-600" : "text-emerald-700"
                }`}
              >
                {res.overdue_count} Overdue
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] text-slate-500">Audit Timestamp</div>
              <div className="text-xs font-bold text-slate-800 mt-1.5">
                {new Date(res.checked_at).toLocaleString()}
              </div>
            </div>
          </div>

          {res.overdue_items && res.overdue_items.length > 0 ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-800 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> Overdue Maintenance Items Flagged:
              </div>
              {res.overdue_items.map((item) => (
                <div key={item.maintenance_id}>
                  • Order #{item.maintenance_id} (
                  {item.registration_number || `Vehicle ID ${item.vehicle_id}`}) —{" "}
                  {(item.category || "Scheduled Service").replace(/_/g, " ")} (Due:{" "}
                  {new Date(item.scheduled_date).toLocaleDateString()}
                  {typeof item.days_overdue === "number" && item.days_overdue > 0
                    ? `, ${item.days_overdue}d overdue`
                    : ""}
                  )
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              All open maintenance orders are within their scheduled service window.
            </div>
          )}
        </div>
      );
    }

    return null;
  };

  return (
    <AppShell
      title="Background Jobs & Celery Workers"
      subtitle={
        isFleetManager
          ? "Dispatch asynchronous fleet audits, KPI aggregations, and monitor Celery + Redis task queues."
          : "Monitor scheduled Celery + Redis tasks, worker execution status, and audit logs (read-only)."
      }
      actions={
        !isFleetManager && (
          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 border border-white/20 text-teal-200 text-xs font-bold">
            <Eye className="w-4 h-4" /> Read-Only Monitor
          </span>
        )
      }
    >
      {/* Available Celery Tasks */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {JOBS_CATALOG.map((job) => (
          <div
            key={job.key}
            className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-base text-slate-900">
                  <Cpu className="w-5 h-5 text-indigo-600" />
                  <span>{job.title}</span>
                </div>
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-teal-50 text-teal-700 border border-teal-200 shrink-0">
                  {job.schedule}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{job.description}</p>
            </div>

            {isFleetManager ? (
              <button
                onClick={() => handleDispatch(job.key, job.title)}
                disabled={runningJob === job.key}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold shadow-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
              >
                <Play className="w-3.5 h-3.5" />
                {runningJob === job.key ? "Dispatching to Worker..." : `Run ${job.title} Now`}
              </button>
            ) : (
              <div className="w-full py-2 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-500 text-xs font-semibold flex items-center justify-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-slate-400" />
                Managed by Fleet Manager — Monitoring Only
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Dispatched Job History & Live Results */}
      <div className="bg-white rounded-2xl border border-indigo-100/90 shadow-xs overflow-hidden">
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-50/70 via-white to-teal-50/70 border-b border-indigo-100/70 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">
            Dispatched Background Task Execution Log ({runs.length})
          </h2>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500">Broker: Celery + Redis</span>
            <button
              onClick={fetchHistory}
              disabled={loadingHistory}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1 transition disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3 h-3 ${loadingHistory ? "animate-spin" : ""}`}
              />
              Refresh Log
            </button>
          </div>
        </div>

        {loadingHistory && runs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            Loading execution history...
          </div>
        ) : runs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            {isFleetManager
              ? 'Click either "Run ... Now" button above to dispatch a background job and inspect its live output.'
              : "No background job executions recorded yet."}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {runs.map((run) => {
              const canPoll = isPollableTask(run);
              const notifCount = run.result?.notifications_created;
              return (
                <div key={run.id} className="p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-bold text-sm text-slate-900">{run.title}</span>
                      <span className="font-mono text-xs px-2.5 py-0.5 rounded bg-slate-100 text-slate-700">
                        ID: {run.taskId}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {run.dispatchedAt}
                        {run.triggeredBy ? ` • by ${run.triggeredBy}` : ""}
                      </span>
                      {run.broker && (
                        <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 font-medium">
                          {run.broker}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {typeof notifCount === "number" && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          <Bell className="w-3 h-3" />
                          {notifCount} alert{notifCount === 1 ? "" : "s"} sent
                        </span>
                      )}

                      {renderStatusBadge(run.status)}

                      {(isFleetManager || canPoll) && (
                        <button
                          onClick={() => handleRefreshRun(run)}
                          disabled={refreshingId === run.id}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1 transition disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${refreshingId === run.id ? "animate-spin" : ""}`}
                          />
                          {refreshingId === run.id
                            ? "Refreshing..."
                            : canPoll
                            ? "Refresh"
                            : "Re-run"}
                        </button>
                      )}

                      {run.result && (
                        <button
                          onClick={() => toggleRaw(run.id)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 flex items-center gap-1 transition"
                        >
                          <Code2 className="w-3 h-3" />
                          {openRawIds[run.id] ? "Hide JSON" : "Raw JSON"}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Error Banner if Failed */}
                  {run.error && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
                      {run.error}
                    </div>
                  )}

                  {/* Human-Readable Visual Summary */}
                  {renderFormattedResult(run)}

                  {/* Collapsible Raw Celery JSON Payload */}
                  {run.result && openRawIds[run.id] && (
                    <pre className="p-3.5 rounded-xl bg-slate-950 text-emerald-300 text-xs overflow-x-auto font-mono">
                      {JSON.stringify(run.result, null, 2)}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}