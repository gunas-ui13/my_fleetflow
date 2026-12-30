import { useEffect, useState } from "react";
import { Bell, CheckCircle2, AlertTriangle, Info, Loader2, ShieldAlert } from "lucide-react";
import AppShell from "../components/AppShell";
import apiClient from "../api/client";

const SEVERITY_STYLES = {
  critical: "bg-rose-50 border-rose-200 text-rose-800",
  warning: "bg-amber-50 border-amber-200 text-amber-800",
  success: "bg-emerald-50 border-emerald-200 text-emerald-800",
  info: "bg-indigo-50 border-indigo-200 text-indigo-800",
};

const SEVERITY_ICON = {
  critical: ShieldAlert,
  warning: AlertTriangle,
  success: CheckCircle2,
  info: Info,
};

export default function Alerts() {
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchAlerts = async () => {
    try {
      setLoading(true);
      const res = await apiClient.get("/alerts/");
      setAlerts(res.data || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAlerts();
  }, []);

  const markAsRead = async (id) => {
    await apiClient.patch(`/alerts/${id}/read`);
    setAlerts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, is_read: true } : a))
    );
    window.dispatchEvent(new Event("fleetflow-alerts-change"));
  };

  return (
    <AppShell
      title="Notifications & Alerts"
      subtitle="Maintenance holds, delivery updates, driver assignments, and route change notifications."
    >
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Bell className="w-4 h-4 text-indigo-600" />
            Recent Alerts ({alerts.filter((a) => !a.is_read).length} unread)
          </h2>
        </div>

        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading alerts...
          </div>
        ) : alerts.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            All caught up — no alerts right now.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {alerts.map((alert) => {
              const Icon = SEVERITY_ICON[alert.severity] || Info;
              return (
                <div
                  key={alert.id}
                  className={`p-5 flex items-start justify-between gap-4 transition ${
                    alert.is_read ? "bg-white opacity-70" : "bg-slate-50/70"
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`p-2 rounded-xl border ${
                        SEVERITY_STYLES[alert.severity] || SEVERITY_STYLES.info
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {alert.title}
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          {alert.category}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{alert.message}</p>
                    </div>
                  </div>
                  {!alert.is_read && (
                    <button
                      onClick={() => markAsRead(alert.id)}
                      className="px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold shrink-0"
                    >
                      Mark Read
                    </button>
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