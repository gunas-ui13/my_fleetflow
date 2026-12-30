import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarClock, Play, Plus, AlertTriangle, CheckCircle2 } from "lucide-react";
import apiClient from "../api/client";
import AppShell from "../components/AppShell";

export default function TripScheduling() {
  const navigate = useNavigate();
  const [shipments, setShipments] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [scheduledTrips, setScheduledTrips] = useState([]);

  const [shipmentId, setShipmentId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [departureTime, setDepartureTime] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const loadAll = async () => {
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
    loadAll();
  }, []);

  const handleScheduleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    try {
      await apiClient.post("/trips/schedule", {
        shipment_id: parseInt(shipmentId, 10),
        vehicle_id: parseInt(vehicleId, 10),
        scheduled_departure: new Date(departureTime).toISOString(),
      });
      setShipmentId("");
      setVehicleId("");
      setDepartureTime("");
      setSuccessMsg("Trip scheduled and locked against double-booking.");
      await loadAll();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErrorMsg(typeof detail === "string" ? detail : "Could not schedule trip.");
    }
  };

  const handleDispatchNow = async (shipId) => {
    try {
      await apiClient.post(`/trips/${shipId}/start`);
      await loadAll();
      navigate("/live-tracking");
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to start trip.");
    }
  };

  const unscheduledShipments = shipments.filter(
    (s) => !s.vehicle_id && s.status === "Created"
  );

  return (
    <AppShell
      title="Trip Scheduling & Dispatch Queue"
      subtitle="Reserve fleet capacity for upcoming departure windows with automated conflict prevention."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 4 Cols: Schedule Trip Form */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
            <CalendarClock className="w-5 h-5 text-indigo-600" />
            <span>Book Departure Slot</span>
          </div>
          <p className="text-xs text-slate-500">
            Arrival windows are calculated automatically from OSRM route durations.
          </p>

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

          <form onSubmit={handleScheduleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Unassigned Consignment
              </label>
              <select
                required
                value={shipmentId}
                onChange={(e) => setShipmentId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
              >
                <option value="">Select shipment...</option>
                {unscheduledShipments.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.tracking_number} ({s.origin_address.split(",")[0]} →{" "}
                    {s.destination_address.split(",")[0]})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Assign Fleet Vehicle
              </label>
              <select
                required
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
              >
                <option value="">Select vehicle...</option>
                {vehicles
                  .filter((v) => v.status !== "Maintenance")
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.registration_number} — {v.vehicle_type} ({v.capacity_kg} kg)
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Scheduled Departure (IST)
              </label>
              <input
                type="datetime-local"
                required
                value={departureTime}
                onChange={(e) => setDepartureTime(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-sm font-semibold shadow-sm flex items-center justify-center gap-2 transition"
            >
              <Plus className="w-4 h-4" /> Confirm Schedule
            </button>
          </form>
        </div>

        {/* Right 8 Cols: Scheduled Dispatch Timeline */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Scheduled Dispatch Timeline ({scheduledTrips.length})
            </h2>
            <span className="text-xs text-slate-400">Conflict-Validated Queue</span>
          </div>

          {scheduledTrips.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-400">
              No scheduled trips yet. Book a departure slot on the left to populate the timeline.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {scheduledTrips.map((trip) => (
                <div
                  key={trip.shipment_id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 transition"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 text-xs">
                      <span className="font-mono font-bold text-slate-900">
                        {trip.tracking_number}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-md">
                        {trip.vehicle_registration}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 font-semibold">
                        {trip.schedule_state}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-slate-800">
                      {trip.origin_address} → {trip.destination_address}
                    </div>
                    <div className="text-xs text-slate-500">
                      Departs:{" "}
                      <span className="font-medium text-slate-700">
                        {new Date(trip.scheduled_departure).toLocaleString()}
                      </span>{" "}
                      • Est. Arrival:{" "}
                      <span className="font-medium text-teal-700">
                        {new Date(trip.estimated_arrival).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {trip.schedule_state === "Upcoming" && (
                    <button
                      onClick={() => handleDispatchNow(trip.shipment_id)}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition"
                    >
                      <Play className="w-3.5 h-3.5" /> Dispatch Now
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}