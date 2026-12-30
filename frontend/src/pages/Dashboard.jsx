import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Truck,
  CheckCircle2,
  Navigation,
  Wrench,
  Plus,
  Package,
  Users,
  BarChart3,
  Server,
  Clock,
  MapPin,
  TrendingUp,
  ArrowUpRight,
  Fuel,
} from "lucide-react";
import apiClient from "../api/client";
import AppShell from "../components/AppShell";
import DriverPortal from "./DriverPortal";

export default function Dashboard() {
  const navigate = useNavigate();
  const userRole = (localStorage.getItem("role") || "Administrator").trim();
  const isDriver = userRole === "Driver";
  const isAdmin = userRole === "Administrator";
  const isDispatcher = userRole === "Dispatcher";

  const [overview, setOverview] = useState(null);
  const [fleetPerf, setFleetPerf] = useState(null);
  const [systemHealth, setSystemHealth] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [loading, setLoading] = useState(true);

  // Add Vehicle Modal (used by Fleet Manager)
  const [showModal, setShowModal] = useState(false);
  const [regNumber, setRegNumber] = useState("");
  const [vehicleType, setVehicleType] = useState("Heavy Truck");
  const [fuelType, setFuelType] = useState("Diesel");
  const [capacityKg, setCapacityKg] = useState("");
  const [formError, setFormError] = useState("");

  const fetchDashboardData = async () => {
    if (isDriver) return;
    try {
      const [overviewRes, fleetPerfRes, healthRes, vehRes, drvRes, shipRes] =
        await Promise.all([
          apiClient.get("/analytics/overview").catch(() => ({ data: null })),
          apiClient.get("/analytics/fleet-performance").catch(() => ({ data: null })),
          apiClient.get("/analytics/system-health").catch(() => ({ data: null })),
          apiClient.get("/vehicles/").catch(() => ({ data: [] })),
          apiClient.get("/drivers/").catch(() => ({ data: [] })),
          apiClient.get("/shipments/").catch(() => ({ data: [] })),
        ]);
      setOverview(overviewRes.data);
      setFleetPerf(fleetPerfRes.data);
      setSystemHealth(healthRes.data);
      setVehicles(vehRes.data || []);
      setDrivers(drvRes.data || []);
      setShipments(shipRes.data || []);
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
    fetchDashboardData();
  }, [isDriver]);

  if (isDriver) {
    return <DriverPortal />;
  }

  const handleAddVehicle = async (e) => {
    e.preventDefault();
    setFormError("");
    try {
      await apiClient.post("/vehicles/", {
        registration_number: regNumber.trim().toUpperCase(),
        vehicle_type: vehicleType,
        fuel_type: fuelType,
        capacity_kg: parseFloat(capacityKg),
      });
      setShowModal(false);
      setRegNumber("");
      setCapacityKg("");
      fetchDashboardData();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setFormError(typeof detail === "string" ? detail : "Failed to onboard vehicle.");
    }
  };

  const handleStatusChange = async (vehicleId, newStatus) => {
    try {
      await apiClient.patch(`/vehicles/${vehicleId}/status`, { status: newStatus });
      fetchDashboardData();
    } catch (err) {
      alert(err.response?.data?.detail || "Status update failed");
    }
  };

  const statusBadge = (status) => {
    if (status === "Available")
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    if (status === "In Transit")
      return "bg-indigo-50 text-indigo-700 border-indigo-200";
    return "bg-amber-50 text-amber-700 border-amber-200";
  };

  // Map vehicle ID -> assigned driver name for the Active Fleet Registry table
  const driverByVehicleId = drivers.reduce((acc, d) => {
    if (d.assigned_vehicle_id != null) {
      acc[d.assigned_vehicle_id] = d.full_name;
    }
    return acc;
  }, {});

  const kpis = overview?.kpis || {};
  const perfSummary = fleetPerf?.summary || {};
  const driverPerf = overview?.driver_performance || [];
  const statusBreakdown = overview?.shipment_status_breakdown || [];

  // =========================================================================
  // ADMIN DASHBOARD (Exactly the 6 requested sections)
  // =========================================================================
  if (isAdmin) {
    const availCount = vehicles.filter((v) => v.status === "Available").length;
    const transitCount = vehicles.filter((v) => v.status === "In Transit").length;
    const maintCount = vehicles.filter((v) => v.status === "Maintenance").length;

    return (
      <AppShell
        title="Admin Dashboard"
        subtitle="Fleet monitoring, driver performance, operational analytics, shipments, maintenance, and system health."
      >
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Loading admin dashboard metrics...
          </div>
        ) : (
          <div className="space-y-6">
            {/* (i) Fleet monitoring */}
            <section className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs">
              <div className="flex items-center gap-2 mb-4">
                <Truck className="w-5 h-5 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Fleet Monitoring
                </h2>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <StatBox label="Total Vehicles" value={kpis.total_vehicles ?? vehicles.length} />
                <StatBox label="Available" value={availCount} accent="text-emerald-600" />
                <StatBox label="In Transit" value={transitCount} accent="text-indigo-600" />
                <StatBox label="In Maintenance" value={maintCount} accent="text-amber-600" />
                <StatBox label="Fleet Readiness" value={`${kpis.fleet_readiness_pct ?? 0}%`} />
              </div>
            </section>

            {/* (iii) Operational analytics & (iv) Shipment monitoring */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs">
                <div className="flex items-center gap-2 mb-4">
                  <BarChart3 className="w-5 h-5 text-teal-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    Operational Analytics
                  </h2>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <StatBox label="Total Cargo Handled" value={`${(kpis.total_cargo_kg ?? 0).toLocaleString()} kg`} />
                  <StatBox label="Load Efficiency" value={`${kpis.load_efficiency_pct ?? 0}%`} />
                  <StatBox label="Total Distance" value={`${(kpis.total_distance_km ?? 0).toLocaleString()} km`} />
                  <StatBox label="Est. Fuel Spend" value={`₹${(kpis.estimated_fuel_cost_inr ?? 0).toLocaleString()}`} />
                </div>
              </section>

              <section className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs">
                <div className="flex items-center gap-2 mb-4">
                  <Package className="w-5 h-5 text-sky-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    Shipment Monitoring
                  </h2>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <StatBox label="Total Shipments" value={kpis.total_shipments ?? shipments.length} />
                  <StatBox label="In Transit" value={kpis.in_transit_shipments ?? 0} accent="text-indigo-600" />
                  <StatBox label="Delivered" value={kpis.delivered_shipments ?? 0} accent="text-emerald-600" />
                  <StatBox label="Pending / Created" value={kpis.pending_shipments ?? 0} accent="text-amber-600" />
                </div>
              </section>
            </div>

            {/* (ii) Driver performance reports */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
                <Users className="w-5 h-5 text-violet-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Driver Performance Reports ({driverPerf.length})
                </h2>
              </div>
              {driverPerf.length === 0 ? (
                <div className="p-6 text-sm text-slate-400">No drivers registered yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        <th className="px-6 py-3">Driver</th>
                        <th className="px-6 py-3">License</th>
                        <th className="px-6 py-3">Status</th>
                        <th className="px-6 py-3">Assigned Vehicle</th>
                        <th className="px-6 py-3">Trips</th>
                        <th className="px-6 py-3">Delivered</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {driverPerf.map((d) => (
                        <tr key={d.id} className="hover:bg-slate-50">
                          <td className="px-6 py-3 font-semibold text-slate-900">{d.full_name}</td>
                          <td className="px-6 py-3 text-slate-600">{d.license_type}</td>
                          <td className="px-6 py-3 text-slate-600">{d.status}</td>
                          <td className="px-6 py-3 font-mono text-xs text-slate-700">{d.assigned_vehicle}</td>
                          <td className="px-6 py-3 text-slate-700">{d.assigned_trips}</td>
                          <td className="px-6 py-3 font-semibold text-emerald-600">{d.completed_deliveries}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* (v) Maintenance analytics & (vi) System monitoring */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs">
                <div className="flex items-center gap-2 mb-4">
                  <Wrench className="w-5 h-5 text-amber-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    Maintenance Analytics
                  </h2>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <StatBox label="Total Spend" value={`₹${(kpis.total_maintenance_spend_inr ?? 0).toLocaleString()}`} />
                  <StatBox label="Vehicles in Shop" value={perfSummary.vehicles_in_shop ?? maintCount} accent="text-amber-600" />
                  <StatBox label="Downtime %" value={`${perfSummary.downtime_pct ?? 0}%`} />
                  <StatBox label="PM Compliance" value={`${perfSummary.pm_compliance_pct ?? 100}%`} accent="text-emerald-600" />
                </div>
              </section>

              <section className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs">
                <div className="flex items-center gap-2 mb-4">
                  <Server className="w-5 h-5 text-emerald-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    System Monitoring
                  </h2>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <StatBox
                    label="Database Status"
                    value={systemHealth?.database_status || "Unknown"}
                    accent={
                      systemHealth?.database_status === "Healthy"
                        ? "text-emerald-600"
                        : "text-rose-600"
                    }
                  />
                  <StatBox label="Total Users" value={systemHealth?.total_users ?? 0} />
                  <StatBox label="Maintenance Logs" value={systemHealth?.total_maintenance_logs ?? 0} />
                  <StatBox label="Fuel Logs" value={systemHealth?.total_fuel_logs ?? 0} />
                </div>
              </section>
            </div>
          </div>
        )}
      </AppShell>
    );
  }

  // =========================================================================
  // DISPATCHER DASHBOARD (Exactly the 5 requested sections)
  // =========================================================================
  if (isDispatcher) {
    const activeShipments = shipments.filter((s) =>
      ["Created", "Pending", "Assigned", "In Transit", "Dispatched", "Picked Up", "Delayed"].includes(s.status)
    );
    const deliveredShipments = shipments.filter((s) => s.status === "Delivered");
    const completionRate =
      shipments.length > 0
        ? Math.round((deliveredShipments.length / shipments.length) * 1000) / 10
        : 0;

    // Group route performance by origin -> destination
    const routeMap = {};
    shipments.forEach((s) => {
      const key = `${s.origin_address || "Origin"} → ${s.destination_address || "Destination"}`;
      if (!routeMap[key]) routeMap[key] = { route: key, total: 0, delivered: 0, active: 0 };
      routeMap[key].total += 1;
      if (s.status === "Delivered") routeMap[key].delivered += 1;
      else routeMap[key].active += 1;
    });
    const routeList = Object.values(routeMap).slice(0, 8);

    return (
      <AppShell
        title="Dispatcher Dashboard"
        subtitle="Active shipments, delivery tracking, route performance, ETA analytics, and completion metrics."
      >
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Loading dispatch metrics...
          </div>
        ) : (
          <div className="space-y-6">
            {/* (iv) ETA analytics & (v) Delivery completion metrics */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs">
                <div className="flex items-center gap-2 mb-4">
                  <Clock className="w-5 h-5 text-indigo-600" />
                  <h2 className="text-base font-bold text-slate-900">ETA Analytics</h2>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <StatBox label="On-Time Delivery Rate" value={`${kpis.on_time_delivery_pct ?? 100}%`} accent="text-emerald-600" />
                  <StatBox label="Delayed Shipments" value={shipments.filter((s) => s.status === "Delayed").length} accent="text-rose-600" />
                </div>
              </section>

              <section className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs">
                <div className="flex items-center gap-2 mb-4">
                  <TrendingUp className="w-5 h-5 text-teal-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    Delivery Completion Metrics
                  </h2>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <StatBox label="Completion %" value={`${completionRate}%`} accent="text-indigo-600" />
                  <StatBox label="Delivered" value={deliveredShipments.length} accent="text-emerald-600" />
                  <StatBox label="Active / Open" value={activeShipments.length} accent="text-amber-600" />
                </div>
              </section>
            </div>

            {/* (ii) Delivery status tracking */}
            <section className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs">
              <div className="flex items-center gap-2 mb-4">
                <Navigation className="w-5 h-5 text-sky-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Delivery Status Tracking
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {statusBreakdown.map((item) => (
                  <StatBox key={item.label} label={item.label} value={item.count} />
                ))}
              </div>
            </section>

            {/* (i) Active shipments */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
                <Package className="w-5 h-5 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Active Shipments ({activeShipments.length})
                </h2>
              </div>
              {activeShipments.length === 0 ? (
                <div className="p-6 text-sm text-slate-400">No active shipments right now.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        <th className="px-6 py-3">Tracking #</th>
                        <th className="px-6 py-3">Origin</th>
                        <th className="px-6 py-3">Destination</th>
                        <th className="px-6 py-3">Weight (kg)</th>
                        <th className="px-6 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeShipments.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50">
                          <td className="px-6 py-3 font-mono font-semibold text-slate-900">{s.tracking_number}</td>
                          <td className="px-6 py-3 text-slate-600">{s.origin_address}</td>
                          <td className="px-6 py-3 text-slate-600">{s.destination_address}</td>
                          <td className="px-6 py-3 text-slate-700">{s.weight_kg}</td>
                          <td className="px-6 py-3 font-semibold text-indigo-600">{s.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* (iii) Route performance */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Route Performance
                </h2>
              </div>
              {routeList.length === 0 ? (
                <div className="p-6 text-sm text-slate-400">No route data available yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        <th className="px-6 py-3">Corridor</th>
                        <th className="px-6 py-3">Total Shipments</th>
                        <th className="px-6 py-3">Delivered</th>
                        <th className="px-6 py-3">Active</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {routeList.map((r) => (
                        <tr key={r.route} className="hover:bg-slate-50">
                          <td className="px-6 py-3 font-medium text-slate-900">{r.route}</td>
                          <td className="px-6 py-3 text-slate-700">{r.total}</td>
                          <td className="px-6 py-3 font-semibold text-emerald-600">{r.delivered}</td>
                          <td className="px-6 py-3 font-semibold text-amber-600">{r.active}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </AppShell>
    );
  }

  // =========================================================================
  // FLEET MANAGER DASHBOARD
  // =========================================================================
  return (
    <AppShell
      title="Fleet Operations Control Tower"
      subtitle="Real-time fleet capacity, corridor readiness, and commercial vehicle registry."
      actions={
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => navigate("/shipments")}
            className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-semibold flex items-center gap-1.5 backdrop-blur-xs transition"
          >
            <Package className="w-4 h-4 text-teal-300" /> Manage Shipments
          </button>
          <button
            onClick={() => {
              setFormError("");
              setShowModal(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 text-xs font-bold shadow-md flex items-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" /> Onboard Vehicle
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <StatCard label="Total Fleet Assets" value={vehicles.length} icon={Truck} />
        <StatCard label="Available" value={vehicles.filter((v) => v.status === "Available").length} icon={CheckCircle2} />
        <StatCard label="In Transit" value={vehicles.filter((v) => v.status === "In Transit").length} icon={Navigation} />
        <StatCard label="In Maintenance" value={vehicles.filter((v) => v.status === "Maintenance").length} icon={Wrench} />
      </div>

      {/* Fleet Registry Table Card */}
      <div className="bg-white/95 backdrop-blur-xs rounded-2xl border border-indigo-100/90 shadow-xs overflow-hidden">
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-50/70 via-white to-teal-50/70 border-b border-indigo-100/70 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Active Fleet Registry ({vehicles.length})
            </h2>
            <p className="text-xs text-slate-500">
              Live availability and payload capacity across registered vehicles
            </p>
          </div>
          <button
            onClick={() => navigate("/route-planner")}
            className="text-xs font-bold text-indigo-600 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-3.5 py-2 rounded-xl flex items-center gap-1 transition"
          >
            Open Corridor Planner <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Loading fleet telemetry...
          </div>
        ) : vehicles.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm text-slate-500">
              No vehicles registered in your fleet yet.
            </p>
            <button
              onClick={() => setShowModal(true)}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
            >
              + Add Your First Vehicle
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="px-6 py-3.5">Vehicle ID</th>
                  <th className="px-6 py-3.5">Registration Number</th>
                  <th className="px-6 py-3.5">Vehicle Type</th>
                  <th className="px-6 py-3.5">Capacity</th>
                  <th className="px-6 py-3.5">Fuel Type</th>
                  <th className="px-6 py-3.5">Assigned Driver</th>
                  <th className="px-6 py-3.5">Current Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {vehicles.map((v) => {
                  const assignedDriverName = driverByVehicleId[v.id];
                  return (
                    <tr key={v.id} className="hover:bg-indigo-50/30 transition">
                      <td className="px-6 py-4 font-mono text-xs font-bold text-indigo-600">
                        #{v.id}
                      </td>
                      <td className="px-6 py-4 font-mono font-bold text-slate-900">
                        {v.registration_number}
                      </td>
                      <td className="px-6 py-4 text-slate-700 font-medium">
                        {v.vehicle_type}
                      </td>
                      <td className="px-6 py-4 font-semibold text-slate-800">
                        {v.capacity_kg.toLocaleString()} kg
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg">
                          <Fuel className="w-3 h-3 text-teal-600" /> {v.fuel_type}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        {assignedDriverName ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 bg-indigo-50 border border-indigo-100 px-2.5 py-1 rounded-lg">
                            <Users className="w-3 h-3 text-indigo-600" />{" "}
                            {assignedDriverName}
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-slate-400">
                            Unassigned
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <select
                          value={v.status}
                          onChange={(e) => handleStatusChange(v.id, e.target.value)}
                          className={`text-xs font-bold px-3 py-1.5 rounded-full border focus:outline-none cursor-pointer ${statusBadge(
                            v.status
                          )}`}
                        >
                          <option value="Available">Available</option>
                          <option value="In Transit">In Transit</option>
                          <option value="Maintenance">Maintenance</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Onboard Vehicle Modal */}
      {showModal && (
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 z-50"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-100 overflow-hidden p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-extrabold text-slate-900">Onboard Commercial Vehicle</h3>
            {formError && (
              <div className="my-3 p-3 rounded-xl bg-rose-50 text-rose-600 text-xs">{formError}</div>
            )}
            <form onSubmit={handleAddVehicle} className="space-y-4 mt-4">
              <input
                type="text"
                required
                placeholder="e.g., KA-01-HH-4521"
                value={regNumber}
                onChange={(e) => setRegNumber(e.target.value)}
                className="w-full border border-slate-200 bg-slate-50 rounded-xl px-3.5 py-2.5 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={vehicleType}
                  onChange={(e) => setVehicleType(e.target.value)}
                  className="border border-slate-200 bg-slate-50 rounded-xl px-3 py-2.5 text-sm"
                >
                  <option value="Heavy Truck">Heavy Truck</option>
                  <option value="Container Carrier">Container Carrier</option>
                  <option value="Delivery Van">Delivery Van</option>
                  <option value="Refrigerated Truck">Refrigerated Truck</option>
                </select>
                <select
                  value={fuelType}
                  onChange={(e) => setFuelType(e.target.value)}
                  className="border border-slate-200 bg-slate-50 rounded-xl px-3 py-2.5 text-sm"
                >
                  <option value="Diesel">Diesel</option>
                  <option value="Electric">Electric</option>
                  <option value="CNG">CNG</option>
                </select>
              </div>
              <input
                type="number"
                required
                min="100"
                placeholder="Max Cargo Capacity (kg)"
                value={capacityKg}
                onChange={(e) => setCapacityKg(e.target.value)}
                className="w-full border border-slate-200 bg-slate-50 rounded-xl px-3.5 py-2.5 text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-500 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-sm font-semibold bg-indigo-600 text-white rounded-xl hover:bg-indigo-700"
                >
                  Onboard Vehicle
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}

function StatBox({ label, value, accent = "text-slate-900" }) {
  return (
    <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={`text-2xl font-extrabold mt-1 ${accent}`}>{value}</div>
    </div>
  );
}

function StatCard({ label, value, icon: Icon }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-500">{label}</span>
        <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center">
          <Icon className="w-4 h-4" />
        </div>
      </div>
      <div className="text-3xl font-extrabold text-slate-900 mt-3">{value}</div>
    </div>
  );
}