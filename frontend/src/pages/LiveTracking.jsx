import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Radio, Play, RotateCcw, Clock, Navigation, Gauge } from "lucide-react";
import apiClient from "../api/client";
import AppShell from "../components/AppShell";
import LiveRouteMap from "../components/LiveRouteMap";

export default function LiveTracking() {
  const navigate = useNavigate();
  const [shipments, setShipments] = useState([]);
  const [selectedShipment, setSelectedShipment] = useState(null);
  const [routeData, setRouteData] = useState(null);

  const wsRef = useRef(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [liveTelemetry, setLiveTelemetry] = useState(null);
  const [trafficFactor, setTrafficFactor] = useState(1.0);

  useEffect(() => {
    const init = async () => {
      try {
        const res = await apiClient.get("/shipments/");
        setShipments(res.data);
        if (res.data.length > 0) {
          selectShipmentForTracking(res.data[0]);
        }
      } catch (err) {
        if (err.response?.status === 401) {
          localStorage.clear();
          navigate("/");
        }
      }
    };
    init();
  }, []);

  const selectShipmentForTracking = async (shipment) => {
    setSelectedShipment(shipment);
    try {
      const res = await apiClient.post("/routes/generate", {
        shipment_id: shipment.id,
        optimize_for: "balanced",
      });
      setRouteData(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
      setWsConnected(false);
    }
    if (!selectedShipment) return;

    const apiBase = import.meta.env.VITE_API_BASE_URL || "https://my-fleetflow.onrender.com/api/v1";
    const wsBase = apiBase.replace(/^https/, "wss").replace(/^http/, "ws");
    const socket = new WebSocket(`${wsBase}/ws/tracking/${selectedShipment.id}`);
    wsRef.current = socket;

    socket.onopen = () => setWsConnected(true);
    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (!data.error) setLiveTelemetry(data);
      } catch (e) {
        console.error(e);
      }
    };
    socket.onclose = () => setWsConnected(false);

    return () => socket.close();
  }, [selectedShipment?.id]);

  const sendWsCommand = (payload) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  };

  const progressPercent =
    liveTelemetry?.progress_percent ?? (selectedShipment?.status === "Delivered" ? 100 : 0);
  const totalDistanceKm = liveTelemetry?.total_distance_km ?? routeData?.total_distance_km ?? 0;
  const remainingKm = liveTelemetry?.remaining_distance_km ?? totalDistanceKm;
  const remainingMins = liveTelemetry?.remaining_mins ?? routeData?.estimated_time_mins ?? 0;
  const effectiveSpeed = liveTelemetry?.effective_speed_kmh ?? 58;
  const etaIst = liveTelemetry?.estimated_arrival_ist ?? "—";

  return (
    <AppShell
      title="Live GPS & Dynamic ETA"
      subtitle="Real-time WebSocket vehicle telemetry, highway speed monitoring, and live IST arrival predictions."
      actions={
        selectedShipment && (
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedShipment.id}
              onChange={(e) => {
                const found = shipments.find((s) => String(s.id) === e.target.value);
                if (found) selectShipmentForTracking(found);
              }}
              className="px-3.5 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-200 rounded-xl shadow-2xs focus:outline-none focus:border-indigo-600 cursor-pointer"
            >
              {shipments.map((s) => (
                <option key={s.id} value={s.id} className="text-slate-900 bg-white">
                  {s.tracking_number} — {s.origin_address.split(",")[0]} →{" "}
                  {s.destination_address.split(",")[0]}
                </option>
              ))}
            </select>

            <button
              onClick={() => sendWsCommand({ action: "set_progress", progress: 10 })}
              className="bg-white/15 hover:bg-white/25 border border-white/25 text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 backdrop-blur-xs transition"
              title="Reset trip progress to 10% for live demo"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-300" /> Reset (10%)
            </button>

            {progressPercent < 100 && selectedShipment.status !== "Delivered" && (
              <button
                onClick={() => sendWsCommand({ action: "ping", step: 15 })}
                className="bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
              >
                <Play className="w-3.5 h-3.5" /> Simulate GPS +15%
              </button>
            )}
          </div>
        )
      }
    >
      {/* 4 Live Telemetry KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Projected Arrival (IST)</span>
            <Clock className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-xl font-extrabold text-slate-900 mt-2">{etaIst}</div>
          <span className="text-xs font-semibold text-teal-600">
            {Math.round(remainingMins)} mins remaining
          </span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Remaining Corridor</span>
            <Navigation className="w-4 h-4 text-teal-600" />
          </div>
          <div className="text-xl font-extrabold text-slate-900 mt-2">{remainingKm} km</div>
          <span className="text-xs text-slate-400">of {totalDistanceKm} km total</span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Live Highway Speed</span>
            <Gauge className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl font-extrabold text-slate-900 mt-2">{effectiveSpeed} km/h</div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
            <span>Traffic:</span>
            <select
              value={trafficFactor}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setTrafficFactor(val);
                sendWsCommand({ action: "set_traffic", traffic_factor: val });
              }}
              className="font-semibold text-indigo-600 bg-white focus:outline-none cursor-pointer"
            >
              <option value={1.0} className="text-slate-900 bg-white">
                1.0x Normal
              </option>
              <option value={1.25} className="text-slate-900 bg-white">
                1.25x Moderate
              </option>
              <option value={1.5} className="text-slate-900 bg-white">
                1.5x Heavy Jam
              </option>
            </select>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">WebSocket Stream</span>
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
              <Radio className={`w-3.5 h-3.5 ${wsConnected ? "animate-pulse" : ""}`} />
              {wsConnected ? "Connected" : "Syncing"}
            </span>
          </div>
          <div className="text-xl font-extrabold text-slate-900 mt-1">{progressPercent}%</div>
          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mt-2">
            <div
              className="bg-gradient-to-r from-indigo-600 to-teal-500 h-full transition-all duration-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Full-Width Interactive Live Map */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs">
        <LiveRouteMap
          routeData={routeData}
          progressPercent={progressPercent}
          shipment={selectedShipment}
        />
      </div>
    </AppShell>
  );
}