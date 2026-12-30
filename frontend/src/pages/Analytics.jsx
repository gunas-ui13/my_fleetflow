import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BarChart3,
  TrendingUp,
  Truck,
  PackageCheck,
  Fuel,
  IndianRupee,
  Download,
  UserCheck,
  Gauge,
} from "lucide-react";
import apiClient from "../api/client";
import AppShell from "../components/AppShell";

export default function Analytics() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchAnalytics = async () => {
    try {
      const res = await apiClient.get("/analytics/overview");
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

  useEffect(() => {
    fetchAnalytics();
  }, []);

  const handleExportCsv = async () => {
    try {
      const res = await apiClient.get("/analytics/export", {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", "fleetflow_operational_analytics.csv");
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      alert("Could not download analytics report.");
    }
  };

  if (loading || !data) {
    return (
      <AppShell
        title="Operational Analytics & Fleet Intelligence"
        subtitle="Real-time KPIs across fleet utilization, delivery SLAs, fuel efficiency, and maintenance spend."
      >
        <div className="p-12 text-center text-sm text-slate-400">
          Aggregating live fleet telemetry and shipment metrics...
        </div>
      </AppShell>
    );
  }

  const { kpis, shipment_status_breakdown, fuel_mix, vehicle_performance, driver_performance } = data;
  const maxShipmentCount = Math.max(1, kpis.total_shipments);

  return (
    <AppShell
      title="Operational Analytics & Fleet Intelligence"
      subtitle="Real-time KPIs across fleet utilization, delivery SLAs, fuel efficiency, and maintenance spend."
      actions={
        <button
          onClick={handleExportCsv}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 text-xs font-bold shadow-md flex items-center gap-1.5 transition"
        >
          <Download className="w-4 h-4" /> Export Analytics Report (CSV)
        </button>
      }
    >
      {/* Top 4 Executive Operational KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Fleet Readiness Rate</span>
            <Gauge className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {kpis.fleet_readiness_pct}%
          </div>
          <span className="text-xs text-indigo-600 font-semibold">
            {kpis.active_dispatch_pct}% actively in transit
          </span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>On-Time Delivery SLA</span>
            <PackageCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {kpis.on_time_delivery_pct}%
          </div>
          <span className="text-xs text-emerald-600 font-semibold">
            {kpis.delivered_shipments} of {kpis.total_shipments} shipments delivered
          </span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Cargo Moved & Load Factor</span>
            <TrendingUp className="w-4 h-4 text-teal-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {kpis.total_cargo_kg.toLocaleString()} kg
          </div>
          <span className="text-xs text-teal-600 font-semibold">
            {kpis.load_efficiency_pct}% fleet payload utilization
          </span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Operating & Maintenance Cost</span>
            <IndianRupee className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            ₹{(kpis.total_maintenance_spend_inr + kpis.estimated_fuel_cost_inr).toLocaleString()}
          </div>
          <span className="text-xs text-amber-700 font-semibold">
            Maint: ₹{kpis.total_maintenance_spend_inr.toLocaleString()} • Fuel Est: ₹
            {kpis.estimated_fuel_cost_inr.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Middle Analytical Breakdown: Shipment Funnel + Fuel & Distance Telemetry */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-base font-bold text-slate-900">
              <BarChart3 className="w-5 h-5 text-indigo-600" />
              <span>Shipment Lifecycle Distribution</span>
            </div>
            <span className="text-xs font-semibold text-slate-400">
              Total Consignments: {kpis.total_shipments}
            </span>
          </div>

          <div className="space-y-4 pt-1">
            {shipment_status_breakdown.map((item) => {
              const pct = Math.round((item.count / maxShipmentCount) * 100);
              return (
                <div key={item.label} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="text-slate-700">{item.label}</span>
                    <span className="text-slate-900">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${item.color}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Fuel className="w-5 h-5 text-teal-600" />
            <span>Fleet Fuel Mix & Corridor Distance</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-100">
              <div className="text-[11px] font-bold uppercase text-indigo-500">Logged Distance</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1">
                {kpis.total_distance_km.toLocaleString()} km
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-100">
              <div className="text-[11px] font-bold uppercase text-teal-600">Est. Fuel Burn</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1">
                {kpis.estimated_fuel_liters.toLocaleString()} L
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            {fuel_mix.map((f) => (
              <div
                key={f.fuel_type}
                className="flex items-center justify-between text-xs bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-100"
              >
                <span className="font-bold text-slate-700">{f.fuel_type} Powertrain</span>
                <span className="font-extrabold text-indigo-700">{f.vehicles} vehicle(s)</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Vehicle Operational Performance Matrix */}
      <div className="bg-white rounded-2xl border border-indigo-100/90 shadow-xs overflow-hidden">
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-50/70 via-white to-teal-50/70 border-b border-indigo-100/70 flex items-center justify-between">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Truck className="w-5 h-5 text-indigo-600" />
            <span>Vehicle Utilization & Cost Performance</span>
          </div>
          <span className="text-xs text-slate-500">{vehicle_performance.length} Fleet Assets</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <th className="px-6 py-3.5">Vehicle</th>
                <th className="px-6 py-3.5">Fuel</th>
                <th className="px-6 py-3.5">Status</th>
                <th className="px-6 py-3.5">Trips / Delivered</th>
                <th className="px-6 py-3.5">Cargo Handled</th>
                <th className="px-6 py-3.5">Maint. Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {vehicle_performance.map((v) => (
                <tr key={v.id} className="hover:bg-indigo-50/30 transition">
                  <td className="px-6 py-3.5">
                    <div className="font-mono font-bold text-slate-900">
                      {v.registration_number}
                    </div>
                    <div className="text-xs text-slate-500">{v.vehicle_type}</div>
                  </td>
                  <td className="px-6 py-3.5 text-xs font-semibold text-slate-700">
                    {v.fuel_type}
                  </td>
                  <td className="px-6 py-3.5">
                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
                      {v.status}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-xs font-bold text-slate-800">
                    {v.total_shipments} total •{" "}
                    <span className="text-emerald-600">{v.delivered_shipments} delivered</span>
                  </td>
                  <td className="px-6 py-3.5 text-xs font-semibold text-slate-700">
                    {v.cargo_handled_kg.toLocaleString()} / {v.capacity_kg.toLocaleString()} kg
                  </td>
                  <td className="px-6 py-3.5 text-xs font-extrabold text-teal-700">
                    ₹{v.maintenance_cost_inr.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Driver Productivity Scorecard */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <UserCheck className="w-5 h-5 text-teal-600" />
            <span>Driver Dispatch Productivity ({driver_performance.length})</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <th className="px-6 py-3.5">Driver</th>
                <th className="px-6 py-3.5">Permit</th>
                <th className="px-6 py-3.5">Assigned Vehicle</th>
                <th className="px-6 py-3.5">Duty Status</th>
                <th className="px-6 py-3.5">Completed Deliveries</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {driver_performance.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50/70 transition">
                  <td className="px-6 py-3.5 font-bold text-slate-900">{d.full_name}</td>
                  <td className="px-6 py-3.5 text-xs font-semibold text-indigo-700">
                    {d.license_type}
                  </td>
                  <td className="px-6 py-3.5 font-mono text-xs font-bold text-slate-700">
                    {d.assigned_vehicle}
                  </td>
                  <td className="px-6 py-3.5 text-xs font-semibold text-slate-700">{d.status}</td>
                  <td className="px-6 py-3.5 text-xs font-extrabold text-emerald-700">
                    {d.completed_deliveries} / {d.assigned_trips} trips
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