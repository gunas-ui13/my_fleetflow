import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Plus,
  Play,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  ArrowRight,
  Radio,
} from "lucide-react";
import apiClient from "../api/client";
import AppShell from "../components/AppShell";
import LiveRouteMap from "../components/LiveRouteMap";
import { INDIA_STATES_HUBS, ALL_INDIAN_STATES } from "../data/indianHubs";

export default function Shipments() {
  const navigate = useNavigate();
  const [shipments, setShipments] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [scheduledTrips, setScheduledTrips] = useState([]);

  const [activeTab, setActiveTab] = useState("shipments");
  const [selectedShipment, setSelectedShipment] = useState(null);
  const [routeData, setRouteData] = useState(null);
  const [optimizeMode, setOptimizeMode] = useState("balanced");
  const [loadingRoute, setLoadingRoute] = useState(false);

  // WebSocket & Live ETA State
  const wsRef = useRef(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [liveTelemetry, setLiveTelemetry] = useState(null);
  const [trafficFactor, setTrafficFactor] = useState(1.0);

  // Create Shipment Modal (Compact State -> District Dropdowns)
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [originState, setOriginState] = useState("Karnataka");
  const [originDistrict, setOriginDistrict] = useState("Bengaluru");
  const [destState, setDestState] = useState("Tamil Nadu");
  const [destDistrict, setDestDistrict] = useState("Chennai");
  const [cargoWeight, setCargoWeight] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [assigningShipment, setAssigningShipment] = useState(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState("");

  const [schedulingShipment, setSchedulingShipment] = useState(null);
  const [scheduleVehicleId, setScheduleVehicleId] = useState("");
  const [scheduledDeparture, setScheduledDeparture] = useState("");

  const fetchData = async () => {
    try {
      const [shipRes, vehRes, tripRes] = await Promise.all([
        apiClient.get("/shipments/"),
        apiClient.get("/vehicles/"),
        apiClient.get("/trips/schedule").catch(() => ({ data: [] })),
      ]);
      setShipments(shipRes.data);
      setVehicles(vehRes.data);
      setScheduledTrips(tripRes.data);
    } catch (err) {
      if (err.response?.status === 401) {
        localStorage.clear();
        navigate("/");
      }
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
      setWsConnected(false);
    }

    if (!selectedShipment) {
      setLiveTelemetry(null);
      return;
    }

    const apiBase = import.meta.env.VITE_API_BASE_URL || "https://my-fleetflow.onrender.com/api/v1";
    const wsBase = apiBase.replace(/^https/, "wss").replace(/^http/, "ws");
    const socket = new WebSocket(`${wsBase}/ws/tracking/${selectedShipment.id}`);
    wsRef.current = socket;

    socket.onopen = () => setWsConnected(true);
    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (!data.error) {
          setLiveTelemetry(data);
          if (data.status && data.status !== selectedShipment.status) {
            setSelectedShipment((prev) => (prev ? { ...prev, status: data.status } : prev));
            fetchData();
          }
        }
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

  const handleTrafficChange = (val) => {
    const num = parseFloat(val);
    setTrafficFactor(num);
    sendWsCommand({ action: "set_traffic", traffic_factor: num });
  };

  const handleOriginStateSelect = (st) => {
    setOriginState(st);
    setOriginDistrict(INDIA_STATES_HUBS[st]?.[0] || "");
  };

  const handleDestStateSelect = (st) => {
    setDestState(st);
    setDestDistrict(INDIA_STATES_HUBS[st]?.[0] || "");
  };

  const handleCreateShipment = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    if (!originDistrict || !destDistrict) {
      setErrorMsg("Please select both origin and destination districts.");
      return;
    }
    if (originDistrict === destDistrict && originState === destState) {
      setErrorMsg("Origin and destination hubs cannot be the same location.");
      return;
    }

    try {
      const res = await apiClient.post("/shipments/", {
        origin_address: `${originDistrict}, ${originState}`,
        destination_address: `${destDistrict}, ${destState}`,
        weight_kg: parseFloat(cargoWeight),
      });
      setShowCreateModal(false);
      setCargoWeight("");
      await fetchData();
      handleLoadRoute(res.data, optimizeMode);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErrorMsg(typeof detail === "string" ? detail : "Failed to create shipment");
    }
  };

  const handleAssignVehicle = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    try {
      const res = await apiClient.patch(`/shipments/${assigningShipment.id}/assign`, {
        vehicle_id: parseInt(selectedVehicleId, 10),
      });
      setAssigningShipment(null);
      setSelectedVehicleId("");
      await fetchData();
      if (selectedShipment?.id === res.data.id) setSelectedShipment(res.data);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErrorMsg(typeof detail === "string" ? detail : "Failed to assign vehicle");
    }
  };

  const handleScheduleTrip = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    try {
      await apiClient.post("/trips/schedule", {
        shipment_id: schedulingShipment.id,
        vehicle_id: parseInt(scheduleVehicleId, 10),
        scheduled_departure: new Date(scheduledDeparture).toISOString(),
      });
      setSchedulingShipment(null);
      setScheduleVehicleId("");
      setScheduledDeparture("");
      await fetchData();
      setActiveTab("schedule");
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErrorMsg(typeof detail === "string" ? detail : "Failed to schedule trip");
    }
  };

  const handleStartScheduledTrip = async (shipmentId) => {
    try {
      const res = await apiClient.post(`/trips/${shipmentId}/start`);
      await fetchData();
      const updated = shipments.find((s) => s.id === shipmentId);
      if (updated) {
        handleLoadRoute({ ...updated, status: res.data.shipment_status }, optimizeMode);
      }
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to start trip");
    }
  };

  const handleStatusChange = async (shipment, newStatus) => {
    try {
      const res = await apiClient.patch(`/shipments/${shipment.id}/status`, {
        status: newStatus,
      });
      await fetchData();
      if (selectedShipment?.id === res.data.id) {
        setSelectedShipment(res.data);
        if (newStatus === "Delivered") sendWsCommand({ action: "set_progress", progress: 100 });
        if (newStatus === "In Transit") sendWsCommand({ action: "set_progress", progress: 15 });
      }
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to update status");
    }
  };

  const handleLoadRoute = async (shipment, mode = optimizeMode) => {
    setSelectedShipment(shipment);
    setLoadingRoute(true);
    try {
      const res = await apiClient.post("/routes/generate", {
        shipment_id: shipment.id,
        optimize_for: mode,
      });
      setRouteData(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingRoute(false);
    }
  };

  const statusPill = (status) => {
    const styles = {
      Created: "bg-slate-100 text-slate-600",
      Assigned: "bg-indigo-50 text-indigo-600",
      "In Transit": "bg-emerald-50 text-emerald-700",
      Delayed: "bg-amber-50 text-amber-700",
      Delivered: "bg-teal-50 text-teal-700",
      Cancelled: "bg-rose-50 text-rose-600",
    };
    return styles[status] || "bg-slate-100 text-slate-600";
  };

  const progressPercent =
    liveTelemetry?.progress_percent ?? (selectedShipment?.status === "Delivered" ? 100 : 0);
  const totalDistanceKm = liveTelemetry?.total_distance_km ?? routeData?.total_distance_km ?? 0;
  const remainingKm = liveTelemetry?.remaining_distance_km ?? totalDistanceKm;
  const remainingMins = liveTelemetry?.remaining_mins ?? routeData?.estimated_time_mins ?? 0;
  const effectiveSpeed = liveTelemetry?.effective_speed_kmh ?? 55;
  const etaIst = liveTelemetry?.estimated_arrival_ist ?? "—";

  return (
    <AppShell
      title="Shipments & Live Map"
      subtitle="Track consignments in real time, optimize highway corridors, and schedule dispatches."
      actions={
        <button
          onClick={() => {
            setErrorMsg("");
            setShowCreateModal(true);
          }}
          className="bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 shadow-sm transition"
        >
          <Plus className="w-4 h-4" /> Create shipment
        </button>
      }
    >
      {/* Live Route & Telemetry Card */}
      <section className="bg-white rounded-2xl border border-slate-200/80 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                {selectedShipment
                  ? `${selectedShipment.tracking_number} — ${selectedShipment.origin_address} to ${selectedShipment.destination_address}`
                  : "Live Corridor Tracking"}
              </h2>
              {selectedShipment && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600">
                  <Radio className={`w-3.5 h-3.5 ${wsConnected ? "animate-pulse" : ""}`} />
                  {wsConnected ? "Live" : "Connecting"}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {selectedShipment
                ? `Payload: ${selectedShipment.weight_kg.toLocaleString()} kg • Traffic condition: ${
                    routeData?.traffic_condition || "Normal"
                  }`
                : "Click 'Track on map' on any shipment below to inspect its live corridor and ETA."}
            </p>
          </div>

          {selectedShipment && (
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              {["balanced", "fastest", "shortest"].map((mode) => (
                <button
                  key={mode}
                  onClick={() => {
                    setOptimizeMode(mode);
                    handleLoadRoute(selectedShipment, mode);
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition ${
                    optimizeMode === mode
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 4-Metric Bar */}
        {selectedShipment && routeData && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
            <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-100">
              <span className="text-xs text-slate-400">Projected Arrival (ETA)</span>
              <div className="text-base font-bold text-slate-900 mt-1">{etaIst}</div>
              <span className="text-xs text-emerald-600 font-medium">
                {Math.round(remainingMins)} mins remaining
              </span>
            </div>

            <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-100">
              <span className="text-xs text-slate-400">Distance Left</span>
              <div className="text-base font-bold text-slate-900 mt-1">{remainingKm} km</div>
              <span className="text-xs text-slate-400">of {totalDistanceKm} km total</span>
            </div>

            <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-100">
              <span className="text-xs text-slate-400">Speed & Fuel Estimate</span>
              <div className="text-base font-bold text-slate-900 mt-1">{effectiveSpeed} km/h</div>
              <span className="text-xs text-slate-400">
                Est. {routeData.estimated_fuel_liters} L diesel
              </span>
            </div>

            <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-100 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Progress ({progressPercent}%)</span>
                <select
                  value={trafficFactor}
                  onChange={(e) => handleTrafficChange(e.target.value)}
                  className="bg-transparent text-slate-600 font-medium focus:outline-none cursor-pointer"
                >
                  <option value={1.0}>1.0x Traffic</option>
                  <option value={1.25}>1.25x Traffic</option>
                  <option value={1.5}>1.5x Traffic</option>
                </select>
              </div>
              <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden my-2">
                <div
                  className="bg-indigo-600 h-full transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              {selectedShipment.status !== "Delivered" && (
                <button
                  onClick={() => sendWsCommand({ action: "ping", step: 15 })}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1 self-start"
                >
                  <Play className="w-3 h-3" /> Simulate GPS +15%
                </button>
              )}
            </div>
          </div>
        )}

        {/* Interactive Map */}
        {loadingRoute ? (
          <div className="h-[380px] flex items-center justify-center bg-slate-50 rounded-xl text-sm text-slate-400">
            Calculating optimal corridor...
          </div>
        ) : (
          <LiveRouteMap
            routeData={routeData}
            progressPercent={progressPercent}
            shipment={selectedShipment}
          />
        )}

        {/* Corridor Alternatives */}
        {routeData?.alternatives?.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            {routeData.alternatives.map((alt, i) => (
              <div
                key={i}
                className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between ${
                  alt.is_selected
                    ? "bg-indigo-50/40 border-indigo-200 text-slate-900"
                    : "bg-white border-slate-200/80 text-slate-500"
                }`}
              >
                <div>
                  <span className="font-semibold">{alt.label}</span>
                  <span className="mx-2 text-slate-300">•</span>
                  <span>
                    {alt.distance_km} km • {alt.traffic_adjusted_mins} mins ({alt.congestion_level}) •{" "}
                    {alt.estimated_fuel_liters} L
                  </span>
                </div>
                {alt.is_selected && (
                  <span className="text-[11px] font-semibold text-indigo-600">Selected</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Tabbed Card: All Shipments vs Scheduled Trips */}
      <section className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="px-6 pt-4 border-b border-slate-100 flex items-center gap-6">
          <button
            onClick={() => setActiveTab("shipments")}
            className={`pb-3.5 text-sm font-medium border-b-2 transition ${
              activeTab === "shipments"
                ? "border-indigo-600 text-slate-900"
                : "border-transparent text-slate-400 hover:text-slate-700"
            }`}
          >
            All Shipments ({shipments.length})
          </button>
          <button
            onClick={() => setActiveTab("schedule")}
            className={`pb-3.5 text-sm font-medium border-b-2 transition ${
              activeTab === "schedule"
                ? "border-indigo-600 text-slate-900"
                : "border-transparent text-slate-400 hover:text-slate-700"
            }`}
          >
            Scheduled Trips ({scheduledTrips.length})
          </button>
        </div>

        {activeTab === "shipments" ? (
          <div className="divide-y divide-slate-100">
            {shipments.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-400">
                No shipments yet. Click &ldquo;Create shipment&rdquo; to dispatch your first order.
              </div>
            ) : (
              shipments.map((s) => {
                const assignedVeh = vehicles.find((v) => v.id === s.vehicle_id);
                const isSelected = selectedShipment?.id === s.id;
                return (
                  <div
                    key={s.id}
                    className={`px-6 py-4 flex flex-wrap items-center justify-between gap-4 transition ${
                      isSelected ? "bg-indigo-50/30" : "hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {s.tracking_number}
                        </span>
                        <span className="text-xs text-slate-400">•</span>
                        <span className="text-xs text-slate-500">
                          {s.weight_kg.toLocaleString()} kg
                        </span>
                        {assignedVeh && (
                          <>
                            <span className="text-xs text-slate-400">•</span>
                            <span className="text-xs font-medium text-slate-700">
                              {assignedVeh.registration_number}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                        <span>{s.origin_address}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                        <span>{s.destination_address}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {!assignedVeh && (
                        <>
                          <button
                            onClick={() => {
                              setErrorMsg("");
                              setAssigningShipment(s);
                            }}
                            className="text-xs font-medium text-slate-600 hover:text-indigo-600 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 transition"
                          >
                            Assign vehicle
                          </button>
                          <button
                            onClick={() => {
                              setErrorMsg("");
                              setSchedulingShipment(s);
                            }}
                            className="text-xs font-medium text-slate-600 hover:text-indigo-600 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 transition"
                          >
                            Schedule
                          </button>
                        </>
                      )}

                      <select
                        value={s.status}
                        onChange={(e) => handleStatusChange(s, e.target.value)}
                        className={`text-xs font-semibold px-3 py-1.5 rounded-full focus:outline-none cursor-pointer ${statusPill(
                          s.status
                        )}`}
                      >
                        <option value="Created">Created</option>
                        <option value="Assigned">Assigned</option>
                        <option value="In Transit">In Transit</option>
                        <option value="Delayed">Delayed</option>
                        <option value="Delivered">Delivered</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>

                      <button
                        onClick={() => {
                          handleLoadRoute(s, optimizeMode);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="text-xs font-semibold text-indigo-600 hover:bg-indigo-50 px-3 py-1.5 rounded-lg transition"
                      >
                        Track on map
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {scheduledTrips.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-400">
                No scheduled departures yet. Click &ldquo;Schedule&rdquo; on any unassigned shipment.
              </div>
            ) : (
              scheduledTrips.map((trip) => (
                <div
                  key={trip.shipment_id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 transition"
                >
                  <div>
                    <div className="flex items-center gap-2.5 text-xs">
                      <span className="font-mono font-bold text-slate-900">
                        {trip.tracking_number}
                      </span>
                      <span className="text-slate-400">•</span>
                      <span className="font-medium text-slate-700">
                        {trip.vehicle_registration}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                        {trip.schedule_state}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-800 mt-1">
                      {trip.origin_address} → {trip.destination_address}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Departs {new Date(trip.scheduled_departure).toLocaleString()} • Arrives{" "}
                      {new Date(trip.estimated_arrival).toLocaleString()}
                    </div>
                  </div>

                  {trip.schedule_state === "Upcoming" && (
                    <button
                      onClick={() => handleStartScheduledTrip(trip.shipment_id)}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition"
                    >
                      <Play className="w-3.5 h-3.5" /> Dispatch now
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* CREATE SHIPMENT MODAL — Compact Dependent State -> District Dropdowns */}
      {showCreateModal && (
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 z-50"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-100 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Indigo-Teal Accent Bar matching Login Modal */}
            <div className="h-1.5 bg-gradient-to-r from-indigo-600 via-violet-600 to-teal-500" />

            <div className="p-6 sm:p-7">
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-lg font-extrabold text-slate-900">Create New Shipment</h3>
                <span className="text-[11px] font-semibold text-indigo-600 bg-indigo-50 px-2.5 py-0.5 rounded-full">
                  {originDistrict} → {destDistrict}
                </span>
              </div>
              <p className="text-xs text-slate-500 mb-5">
                Select origin and destination hubs to generate an optimized route.
              </p>

              {errorMsg && (
                <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}
                </div>
              )}

              <form onSubmit={handleCreateShipment} className="space-y-4">
                {/* 1. ORIGIN HUB (2-Column Dropdowns) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Origin Hub (State & District)
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <select
                      value={originState}
                      onChange={(e) => handleOriginStateSelect(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
                    >
                      {ALL_INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>

                    <select
                      value={originDistrict}
                      onChange={(e) => setOriginDistrict(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
                    >
                      {(INDIA_STATES_HUBS[originState] || []).map((dist) => (
                        <option key={dist} value={dist}>
                          {dist}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* 2. DESTINATION HUB (2-Column Dropdowns) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Destination Hub (State & District)
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <select
                      value={destState}
                      onChange={(e) => handleDestStateSelect(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
                    >
                      {ALL_INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>

                    <select
                      value={destDistrict}
                      onChange={(e) => setDestDistrict(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
                    >
                      {(INDIA_STATES_HUBS[destState] || []).map((dist) => (
                        <option key={dist} value={dist}>
                          {dist}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* 3. CARGO WEIGHT */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Cargo Weight (kg)
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    placeholder="e.g., 1500"
                    value={cargoWeight}
                    onChange={(e) => setCargoWeight(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
                  />
                </div>

                <div className="flex justify-end gap-2.5 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="px-4 py-2 text-sm font-medium text-slate-500 hover:bg-slate-100 rounded-xl transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 text-sm font-semibold bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white rounded-xl shadow-sm transition"
                  >
                    Create & Compute Route
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Assign Vehicle Modal */}
      {assigningShipment && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-100">
            <h3 className="text-lg font-bold text-slate-900">
              Assign vehicle to {assigningShipment.tracking_number}
            </h3>
            <p className="text-xs text-slate-400 mt-1 mb-4">
              Payload: {assigningShipment.weight_kg} kg ({assigningShipment.origin_address} →{" "}
              {assigningShipment.destination_address})
            </p>
            {errorMsg && (
              <div className="mb-3 p-2.5 rounded-lg bg-rose-50 text-rose-600 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}
              </div>
            )}
            <form onSubmit={handleAssignVehicle} className="space-y-4">
              <select
                required
                value={selectedVehicleId}
                onChange={(e) => setSelectedVehicleId(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-indigo-600"
              >
                <option value="">Select an available vehicle</option>
                {vehicles
                  .filter((v) => v.status === "Available")
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.registration_number} — {v.vehicle_type} ({v.capacity_kg} kg)
                    </option>
                  ))}
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssigningShipment(null)}
                  className="px-4 py-2 text-sm text-slate-500 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-500 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" /> Confirm dispatch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Schedule Trip Modal */}
      {schedulingShipment && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-100">
            <h3 className="text-lg font-bold text-slate-900">
              Schedule trip for {schedulingShipment.tracking_number}
            </h3>
            <p className="text-xs text-slate-400 mt-1 mb-4">
              {schedulingShipment.origin_address} → {schedulingShipment.destination_address}
            </p>
            {errorMsg && (
              <div className="mb-3 p-2.5 rounded-lg bg-rose-50 text-rose-600 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}
              </div>
            )}
            <form onSubmit={handleScheduleTrip} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vehicle</label>
                <select
                  required
                  value={scheduleVehicleId}
                  onChange={(e) => setScheduleVehicleId(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-indigo-600"
                >
                  <option value="">Choose a vehicle</option>
                  {vehicles
                    .filter((v) => v.status !== "Maintenance")
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.registration_number} — {v.vehicle_type} ({v.status})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Departure date & time
                </label>
                <input
                  type="datetime-local"
                  required
                  value={scheduledDeparture}
                  onChange={(e) => setScheduledDeparture(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-indigo-600"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSchedulingShipment(null)}
                  className="px-4 py-2 text-sm text-slate-500 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-500 flex items-center gap-1.5"
                >
                  <Calendar className="w-4 h-4" /> Confirm schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}