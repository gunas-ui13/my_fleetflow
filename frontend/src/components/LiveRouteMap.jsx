import { useEffect, useRef } from "react";
import L from "leaflet";

export default function LiveRouteMap({ routeData, progressPercent = 0, shipment }) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layerGroupRef = useRef(null);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
    }).setView([15.3173, 75.7139], 5);

    L.control.zoom({ position: "bottomright" }).addTo(map);

    // Free, keyless OpenStreetMap tiles (no API key watermark)
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();

    if (!routeData || !routeData.waypoints || routeData.waypoints.length === 0) {
      return;
    }

    const waypoints = routeData.waypoints;
    const origin = waypoints[0];
    const destination = waypoints[waypoints.length - 1];

    const clampedProgress = Math.max(0, Math.min(100, progressPercent));
    const targetIdx = Math.min(
      waypoints.length - 1,
      Math.floor((clampedProgress / 100) * (waypoints.length - 1))
    );
    const truckPos = waypoints[targetIdx];

    // Completed vs remaining route segments
    const completedPath = waypoints.slice(0, targetIdx + 1);
    const remainingPath = waypoints.slice(targetIdx);

    if (remainingPath.length > 1) {
      L.polyline(remainingPath, {
        color: "#3b82f6",
        weight: 5,
        opacity: 0.45,
        dashArray: "8, 8",
      }).addTo(layerGroup);
    }

    const fullPolyline = L.polyline(waypoints, {
      color: "#1d4ed8",
      weight: 5,
      opacity: 0.9,
    }).addTo(layerGroup);

    if (completedPath.length > 1) {
      L.polyline(completedPath, {
        color: "#10b981",
        weight: 6,
        opacity: 0.95,
      }).addTo(layerGroup);
    }

    // Origin Pin
    const originIcon = L.divIcon({
      className: "custom-origin-pin",
      html: `<div style="background:#10b981;border:3px solid white;width:16px;height:16px;border-radius:9999px;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });

    L.marker(origin, { icon: originIcon })
      .bindPopup(
        `<div style="font-family:sans-serif;font-size:12px;"><b>Origin Hub</b><br/>${
          shipment?.origin_address || "Origin"
        }</div>`
      )
      .addTo(layerGroup);

    // Destination Pin
    const destIcon = L.divIcon({
      className: "custom-dest-pin",
      html: `<div style="background:#ef4444;border:3px solid white;width:16px;height:16px;border-radius:9999px;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });

    L.marker(destination, { icon: destIcon })
      .bindPopup(
        `<div style="font-family:sans-serif;font-size:12px;"><b>Destination Hub</b><br/>${
          shipment?.destination_address || "Destination"
        }</div>`
      )
      .addTo(layerGroup);

    // Live GPS Vehicle Marker
    const truckIcon = L.divIcon({
      className: "custom-truck-marker",
      html: `<div style="background:#0f172a;color:white;border:2.5px solid #38bdf8;border-radius:9999px;width:34px;height:34px;display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 4px 12px rgba(15,23,42,0.45);">🚛</div>`,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    });

    L.marker(truckPos, { icon: truckIcon })
      .bindPopup(
        `<div style="font-family:sans-serif;font-size:12px;line-height:1.4;">
          <b style="color:#0f172a;">${shipment?.tracking_number || "Shipment"}</b>
          <span style="background:#eff6ff;color:#1d4ed8;padding:1px 6px;border-radius:999px;font-size:10px;margin-left:4px;">${
            shipment?.status || "Active"
          }</span><br/>
          Progress: <b>${clampedProgress}%</b><br/>
          Coords: ${truckPos[0].toFixed(4)}, ${truckPos[1].toFixed(4)}
        </div>`
      )
      .addTo(layerGroup);

    map.fitBounds(fullPolyline.getBounds(), { padding: [45, 45] });
  }, [routeData, progressPercent, shipment]);

  return (
    <div className="relative w-full h-[380px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
      <div ref={mapContainerRef} className="w-full h-full z-0" />

      {/* Map Legend Pill */}
      {routeData && (
        <div className="absolute bottom-3 left-3 z-[400] bg-white/95 backdrop-blur-sm border border-slate-200 px-3 py-1.5 rounded-lg shadow-sm flex items-center gap-3 text-[11px] font-medium text-slate-600">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> Origin
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /> Destination
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-1 bg-blue-700 inline-block rounded" /> Optimal Corridor
          </span>
        </div>
      )}

      {!routeData && (
        <div className="absolute inset-0 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center pointer-events-none z-[400]">
          <div className="bg-white px-5 py-3 rounded-xl text-sm font-medium text-slate-700 shadow-lg border border-slate-100 flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-ping" />
            Select a shipment on the left to load live GPS route & telemetry
          </div>
        </div>
      )}
    </div>
  );
}