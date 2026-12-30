import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Fuel,
  IndianRupee,
  Gauge,
  Leaf,
  AlertTriangle,
  Plus,
  Trash2,
  Droplets,
} from "lucide-react";
import apiClient from "../api/client";
import AppShell from "../components/AppShell";

export default function FuelMonitoring() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);

  // Log Refill Form
  const [vehicleId, setVehicleId] = useState("");
  const [quantityUnits, setQuantityUnits] = useState("");
  const [totalCostInr, setTotalCostInr] = useState("");
  const [odometerKm, setOdometerKm] = useState("");
  const [stationName, setStationName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadAll = async () => {
    try {
      const [fuelRes, vehRes] = await Promise.all([
        apiClient.get("/analytics/fuel-monitoring"),
        apiClient.get("/vehicles/"),
      ]);
      setData(fuelRes.data);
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
    loadAll();
  }, []);

  const handleLogFuel = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiClient.post("/analytics/fuel-logs", {
        vehicle_id: parseInt(vehicleId, 10),
        quantity_units: parseFloat(quantityUnits),
        total_cost_inr: parseFloat(totalCostInr),
        odometer_km: odometerKm ? parseFloat(odometerKm) : null,
        station_name: stationName || null,
      });
      setVehicleId("");
      setQuantityUnits("");
      setTotalCostInr("");
      setOdometerKm("");
      setStationName("");
      loadAll();
    } catch (err) {
      alert(err.response?.data?.detail || "Could not save fuel log.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteLog = async (id) => {
    try {
      await apiClient.delete(`/analytics/fuel-logs/${id}`);
      loadAll();
    } catch (err) {
      alert("Delete failed.");
    }
  };

  if (loading || !data) {
    return (
      <AppShell
        title="Fuel Monitoring & Energy Analytics"
        subtitle="Track fuel expenditure, powertrain efficiency (km/L & km/kg), refill logs, and fleet CO₂ emissions."
      >
        <div className="p-12 text-center text-sm text-slate-400">
          Loading fuel consumption telemetry and refill logs...
        </div>
      </AppShell>
    );
  }

  const { kpis, powertrain_breakdown, vehicle_fuel_metrics, recent_refills } = data;

  return (
    <AppShell
      title="Fuel Monitoring & Energy Analytics"
      subtitle="Track fuel expenditure, powertrain efficiency (km/L & km/kg), refill logs, and fleet CO₂ emissions."
    >
      {/* Top 4 Fuel Monitoring KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Fuel Expenditure</span>
            <IndianRupee className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            ₹{kpis.total_fuel_spend_inr.toLocaleString()}
          </div>
          <span className="text-xs text-amber-700 font-semibold">
            Logged refills + route telemetry
          </span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Avg Fuel Cost / km</span>
            <Gauge className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            ₹{kpis.avg_fuel_cost_per_km}
          </div>
          <span className="text-xs text-indigo-600 font-semibold">
            Across {kpis.total_distance_km.toLocaleString()} corridor km
          </span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Est. Carbon Footprint</span>
            <Leaf className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {kpis.total_co2_tons} t
          </div>
          <span className="text-xs text-emerald-600 font-semibold">
            Metric tons CO₂ equivalent
          </span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Efficiency Alerts</span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-2">
            {kpis.anomaly_count}
          </div>
          <span className="text-xs text-rose-600 font-semibold">
            Vehicles &gt;20% below mileage target
          </span>
        </div>
      </div>

      {/* Powertrain Fuel Mix Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {powertrain_breakdown.map((pt) => (
          <div
            key={pt.fuel_type}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-2"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                <Droplets className="w-4 h-4 text-teal-600" />
                <span>{pt.fuel_type} Fleet</span>
              </div>
              <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                {pt.vehicles} vehicle(s)
              </span>
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {pt.total_units.toLocaleString()} {pt.unit}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <span>Spend: ₹{pt.total_cost_inr.toLocaleString()}</span>
              <span>CO₂: {pt.co2_kg} kg</span>
            </div>
          </div>
        ))}
      </div>

      {/* Split Workspace: Left Log Fuel Refill Form | Right Vehicle Efficiency Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
            <Fuel className="w-5 h-5 text-indigo-600" />
            <span>Log Fuel / Energy Refill</span>
          </div>

          <form onSubmit={handleLogFuel} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Vehicle
              </label>
              <select
                required
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
              >
                <option value="">Select vehicle...</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registration_number} ({v.fuel_type})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Quantity (L / kg / kWh)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  required
                  placeholder="e.g., 45.5"
                  value={quantityUnits}
                  onChange={(e) => setQuantityUnits(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Total Cost (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  placeholder="e.g., 4072"
                  value={totalCostInr}
                  onChange={(e) => setTotalCostInr(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Odometer (km)
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="e.g., 52400"
                  value={odometerKm}
                  onChange={(e) => setOdometerKm(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Fuel Station
                </label>
                <input
                  type="text"
                  placeholder="e.g., NH-48 IOCL Hub"
                  value={stationName}
                  onChange={(e) => setStationName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-sm font-semibold shadow-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {submitting ? "Saving..." : "Record Fuel Refill"}
            </button>
          </form>
        </div>

        <div className="lg:col-span-8 bg-white rounded-2xl border border-indigo-100/90 shadow-xs overflow-hidden">
          <div className="px-6 py-4 bg-gradient-to-r from-indigo-50/70 via-white to-teal-50/70 border-b border-indigo-100/70 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Vehicle Fuel Consumption & Efficiency Ledger
            </h2>
            <span className="text-xs text-slate-500">Live & Estimated Telemetry</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="px-6 py-3.5">Vehicle</th>
                  <th className="px-6 py-3.5">Fuel Type</th>
                  <th className="px-6 py-3.5">Consumption</th>
                  <th className="px-6 py-3.5">Efficiency</th>
                  <th className="px-6 py-3.5">Fuel Spend</th>
                  <th className="px-6 py-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {vehicle_fuel_metrics.map((v) => (
                  <tr key={v.id} className="hover:bg-indigo-50/30 transition">
                    <td className="px-6 py-3.5">
                      <div className="font-mono font-bold text-slate-900">
                        {v.registration_number}
                      </div>
                      <div className="text-[11px] text-slate-400">{v.source}</div>
                    </td>
                    <td className="px-6 py-3.5 text-xs font-semibold text-slate-700">
                      {v.fuel_type}
                    </td>
                    <td className="px-6 py-3.5 text-xs font-bold text-slate-800">
                      {v.consumed_units} {v.unit}
                    </td>
                    <td className="px-6 py-3.5 text-xs font-bold text-indigo-700">
                      {v.mileage_km_per_unit} km/{v.unit}
                    </td>
                    <td className="px-6 py-3.5 text-xs font-extrabold text-teal-700">
                      ₹{v.fuel_cost_inr.toLocaleString()}
                    </td>
                    <td className="px-6 py-3.5">
                      {v.anomaly ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          Low Mileage Alert
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Optimal
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Logged Refill Transactions */}
      {recent_refills.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Recorded Fuel Refill Receipts ({recent_refills.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {recent_refills.map((r) => (
              <div
                key={r.id}
                className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-slate-900">
                    {r.vehicle_registration}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                    {r.fuel_type}
                  </span>
                  <span className="text-slate-600 font-semibold">
                    {r.quantity_units} units @ {r.station_name}
                  </span>
                  {r.odometer_km && (
                    <span className="text-slate-400">Odo: {r.odometer_km.toLocaleString()} km</span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-extrabold text-teal-700">
                    ₹{r.total_cost_inr.toLocaleString()}
                  </span>
                  <button
                    onClick={() => handleDeleteLog(r.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition"
                    title="Delete entry"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </AppShell>
  );
}