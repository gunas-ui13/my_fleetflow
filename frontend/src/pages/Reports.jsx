import { useState } from "react";
import { FileSpreadsheet, FileText, Loader2, AlertCircle, Download } from "lucide-react";
import AppShell from "../components/AppShell";
import apiClient from "../api/client";

const REPORTS = [
  {
    id: "fleet-utilization",
    title: "Fleet Utilization Report",
    desc: "Active vs. idle vehicles, total distance, and utilization percentage.",
  },
  {
    id: "fuel-consumption",
    title: "Fuel Consumption Report",
    desc: "Fuel liters used, efficiency (km/L), and total fuel spend by vehicle.",
  },
  {
    id: "driver-performance",
    title: "Driver Performance Report",
    desc: "Completed trips, on-time delivery rate, and operator ratings.",
  },
  {
    id: "delivery-performance",
    title: "Delivery Performance Report",
    desc: "Shipment corridor status and ETA variance across active routes.",
  },
  {
    id: "maintenance",
    title: "Maintenance & Service Report",
    desc: "Preventive maintenance history, active holds, and repair costs.",
  },
];

export default function Reports() {
  const [downloading, setDownloading] = useState("");
  const [error, setError] = useState("");

  const handleExport = async (reportId, format) => {
    setError("");
    setDownloading(`${reportId}-${format}`);
    try {
      let endpoint = "/analytics/export";
      let filename = `fleetflow_${reportId}.csv`;

      if (format === "excel") {
        endpoint = "/analytics/export/excel";
        filename = `fleetflow_${reportId}.xlsx`;
      } else if (format === "pdf") {
        endpoint = "/analytics/export/pdf";
        filename = `fleetflow_${reportId}.pdf`;
      }

      const res = await apiClient.get(endpoint, { responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(
        err.response?.data?.detail || "Failed to export report. Please try again."
      );
    } finally {
      setDownloading("");
    }
  };

  return (
    <AppShell
      title="Reports & Export"
      subtitle="Download operational, fuel, driver, delivery, and maintenance reports in Excel (.xlsx), PDF, or CSV format."
    >
      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {REPORTS.map((r) => (
          <div
            key={r.id}
            className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between gap-5"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">{r.title}</h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">{r.desc}</p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => handleExport(r.id, "excel")}
                disabled={downloading === `${r.id}-excel`}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-semibold text-xs flex items-center justify-center gap-2 transition disabled:opacity-60"
              >
                {downloading === `${r.id}-excel` ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4" />
                )}
                Export Excel (.xlsx)
              </button>
              <button
                onClick={() => handleExport(r.id, "pdf")}
                disabled={downloading === `${r.id}-pdf`}
                className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 font-semibold text-xs flex items-center justify-center gap-2 transition disabled:opacity-60"
              >
                {downloading === `${r.id}-pdf` ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileText className="w-4 h-4" />
                )}
                Export PDF
              </button>
              <button
                onClick={() => handleExport(r.id, "csv")}
                disabled={downloading === `${r.id}-csv`}
                title="Download CSV"
                className="py-2.5 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition disabled:opacity-60"
              >
                {downloading === `${r.id}-csv` ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                CSV
              </button>
            </div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}