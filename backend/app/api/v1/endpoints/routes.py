import math
from datetime import datetime, timezone, timedelta
from typing import Tuple
import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.api.deps import RoleChecker
from app.models.user import User
from app.models.shipment import Shipment
from app.models.route import Route
from app.schemas.route import RouteGenerateRequest, RouteCandidate, RouteResponse

router = APIRouter()

allow_all_roles = RoleChecker(["Administrator", "Fleet Manager", "Dispatcher", "Driver"])

HUB_COORDINATES: dict[str, Tuple[float, float]] = {
    # Karnataka
    "bengaluru": (12.9716, 77.5946),
    "bangalore": (12.9716, 77.5946),
    "mysuru": (12.2958, 76.6394),
    "mysore": (12.2958, 76.6394),
    "mangaluru": (12.9141, 74.8560),
    "hubballi": (15.3647, 75.1240),
    "belagavi": (15.8497, 74.4977),
    "kalaburagi": (17.3297, 76.8343),
    "ballari": (15.1394, 76.9214),
    "shivamogga": (13.9299, 75.5681),
    "tumakuru": (13.3379, 77.1173),
    # Tamil Nadu
    "chennai": (13.0827, 80.2707),
    "coimbatore": (11.0168, 76.9558),
    "madurai": (9.9252, 78.1198),
    "tiruchirappalli": (10.7905, 78.7047),
    "salem": (11.6643, 78.1460),
    "tirunelveli": (8.7139, 77.7567),
    "villupuram": (11.9401, 79.4861),
    "vilupuram": (11.9401, 79.4861),
    "vellore": (12.9165, 79.1325),
    "erode": (11.3410, 77.7172),
    "thoothukudi": (8.7642, 78.1348),
    # Telangana & Andhra Pradesh
    "hyderabad": (17.3850, 78.4867),
    "secunderabad": (17.4399, 78.4983),
    "warangal": (17.9689, 79.5941),
    "nizamabad": (18.6725, 78.0941),
    "karimnagar": (18.4386, 79.1288),
    "khammam": (17.2473, 80.1514),
    "visakhapatnam": (17.6868, 83.2185),
    "vijayawada": (16.5062, 80.6480),
    "guntur": (16.3067, 80.4365),
    "tirupati": (13.6288, 79.4192),
    "kurnool": (15.8281, 78.0373),
    "nellore": (14.4426, 79.9865),
    "anantapur": (14.6819, 77.6006),
    # Kerala & Goa
    "kochi": (9.9312, 76.2673),
    "thiruvananthapuram": (8.5241, 76.9366),
    "kozhikode": (11.2588, 75.7804),
    "thrissur": (10.5276, 76.2144),
    "kannur": (11.8745, 75.3704),
    "kollam": (8.8932, 76.6141),
    "palakkad": (10.7867, 76.6548),
    "panaji": (15.4909, 73.8278),
    "margao": (15.2832, 73.9862),
    "vasco da gama": (15.3982, 73.8113),
    "mapusa": (15.5937, 73.8142),
    # Maharashtra & Gujarat
    "mumbai": (19.0760, 72.8777),
    "pune": (18.5204, 73.8567),
    "nagpur": (21.1458, 79.0882),
    "nashik": (19.9975, 73.7898),
    "aurangabad": (19.8762, 75.3433),
    "solapur": (17.6599, 75.9064),
    "kolhapur": (16.7050, 74.2433),
    "thane": (19.2183, 72.9781),
    "ahmedabad": (23.0225, 72.5714),
    "surat": (21.1702, 72.8311),
    "vadodara": (22.3072, 73.1812),
    "rajkot": (22.3039, 70.8022),
    "bhavnagar": (21.7645, 72.1519),
    "jamnagar": (22.4707, 70.0577),
    "kandla": (23.0333, 70.2167),
    # North, Central & East India
    "new delhi": (28.6139, 77.2090),
    "delhi": (28.6139, 77.2090),
    "dwarka": (28.5921, 77.0460),
    "okhla industrial hub": (28.5355, 77.2732),
    "narela": (28.8527, 77.0929),
    "gurugram": (28.4595, 77.0266),
    "faridabad": (28.4089, 77.3178),
    "panipat": (29.3909, 76.9635),
    "ambala": (30.3782, 76.7767),
    "hisar": (29.1492, 75.7217),
    "rohtak": (28.8955, 76.6066),
    "jaipur": (26.9124, 75.7873),
    "jodhpur": (26.2389, 73.0243),
    "udaipur": (24.5854, 73.7125),
    "kota": (25.2138, 75.8648),
    "ajmer": (26.4499, 74.6399),
    "bikaner": (28.0229, 73.3119),
    "alwar": (27.5530, 76.6346),
    "lucknow": (26.8467, 80.9462),
    "kanpur": (26.4499, 80.3319),
    "noida": (28.5355, 77.3910),
    "ghaziabad": (28.6692, 77.4538),
    "varanasi": (25.3176, 82.9739),
    "agra": (27.1767, 78.0081),
    "prayagraj": (25.4358, 81.8463),
    "meerut": (28.9845, 77.7064),
    "indore": (22.7196, 75.8577),
    "bhopal": (23.2599, 77.4126),
    "jabalpur": (23.1815, 79.9864),
    "gwalior": (26.2183, 78.1828),
    "ujjain": (23.1765, 75.7885),
    "sagar": (23.8388, 78.7378),
    "raipur": (21.2514, 81.6296),
    "bilaspur": (22.0797, 82.1409),
    "durg": (21.1904, 81.2849),
    "korba": (22.3595, 82.7501),
    "jagdalpur": (19.0748, 82.0087),
    "kolkata": (22.5726, 88.3639),
    "howrah": (22.5958, 88.2636),
    "siliguri": (26.7271, 88.3953),
    "durgapur": (23.5204, 87.3119),
    "asansol": (23.6739, 86.9524),
    "kharagpur": (22.3460, 87.2320),
    "bhubaneswar": (20.2961, 85.8245),
    "cuttack": (20.4625, 85.8830),
    "rourkela": (22.2604, 84.8536),
    "sambalpur": (21.4669, 83.9812),
    "berhampur": (19.3150, 84.7941),
    "paradip": (20.3166, 86.6114),
    "patna": (25.5941, 85.1376),
    "gaya": (24.7914, 85.0002),
    "muzaffarpur": (26.1209, 85.3647),
    "bhagalpur": (25.2425, 86.9842),
    "darbhanga": (26.1542, 85.8918),
    "ranchi": (23.3441, 85.3096),
    "jamshedpur": (22.8046, 86.2029),
    "dhanbad": (23.7957, 86.4304),
    "bokaro": (23.6693, 86.1511),
    "hazaribagh": (23.9925, 85.3637),
    "ludhiana": (30.9010, 75.8573),
    "amritsar": (31.6340, 74.8723),
    "jalandhar": (31.3260, 75.5762),
    "patiala": (30.3398, 76.3869),
    "bathinda": (30.2110, 74.9455),
    "mohali": (30.7046, 76.7179),
    "shimla": (31.1048, 77.1734),
    "solan": (30.9045, 77.0967),
    "baddi": (30.9578, 76.7914),
    "dharamshala": (32.2190, 76.3234),
    "mandi": (31.5892, 76.9182),
    "dehradun": (30.3165, 78.0322),
    "haridwar": (29.9457, 78.1642),
    "haldwani": (29.2183, 79.5130),
    "rudrapur": (28.9875, 79.4141),
    "roorkee": (29.8543, 77.8880),
    "srinagar": (34.0837, 74.7973),
    "jammu": (32.7266, 74.8570),
    "anantnag": (33.7311, 75.1487),
    "udhampur": (32.9160, 75.1416),
    # Northeast India
    "guwahati": (26.1445, 91.7362),
    "silchar": (24.8333, 92.7789),
    "dibrugarh": (27.4728, 94.9120),
    "jorhat": (26.7509, 94.2037),
    "tezpur": (26.6528, 92.7926),
    "itanagar": (27.0844, 93.6053),
    "naharlagun": (27.1047, 93.6952),
    "pasighat": (28.0619, 95.3260),
    "tawang": (27.5861, 91.8594),
    "imphal": (24.8170, 93.9368),
    "thoubal": (24.6333, 94.0167),
    "churachandpur": (24.3333, 93.6833),
    "shillong": (25.5788, 91.8933),
    "tura": (25.5142, 90.2032),
    "jowai": (25.4509, 92.2089),
    "aizawl": (23.7271, 92.7176),
    "lunglei": (22.8671, 92.7655),
    "champhai": (23.4566, 93.3282),
    "kohima": (25.6751, 94.1086),
    "dimapur": (25.9091, 93.7266),
    "mokokchung": (26.3228, 94.5135),
    "gangtok": (27.3314, 88.6138),
    "namchi": (27.1670, 88.3652),
    "gyalshing": (27.2896, 88.2577),
    "agartala": (23.8315, 91.2868),
    "udaipur tripura": (23.5333, 91.4833),
    "dharmanagar": (24.3667, 92.1667),
}

# Average diesel consumption in Liters/km for commercial logistics trucks
DIESEL_LITERS_PER_KM = 0.28


async def resolve_coordinates(place_name: str) -> Tuple[float, float]:
    normalized = place_name.strip().lower()
    city_part = normalized.split(",")[0].strip()

    # Exact city/district match first (handles "Villupuram, Tamil Nadu" cleanly)
    if city_part in HUB_COORDINATES:
        return HUB_COORDINATES[city_part]

    # Substring fallback for legacy free-text entries (e.g., "Bengaluru Depot")
    for city, coords in HUB_COORDINATES.items():
        if city in normalized:
            return coords

    # OpenStreetMap Nominatim geocoding fallback scoped to India
    try:
        query_str = place_name if "india" in normalized else f"{place_name}, India"
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(
                "https://nominatim.openstreetmap.org/search",
                params={"q": query_str, "format": "json", "limit": 1},
                headers={"User-Agent": "FleetFlow-Logistics-App/1.0"},
            )
            data = resp.json()
            if data:
                return (float(data[0]["lat"]), float(data[0]["lon"]))
    except Exception:
        pass

    return (12.9716, 77.5946)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 2)


def evaluate_traffic_multiplier(hour_24: int, route_index: int) -> Tuple[float, str]:
    """
    Computes traffic congestion multiplier and severity label based on departure hour
    and corridor index (primary highway vs alternate bypass).
    """
    if 8 <= hour_24 <= 11 or 17 <= hour_24 <= 21:
        if route_index == 0:
            return (1.38, "Heavy")
        return (1.22, "Moderate")
    elif 12 <= hour_24 <= 16:
        return (1.15, "Moderate")
    else:
        return (1.02, "Low")


def compute_optimization_score(
    distance_km: float,
    traffic_mins: float,
    fuel_liters: float,
    mode: str,
) -> float:
    if mode == "shortest":
        return round(distance_km * 0.75 + fuel_liters * 0.25, 2)
    if mode == "fastest":
        return round(traffic_mins * 0.85 + distance_km * 0.15, 2)
    if mode == "fuel_efficient":
        return round(fuel_liters * 0.80 + distance_km * 0.20, 2)
    if mode == "traffic_avoidance":
        return round(traffic_mins * 0.90 + fuel_liters * 0.10, 2)
    # Default "balanced"
    return round(traffic_mins * 0.50 + distance_km * 0.30 + fuel_liters * 0.20, 2)


@router.post("/generate", response_model=RouteResponse)
async def generate_shipment_route(
    payload: RouteGenerateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_all_roles),
):
    shipment = db.query(Shipment).filter(Shipment.id == payload.shipment_id).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    orig_lat, orig_lng = await resolve_coordinates(shipment.origin_address)
    dest_lat, dest_lng = await resolve_coordinates(shipment.destination_address)

    ist_now = datetime.now(timezone(timedelta(hours=5, minutes=30)))
    dep_hour = payload.departure_hour if payload.departure_hour is not None else ist_now.hour

    raw_routes = []
    try:
        osrm_url = (
            f"https://router.project-osrm.org/route/v1/driving/"
            f"{orig_lng},{orig_lat};{dest_lng},{dest_lat}"
            f"?alternatives=true&overview=simplified&geometries=geojson"
        )
        async with httpx.AsyncClient(timeout=8.0) as client:
            res = await client.get(osrm_url)
            if res.status_code == 200:
                body = res.json()
                raw_routes = body.get("routes", [])
    except Exception:
        raw_routes = []

    if not raw_routes:
        fallback_km = haversine_km(orig_lat, orig_lng, dest_lat, dest_lng)
        fallback_mins = max(15.0, round((fallback_km / 55.0) * 60, 1))
        raw_routes = [
            {
                "distance": fallback_km * 1000.0,
                "duration": fallback_mins * 60.0,
                "geometry": {"coordinates": [[orig_lng, orig_lat], [dest_lng, dest_lat]]},
            }
        ]

    # If OSRM only returns 1 corridor, generate realistic alternate corridor profiles
    # so Fastest / Shortest / Balanced / Fuel Efficient always have distinct trade-offs
    if len(raw_routes) == 1:
        base = raw_routes[0]
        base_dist = base["distance"]
        base_dur = base["duration"]
        base_coords = base["geometry"]["coordinates"]

        raw_routes = [
            # Corridor A: Primary Highway (Balanced / Standard)
            base,
            # Corridor B: Expressway Bypass (Slightly longer distance, faster speed)
            {
                "distance": base_dist * 1.06,
                "duration": base_dur * 0.88,
                "geometry": {"coordinates": base_coords},
            },
            # Corridor C: Direct State Highway (Shorter distance, slower speed, less fuel)
            {
                "distance": base_dist * 0.94,
                "duration": base_dur * 1.12,
                "geometry": {"coordinates": base_coords},
            },
        ]

    evaluated = []
    for idx, r in enumerate(raw_routes):
        dist_km = round(r["distance"] / 1000.0, 2)
        base_mins = round(max(5.0, r["duration"] / 60.0), 1)
        multiplier, congestion = evaluate_traffic_multiplier(dep_hour, idx)
        traffic_mins = round(base_mins * multiplier, 1)
        fuel_liters = round(dist_km * DIESEL_LITERS_PER_KM, 1)
        score = compute_optimization_score(dist_km, traffic_mins, fuel_liters, payload.optimize_for)
        coords = r["geometry"]["coordinates"]
        waypoints = [[pt[1], pt[0]] for pt in coords]

        evaluated.append({
            "label": f"Corridor {chr(65 + idx)} ({'Primary Highway' if idx == 0 else 'Alternate Bypass'})",
            "distance_km": dist_km,
            "base_duration_mins": base_mins,
            "traffic_adjusted_mins": traffic_mins,
            "congestion_level": congestion,
            "estimated_fuel_liters": fuel_liters,
            "optimization_score": score,
            "waypoints": waypoints,
        })

    best_idx = min(range(len(evaluated)), key=lambda i: evaluated[i]["optimization_score"])
    best = evaluated[best_idx]

    candidates_response = [
        RouteCandidate(
            label=item["label"],
            distance_km=item["distance_km"],
            base_duration_mins=item["base_duration_mins"],
            traffic_adjusted_mins=item["traffic_adjusted_mins"],
            congestion_level=item["congestion_level"],
            estimated_fuel_liters=item["estimated_fuel_liters"],
            optimization_score=item["optimization_score"],
            is_selected=(i == best_idx),
        )
        for i, item in enumerate(evaluated)
    ]

    existing_route = db.query(Route).filter(Route.shipment_id == shipment.id).first()
    if existing_route:
        existing_route.start_lat = orig_lat
        existing_route.start_lng = orig_lng
        existing_route.end_lat = dest_lat
        existing_route.end_lng = dest_lng
        existing_route.waypoints = best["waypoints"]
        existing_route.total_distance_km = best["distance_km"]
        existing_route.estimated_time_mins = best["traffic_adjusted_mins"]
        db.commit()
        db.refresh(existing_route)
        route_obj = existing_route
    else:
        route_obj = Route(
            shipment_id=shipment.id,
            start_lat=orig_lat,
            start_lng=orig_lng,
            end_lat=dest_lat,
            end_lng=dest_lng,
            waypoints=best["waypoints"],
            total_distance_km=best["distance_km"],
            estimated_time_mins=best["traffic_adjusted_mins"],
        )
        db.add(route_obj)
        db.commit()
        db.refresh(route_obj)

    delay_mins = round(max(0.0, best["traffic_adjusted_mins"] - best["base_duration_mins"]), 1)

    return RouteResponse(
        id=route_obj.id,
        shipment_id=route_obj.shipment_id,
        start_lat=route_obj.start_lat,
        start_lng=route_obj.start_lng,
        end_lat=route_obj.end_lat,
        end_lng=route_obj.end_lng,
        waypoints=route_obj.waypoints,
        total_distance_km=best["distance_km"],
        estimated_time_mins=best["traffic_adjusted_mins"],
        traffic_condition=best["congestion_level"],
        traffic_delay_mins=delay_mins,
        estimated_fuel_liters=best["estimated_fuel_liters"],
        optimization_mode=payload.optimize_for,
        alternatives=candidates_response,
        current_lat=orig_lat,
        current_lng=orig_lng,
        progress_percent=0.0,
    )


@router.get("/{shipment_id}", response_model=RouteResponse)
def get_shipment_route(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_all_roles),
):
    route_obj = db.query(Route).filter(Route.shipment_id == shipment_id).first()
    if not route_obj:
        raise HTTPException(status_code=404, detail="Route not generated for this shipment yet")

    dist_km = route_obj.total_distance_km or 0.0
    est_mins = route_obj.estimated_time_mins or 0.0

    return RouteResponse(
        id=route_obj.id,
        shipment_id=route_obj.shipment_id,
        start_lat=route_obj.start_lat,
        start_lng=route_obj.start_lng,
        end_lat=route_obj.end_lat,
        end_lng=route_obj.end_lng,
        waypoints=route_obj.waypoints,
        total_distance_km=dist_km,
        estimated_time_mins=est_mins,
        traffic_condition="Moderate",
        traffic_delay_mins=0.0,
        estimated_fuel_liters=round(dist_km * DIESEL_LITERS_PER_KM, 1),
        optimization_mode="balanced",
        alternatives=[],
        current_lat=route_obj.start_lat,
        current_lng=route_obj.start_lng,
        progress_percent=0.0,
    )