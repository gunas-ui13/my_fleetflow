import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  Wrench,
  Gauge,
  IndianRupee,
  Truck,
  ShieldCheck,
  Filter,
} from "lucide-react";
import apiClient from "../api/client";
import AppShell from "../components/AppShell";

export default function FleetPerformance() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadPerformance = async () => {
      try {
        const res = await apiClient.get("/analytics/fleet-performance");
        setData(res.data);
      } catch (err) {
        if (err.response?.status === 401) {
          localStorage.clear();
          navigate("/");
        }
      } finally {
        setLoading(false);
      }
    };
    loadPerformance();
  }, [navigate]);

  if (loading || !data) {
    return (
      <AppShell
        title="Fleet Performance & Asset Health"
        subtitle="Vehicle-level utilization, downtime rate, PM compliance, and cost-per-kilometer diagnostics."
      >
        <div className="p-12 text-center text-sm text-slate-400">
          Computing vehicle health and cost-per-km scorecards...
        </div>
      </AppShell>
    );
  }

  const { summary, class_breakdown, asset_scorecards } = data;
  const filteredAssets =
    statusFilter === "ALL"
      ? asset_scorecards
      : asset_scorecards.filter((a) => a.status === statusFilter);

  const healthBadge = (score) => {
    if (score >= 85) return "bg-emerald-50 text-emerald-700 border-emerald-200";
    if (score >= 65) return "bg-amber-50 text-amber-700 border-amber-200";
    return "bg-rose-50 text-rose-700 border-rose-200";
  };

  return (
    <AppShell
      title="Fleet Performance & Asset Health"
      subtitle="Vehicle-level utilization, downtime rate, PM compliance, and cost-per-kilometer diagnostics."
    >
      {/* Top 4 Fleet Performance KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Fleet Downtime Rate</span>
            <Wrench className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {summary.downtime_pct}%
          </div>
          <span className="text-xs text-rose-600 font-semibold">
            {summary.vehicles_in_shop} of {summary.total_assets} vehicles in shop
          </span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>PM Compliance Rate</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {summary.pm_compliance_pct}%
          </div>
          <span className="text-xs text-emerald-600 font-semibold">
            Preventative service adherence
          </span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Avg Operating Cost / km</span>
            <IndianRupee className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            ₹{summary.avg_cost_per_km_inr}
          </div>
          <span className="text-xs text-indigo-600 font-semibold">
            Fuel + maintenance combined
          </span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Cumulative Fleet Distance</span>
            <Gauge className="w-4 h-4 text-teal-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {summary.total_fleet_distance_km.toLocaleString()} km
          </div>
          <span className="text-xs text-teal-600 font-semibold">
            Across active & completed runs
          </span>
        </div>
      </div>

      {/* Vehicle Class Capacity & Readiness Breakdown */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Truck className="w-5 h-5 text-indigo-600" />
          <span>Fleet Composition & Availability by Vehicle Class</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {class_breakdown.map((cls) => (
            <div
              key={cls.vehicle_type}
              className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-slate-900">{cls.vehicle_type}</span>
                <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                  {cls.count} units
                </span>
              </div>
              <div className="text-xs text-slate-500">
                Total Payload Capacity:{" "}
                <span className="font-bold text-slate-800">
                  {cls.total_capacity_kg.toLocaleString()} kg
                </span>
              </div>
              <div className="flex items-center gap-2 pt-1 text-[11px] font-bold">
                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                  {cls.available} Ready
                </span>
                <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">
                  {cls.in_transit} Transit
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                  {cls.maintenance} Shop
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Filterable Vehicle Performance Scorecards */}
      <div className="bg-white rounded-2xl border border-indigo-100/90 shadow-xs overflow-hidden">
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-50/70 via-white to-teal-50/70 border-b border-indigo-100/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Activity className="w-5 h-5 text-teal-600" />
            <span>Individual Vehicle Performance Scorecards ({filteredAssets.length})</span>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <Filter className="w-3.5 h-3.5 text-slate-400 mr-1" />
            {["ALL", "Available", "In Transit", "Maintenance"].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded-full font-bold transition ${
                  statusFilter === st
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <th className="px-6 py-3.5">Vehicle & Operator</th>
                <th className="px-6 py-3.5">Status</th>
                <th className="px-6 py-3.5">Est. Distance</th>
                <th className="px-6 py-3.5">Payload Load %</th>
                <th className="px-6 py-3.5">Cost / km</th>
                <th className="px-6 py-3.5">Asset Health</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredAssets.map((v) => (
                <tr key={v.id} className="hover:bg-indigo-50/30 transition">
                  <td className="px-6 py-4">
                    <div className="font-mono font-bold text-slate-900">
                      {v.registration_number}
                    </div>
                    <div className="text-xs text-slate-500">
                      {v.vehicle_type} • Driver: {v.paired_driver}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
                      {v.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-xs font-bold text-slate-800">
                    {v.est_distance_km.toLocaleString()} km ({v.trips_total} trips)
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      <div className="w-20 h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-500 rounded-full"
                          style={{ width: `${v.load_factor_pct}%` }}
                        />
                      </div>
                      <span className="text-xs font-bold text-slate-700">
                        {v.load_factor_pct}%
                      </span>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-xs font-extrabold text-indigo-700">
                    ₹{v.cost_per_km_inr} / km
                  </td>
                  <td className="px-6 py-4">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-extrabold border ${healthBadge(
                        v.health_score
                      )}`}
                    >
                      {v.health_score} / 100
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}