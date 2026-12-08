"""Pan-India Click-to-Navigate Haversine Distance, ETA & Google Maps Deep-Link Engine."""

import json
import math
import urllib.request
from typing import Dict, Any, List
from database.india_data import get_all_places, get_all_states

EARTH_RADIUS_KM = 6371.0

# Average effective speeds (km/h) & road-tortuosity multipliers for India
TRAVEL_MODES = {
    "driving": {"label": "Car / Cab", "speed_kmh": 48.0, "road_factor": 1.24, "gmaps_mode": "driving", "cost_per_km_inr": 8.5},
    "two_wheeler": {"label": "Two-Wheeler", "speed_kmh": 42.0, "road_factor": 1.22, "gmaps_mode": "driving", "cost_per_km_inr": 2.8},
    "cycling": {"label": "Cycling", "speed_kmh": 16.0, "road_factor": 1.18, "gmaps_mode": "bicycling", "cost_per_km_inr": 0.0},
    "walking": {"label": "Walking", "speed_kmh": 4.8, "road_factor": 1.15, "gmaps_mode": "walking", "cost_per_km_inr": 0.0},
    "transit": {"label": "Rail / Transit", "speed_kmh": 58.0, "road_factor": 1.20, "gmaps_mode": "transit", "cost_per_km_inr": 1.8},
}

INDIA_ORIGIN_HUBS = [
    {"id": "belagavi", "name": "Belagavi (AITM Campus)", "lat": 15.8336, "lng": 74.4774},
    {"id": "bengaluru", "name": "Bengaluru Central", "lat": 12.9716, "lng": 77.5946},
    {"id": "delhi", "name": "New Delhi (Connaught Place)", "lat": 28.6315, "lng": 77.2167},
    {"id": "mumbai", "name": "Mumbai (CSMT Hub)", "lat": 18.9398, "lng": 72.8355},
    {"id": "hyderabad", "name": "Hyderabad Central", "lat": 17.3850, "lng": 78.4867},
    {"id": "chennai", "name": "Chennai Central", "lat": 13.0827, "lng": 80.2707},
    {"id": "kolkata", "name": "Kolkata (Esplanade)", "lat": 22.5646, "lng": 88.3520},
    {"id": "jaipur", "name": "Jaipur City Centre", "lat": 26.9124, "lng": 75.7873},
    {"id": "kochi", "name": "Kochi (Ernakulam)", "lat": 9.9312, "lng": 76.2673},
    {"id": "guwahati", "name": "Guwahati Hub", "lat": 26.1445, "lng": 91.7362},
]


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute exact great-circle distance in km using the Haversine formula (r = 6371 km)."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)

    a = math.sin(d_phi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    a = min(1.0, max(0.0, a))
    return 2.0 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def format_duration(minutes: float) -> str:
    """Format duration in minutes into readable hrs/mins."""
    mins = max(1, round(minutes))
    hours, rem = divmod(mins, 60)
    if hours == 0:
        return f"{rem} min"
    if hours >= 24:
        days, rem_h = divmod(hours, 24)
        return f"{days}d {rem_h}h {rem}m"
    return f"{hours}h {rem}m"


def build_google_maps_deeplink(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    travel_mode: str = "driving",
) -> str:
    """Generate the universal Google Maps turn-by-turn directions deep-link."""
    mode_cfg = TRAVEL_MODES.get(travel_mode, TRAVEL_MODES["driving"])
    gmaps_mode = mode_cfg["gmaps_mode"]
    return (
        f"https://www.google.com/maps/dir/?api=1"
        f"&origin={origin_lat:.6f},{origin_lng:.6f}"
        f"&destination={dest_lat:.6f},{dest_lng:.6f}"
        f"&travelmode={gmaps_mode}&dir_action=navigate"
    )


def compute_route_metrics(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    active_mode: str = "driving",
) -> Dict[str, Any]:
    """Compute straight-line Haversine distance, road estimate, and all 4 mode ETAs."""
    straight_km = haversine_km(origin_lat, origin_lng, dest_lat, dest_lng)
    bearing_deg = compute_bearing(origin_lat, origin_lng, dest_lat, dest_lng)

    modes_summary = {}
    for mode_key, cfg in TRAVEL_MODES.items():
        road_km = straight_km * cfg["road_factor"]
        eta_min = (road_km / cfg["speed_kmh"]) * 60.0 if cfg["speed_kmh"] > 0 else 0.0
        est_cost = round(road_km * cfg["cost_per_km_inr"])
        modes_summary[mode_key] = {
            "mode": mode_key,
            "label": cfg["label"],
            "straight_km": round(straight_km, 2),
            "road_km": round(road_km, 2),
            "eta_minutes": round(eta_min, 1),
            "eta_text": format_duration(eta_min),
            "est_cost_inr": est_cost,
            "gmaps_url": build_google_maps_deeplink(origin_lat, origin_lng, dest_lat, dest_lng, mode_key),
        }

    selected = modes_summary.get(active_mode, modes_summary["driving"])
    return {
        "origin": {"lat": round(origin_lat, 6), "lng": round(origin_lng, 6)},
        "destination": {"lat": round(dest_lat, 6), "lng": round(dest_lng, 6)},
        "haversine_km": round(straight_km, 2),
        "bearing_deg": round(bearing_deg, 1),
        "active_mode": active_mode if active_mode in modes_summary else "driving",
        "selected": selected,
        "modes": modes_summary,
    }


def compute_bearing(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Calculate initial compass bearing in degrees from origin to destination."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_lambda = math.radians(lng2 - lng1)
    x = math.sin(d_lambda) * math.cos(phi2)
    y = math.cos(phi1) * math.sin(phi2) - math.sin(phi1) * math.cos(phi2) * math.cos(d_lambda)
    return (math.degrees(math.atan2(x, y)) + 360.0) % 360.0


def match_indian_state(state_name: str):
    """Match a state/UT name string to one of our 36 Indian States & UTs."""
    if not state_name:
        return None
    norm = state_name.strip().lower().replace("&", "and")
    aliases = {
        "nct of delhi": "delhi",
        "new delhi": "delhi",
        "delhi": "delhi",
        "jammu and kashmir": "jammu-and-kashmir",
        "jammu & kashmir": "jammu-and-kashmir",
        "andaman and nicobar islands": "andaman-nicobar",
        "andaman & nicobar": "andaman-nicobar",
        "dadra and nagar haveli and daman and diu": "dadra-nagar-haveli-daman-diu",
        "pondicherry": "puducherry",
        "orissa": "odisha",
    }
    if norm in aliases:
        target_id = aliases[norm]
        for st in get_all_states():
            if st["id"] == target_id:
                return st
    for st in get_all_states():
        st_norm = st["display_name"].lower().replace("&", "and")
        if norm == st_norm or norm in st_norm or st_norm in norm:
            return st
    return None


def reverse_geocode_location(lat: float, lng: float) -> Dict[str, Any]:
    """Resolve live WGS-84 coordinates to city, district, state, and matched state_id.

    Uses OpenStreetMap Nominatim when network is available, with deterministic
    nearest-hub / nearest-destination Haversine fallback across all 36 States & UTs.
    """
    try:
        url = (
            f"https://nominatim.openstreetmap.org/reverse?format=jsonv2"
            f"&lat={lat:.6f}&lon={lng:.6f}&zoom=12&addressdetails=1"
        )
        req = urllib.request.Request(
            url,
            headers={"User-Agent": "BharatTrip-SmartTourism-AITM/1.0"},
        )
        with urllib.request.urlopen(req, timeout=2.5) as resp:
            if resp.status == 200:
                payload = json.loads(resp.read().decode("utf-8"))
                addr = payload.get("address", {})
                locality = (
                    addr.get("city")
                    or addr.get("town")
                    or addr.get("village")
                    or addr.get("suburb")
                    or addr.get("municipality")
                )
                district = (
                    addr.get("state_district")
                    or addr.get("county")
                    or locality
                    or ""
                )
                state = addr.get("state") or ""
                matched_st = match_indian_state(state)
                if not matched_st and locality:
                    matched_st = match_indian_state(locality)
                state_display = matched_st["display_name"] if matched_st else state
                state_id = matched_st["id"] if matched_st else ""
                city_clean = locality or district or state_display or "Live Location"
                label = f"{city_clean}, {state_display}".strip(", ") if city_clean != state_display else city_clean
                return {
                    "lat": round(lat, 6),
                    "lng": round(lng, 6),
                    "city": city_clean,
                    "district": district or city_clean,
                    "state": state_display,
                    "state_id": state_id,
                    "label": label,
                    "display_name": payload.get("display_name", label),
                    "source": "Nominatim Live Reverse-Geocode",
                }
    except Exception:
        pass

    # Deterministic Haversine nearest-reference fallback across all 36 States & 180 places
    candidates = []
    for st in get_all_states():
        candidates.append((haversine_km(lat, lng, st["lat"], st["lng"]), st["capital"], st["capital"], st["display_name"], st["id"]))
        for pl in st["places"]:
            candidates.append((haversine_km(lat, lng, pl["lat"], pl["lng"]), pl["city"], pl["city"], st["display_name"], st["id"]))

    dist_km, near_city, near_dist, near_state, near_state_id = min(candidates, key=lambda x: x[0])
    label = f"{near_city}, {near_state}"
    return {
        "lat": round(lat, 6),
        "lng": round(lng, 6),
        "city": near_city,
        "district": near_dist,
        "state": near_state,
        "state_id": near_state_id,
        "label": label,
        "display_name": f"Near {label} (~{dist_km:.1f} km)",
        "source": "BharatTrip 36-State Haversine Resolver",
    }


def find_nearby_places(lat: float, lng: float, limit: int = 8) -> List[Dict[str, Any]]:
    """Return nearest Indian tourist attractions sorted by live Haversine distance."""
    results = []
    for p in get_all_places():
        dist = haversine_km(lat, lng, p["lat"], p["lng"])
        item = dict(p)
        item["distance_km"] = round(dist, 2)
        results.append(item)
    results.sort(key=lambda x: x["distance_km"])
    return results[: max(1, min(20, limit))]

