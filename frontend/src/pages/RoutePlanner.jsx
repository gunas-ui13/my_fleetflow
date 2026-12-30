import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Route, Fuel, Clock, Navigation, Sparkles } from "lucide-react";
import apiClient from "../api/client";
import AppShell from "../components/AppShell";
import LiveRouteMap from "../components/LiveRouteMap";

export default function RoutePlanner() {
  const navigate = useNavigate();
  const [shipments, setShipments] = useState([]);
  const [selectedShipmentId, setSelectedShipmentId] = useState("");
  const [optimizeMode, setOptimizeMode] = useState("balanced");
  const [departureHour, setDepartureHour] = useState(9);
  const [routeData, setRouteData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const loadShipments = async () => {
      try {
        const res = await apiClient.get("/shipments/");
        setShipments(res.data);
        if (res.data.length > 0) {
          setSelectedShipmentId(String(res.data[0].id));
          runRouteComparison(res.data[0].id, "balanced", 9);
        }
      } catch (err) {
        if (err.response?.status === 401) {
          localStorage.clear();
          navigate("/");
        }
      }
    };
    loadShipments();
  }, []);

  const runRouteComparison = async (shipId, mode = optimizeMode, hour = departureHour) => {
    if (!shipId) return;
    setLoading(true);
    try {
      const res = await apiClient.post("/routes/generate", {
        shipment_id: parseInt(shipId, 10),
        optimize_for: mode,
        departure_hour: parseInt(hour, 10),
      });
      setRouteData(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const activeShipment = shipments.find((s) => String(s.id) === String(selectedShipmentId));

  return (
    <AppShell
      title="Corridor & Route Planner"
      subtitle="Compare highway alternatives by distance, diesel cost (₹), and time-of-day congestion."
    >
      {/* Top Filter & Simulation Control Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
            Select Consignment
          </label>
          <select
            value={selectedShipmentId}
            onChange={(e) => {
              setSelectedShipmentId(e.target.value);
              runRouteComparison(e.target.value, optimizeMode, departureHour);
            }}
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
          >
            {shipments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.tracking_number}: {s.origin_address.split(",")[0]} →{" "}
                {s.destination_address.split(",")[0]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
            Optimization Priority
          </label>
          <select
            value={optimizeMode}
            onChange={(e) => {
              setOptimizeMode(e.target.value);
              runRouteComparison(selectedShipmentId, e.target.value, departureHour);
            }}
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
          >
            <option value="balanced">Balanced (Time + Distance + Fuel)</option>
            <option value="fastest">Fastest Route (Lowest ETA)</option>
            <option value="shortest">Shortest Route (Lowest Distance)</option>
            <option value="traffic_avoidance">Traffic Avoidance (Bypass)</option>
            <option value="fuel_efficient">Fuel Efficient Route (Lowest Burn)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
            Departure Window (Traffic Sim)
          </label>
          <select
            value={departureHour}
            onChange={(e) => {
              const hr = parseInt(e.target.value, 10);
              setDepartureHour(hr);
              runRouteComparison(selectedShipmentId, optimizeMode, hr);
            }}
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
          >
            <option value={9}>09:00 AM (Peak Rush — Heavy)</option>
            <option value={14}>02:00 PM (Afternoon — Moderate)</option>
            <option value={23}>11:00 PM (Night Free-Flow — Low)</option>
          </select>
        </div>

        <button
          onClick={() => runRouteComparison(selectedShipmentId, optimizeMode, departureHour)}
          className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-sm font-semibold shadow-sm flex items-center justify-center gap-2 transition"
        >
          <Sparkles className="w-4 h-4" /> Compare Corridors
        </button>
      </div>

      {/* Split Workspace: Left Corridor Candidates | Right Interactive Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Corridor Scorecards */}
        <div className="lg:col-span-5 space-y-4">
          {routeData?.alternatives?.length > 0 ? (
            routeData.alternatives.map((alt, idx) => {
              const fuelCostInr = Math.round(alt.estimated_fuel_liters * 92);
              const badgeStyle =
                alt.congestion_level === "Heavy"
                  ? "bg-rose-50 text-rose-700 border-rose-200"
                  : alt.congestion_level === "Moderate"
                  ? "bg-amber-50 text-amber-700 border-amber-200"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200";

              return (
                <div
                  key={idx}
                  className={`bg-white rounded-2xl p-5 border transition ${
                    alt.is_selected
                      ? "border-indigo-500 ring-2 ring-indigo-500/15 shadow-md"
                      : "border-slate-200/80 shadow-2xs"
                  }`}
                >
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          alt.is_selected ? "bg-indigo-600" : "bg-slate-300"
                        }`}
                      />
                      <span className="font-bold text-sm text-slate-900">{alt.label}</span>
                      {alt.is_selected && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                          Recommended
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${badgeStyle}`}
                    >
                      {alt.congestion_level}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div>
                      <span className="text-[11px] text-slate-400 block">Distance</span>
                      <span className="text-sm font-extrabold text-slate-900">
                        {alt.distance_km} km
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">Travel Time</span>
                      <span className="text-sm font-extrabold text-slate-900">
                        {alt.traffic_adjusted_mins} min
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">Fuel Est.</span>
                      <span className="text-sm font-extrabold text-slate-900">
                        {alt.estimated_fuel_liters} L (₹{fuelCostInr.toLocaleString()})
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-indigo-500" /> Base:{" "}
                      {alt.base_duration_mins} min
                    </span>
                    <span className="flex items-center gap-1 font-semibold text-teal-700">
                      <Fuel className="w-3.5 h-3.5" /> Cost Score: {alt.optimization_score}
                    </span>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="bg-white rounded-2xl p-8 border border-slate-200/80 text-center text-sm text-slate-400">
              Create a shipment first to compare OSRM highway corridors.
            </div>
          )}
        </div>

        {/* Right 7 Cols: Live Route Map */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Navigation className="w-3.5 h-3.5 text-indigo-600" />
              {activeShipment
                ? `Route Map (${activeShipment.origin_address.split(",")[0]} → ${
                    activeShipment.destination_address.split(",")[0]
                  })`
                : "Corridor Preview"}
            </span>
            {routeData && (
              <span className="text-xs font-semibold text-teal-600">
                Mode: {routeData.optimization_mode.toUpperCase()}
              </span>
            )}
          </div>

          {loading ? (
            <div className="h-[420px] flex items-center justify-center bg-slate-50 rounded-xl text-sm text-slate-400">
              Evaluating OSRM highway geometry...
            </div>
          ) : (
            <LiveRouteMap routeData={routeData} progressPercent={0} shipment={activeShipment} />
          )}
        </div>
      </div>
    </AppShell>
  );
}