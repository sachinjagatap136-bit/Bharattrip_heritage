"""AI-Powered Live Location-Based Tourist Discovery & Popularity Scoring Engine."""

import math
from typing import Any, Dict, List, Optional
from database.india_data import get_all_states, get_state_by_id
from services.navigation import (
    compute_route_metrics,
    haversine_km,
    reverse_geocode_location,
)


def _heritage_significance(place: Dict[str, Any]) -> float:
    """Score historical/heritage significance (0.0 to 1.0) from verified place category & notes."""
    text = f"{place.get('category', '')} {place.get('description', '')}".lower()
    score = 0.45
    if "unesco" in text or "wonder of the world" in text:
        score += 0.45
    elif any(k in text for k in ("jyotirlinga", "char dham", "shakti peetha", "national park", "biosphere", "tiger reserve", "monastery", "palace", "fort", "temple")):
        score += 0.30
    elif any(k in text for k in ("waterfall", "lake", "beach", "valley", "museum", "heritage")):
        score += 0.20
    return min(1.0, score)


def calculate_popularity_breakdown(place: Dict[str, Any], state: Dict[str, Any], max_state_footfall: float) -> Dict[str, Any]:
    """Calculate a transparent 0-100% Popularity Score from real tourism statistics.

    Clearly separates source annual visitor counts from the calculated popularity percentage.
    """
    footfall_m = float(state.get("footfall_million", 1.0))
    footfall_norm = math.log1p(footfall_m) / max(0.001, math.log1p(max_state_footfall))
    demand_norm = min(1.0, max(0.0, float(place.get("crowd_baseline", 0.6))))
    rating_norm = min(1.0, max(0.0, (float(place.get("rating", 4.5)) - 4.0) / 1.0))
    heritage_norm = _heritage_significance(place)

    raw_score = (
        0.35 * footfall_norm
        + 0.35 * demand_norm
        + 0.20 * rating_norm
        + 0.10 * heritage_norm
    )
    popularity_pct = int(round(min(99.0, max(35.0, raw_score * 100.0))))

    return {
        "popularity_pct": popularity_pct,
        "formula_label": "Calculated AI Score (35% State Annual Footfall + 35% Historical Demand + 20% Rating + 10% Heritage)",
        "components": {
            "footfall_index": round(footfall_norm * 100, 1),
            "historical_demand_index": round(demand_norm * 100, 1),
            "rating_index": round(rating_norm * 100, 1),
            "heritage_index": round(heritage_norm * 100, 1),
        },
        "annual_visitors": {
            "state_annual_footfall_million": footfall_m,
            "state_foreign_visitors_lakhs": float(state.get("foreign_footfall_lakhs", 0.0)),
            "display_text": f"{footfall_m:.2f}M / yr ({state['display_name']} Tourism)",
            "record_type": "Official State Annual Tourism Footfall (not per-site estimate)",
        },
    }


def discover_nearby_top5(
    lat: float,
    lng: float,
    scope: str = "smart",
    travel_mode: str = "driving",
    override_state_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Discover and rank the Top 5 tourist places for the user's live GPS location.

    - scope='smart': prioritizes the user's detected state while allowing ultra-close
      neighboring state attractions when geographically closer.
    - scope='state_only': restricts recommendations strictly to the detected state/UT.
    """
    location = reverse_geocode_location(lat, lng)
    detected_state_id = override_state_id or location.get("state_id") or ""
    detected_state = get_state_by_id(detected_state_id) if detected_state_id else None

    all_states = get_all_states()
    max_footfall = max(float(s.get("footfall_million", 1.0)) for s in all_states)

    # If state_id wasn't matched (e.g., border/offshore coords), infer closest state
    if not detected_state:
        detected_state = min(all_states, key=lambda s: haversine_km(lat, lng, s["lat"], s["lng"]))
        detected_state_id = detected_state["id"]
        location["state"] = detected_state["display_name"]
        location["state_id"] = detected_state_id

    candidates: List[Dict[str, Any]] = []
    for st in all_states:
        if scope == "state_only" and st["id"] != detected_state_id:
            continue
        for p in st["places"]:
            dist_km = haversine_km(lat, lng, p["lat"], p["lng"])
            pop = calculate_popularity_breakdown(p, st, max_footfall)
            proximity_score = math.exp(-dist_km / 260.0)
            same_state_bonus = 1.0 if st["id"] == detected_state_id else 0.0

            # Multi-factor AI ranking score (distance + popularity + state relevance)
            if scope == "state_only":
                ai_score = 0.55 * proximity_score + 0.45 * (pop["popularity_pct"] / 100.0)
            else:
                ai_score = (
                    0.48 * proximity_score
                    + 0.34 * (pop["popularity_pct"] / 100.0)
                    + 0.18 * same_state_bonus
                )

            route = compute_route_metrics(lat, lng, p["lat"], p["lng"], travel_mode)
            candidates.append({
                "id": p["id"],
                "name": p["name"],
                "city": p["city"],
                "state_id": st["id"],
                "state_name": st["display_name"],
                "state_type": st["type"],
                "category": p["category"],
                "rating": p["rating"],
                "lat": p["lat"],
                "lng": p["lng"],
                "address": p["address"],
                "timings": p["timings"],
                "entry_fee_inr": p["entry_fee_inr"],
                "best_season": p["best_season"],
                "avg_visit_hours": p["avg_visit_hours"],
                "description": p["description"],
                "theme": p["theme"],
                "image_url": p.get("image_url") or f"/static/images/cards/{p['theme']}.jpg",
                "distance_km": round(dist_km, 2),
                "is_same_state": st["id"] == detected_state_id,
                "ai_rank_score": round(ai_score * 100, 1),
                "popularity": pop,
                "route": {
                    "active_mode": route["active_mode"],
                    "selected": route["selected"],
                    "driving": route["modes"]["driving"],
                    "cycling": route["modes"]["cycling"],
                    "walking": route["modes"]["walking"],
                },
            })

    candidates.sort(key=lambda x: x["ai_rank_score"], reverse=True)
    top5 = candidates[:5]
    for idx, item in enumerate(top5, start=1):
        item["rank"] = idx

    return {
        "location": location,
        "detected_state": {
            "id": detected_state["id"],
            "name": detected_state["display_name"],
            "type": detected_state["type"],
            "capital": detected_state["capital"],
            "footfall_million": detected_state["footfall_million"],
            "foreign_footfall_lakhs": detected_state["foreign_footfall_lakhs"],
        },
        "scope": scope,
        "travel_mode": travel_mode,
        "recommendations": top5,
    }
