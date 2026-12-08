"""BharatTrip Full-Stack Flask Application & Pan-India Smart Tourism API."""

import os
from flask import Flask, jsonify, render_template, request
from config import ACADEMIC_INFO, SECRET_KEY
from database.db import (
    get_navigation_stats,
    init_db,
    list_bookmarks,
    log_navigation,
    save_itinerary,
    toggle_bookmark,
)
from database.india_data import (
    get_all_places,
    get_all_states,
    get_place_by_id,
    get_state_by_id,
)
from services.ai_concierge import ask_cultural_guide, generate_smart_itinerary
from services.art_generator import generate_all_assets
from services.discovery import discover_nearby_top5
from services.ml_predictor import get_predictor
from services.navigation import (
    INDIA_ORIGIN_HUBS,
    compute_route_metrics,
    find_nearby_places,
    reverse_geocode_location,
)

app = Flask(__name__)
app.config["SECRET_KEY"] = SECRET_KEY


def bootstrap():
    """Initialize SQLite schema, scenic backdrop assets, and ML crowd predictor."""
    init_db()
    generate_all_assets(os.path.join(app.root_path, "static"))
    get_predictor()


@app.route("/")
def index():
    """Render main cinematic BharatTrip single-page platform."""
    states = get_all_states()
    return render_template(
        "index.html",
        academic=ACADEMIC_INFO,
        states=states,
        origin_hubs=INDIA_ORIGIN_HUBS,
    )


@app.route("/api/health")
def health():
    """Health check endpoint."""
    return jsonify({
        "status": "ok",
        "states_count": len(get_all_states()),
        "places_count": len(get_all_places()),
    })


@app.route("/api/states")
def api_states():
    """Return all 36 States and Union Territories."""
    return jsonify({"count": len(get_all_states()), "states": get_all_states()})


@app.route("/api/states/<state_id>")
def api_state_detail(state_id):
    """Return a single State/UT and its Top-5 flagship places."""
    st = get_state_by_id(state_id)
    if not st:
        return jsonify({"error": "State or Union Territory not found"}), 404
    return jsonify(st)


@app.route("/api/places")
def api_places():
    """Search or list all 180 Pan-India tourist places."""
    q = (request.args.get("q") or "").strip().lower()
    state_filter = (request.args.get("state_id") or "").strip().lower()
    places = get_all_places()
    if state_filter:
        places = [p for p in places if p["state_id"] == state_filter]
    if q:
        places = [
            p for p in places
            if q in p["name"].lower()
            or q in p["city"].lower()
            or q in p["state_name"].lower()
            or q in p["category"].lower()
        ]
    return jsonify({"count": len(places), "places": places})


@app.route("/api/navigate/route", methods=["POST"])
def api_navigate_route():
    """Compute Haversine distance, multi-modal ETA, and Google Maps directions deep-link."""
    data = request.get_json(silent=True) or {}
    place_id = data.get("place_id")
    place = get_place_by_id(place_id) if place_id else None

    try:
        origin_lat = float(data.get("origin_lat", ACADEMIC_INFO["default_origin"]["lat"]))
        origin_lng = float(data.get("origin_lng", ACADEMIC_INFO["default_origin"]["lng"]))
        dest_lat = float(place["lat"] if place else data["dest_lat"])
        dest_lng = float(place["lng"] if place else data["dest_lng"])
    except (KeyError, TypeError, ValueError):
        return jsonify({"error": "Valid origin and destination coordinates or place_id required"}), 400

    travel_mode = data.get("travel_mode", "driving")
    route = compute_route_metrics(origin_lat, origin_lng, dest_lat, dest_lng, travel_mode)

    if place:
        log_navigation(
            origin_lat,
            origin_lng,
            place["id"],
            route["active_mode"],
            route["selected"]["road_km"],
            route["selected"]["eta_minutes"],
        )
        route["place"] = place

    return jsonify(route)


@app.route("/api/navigate/reverse-geocode")
def api_reverse_geocode():
    """Resolve live WGS-84 coordinates into a readable city/state label."""
    try:
        lat = float(request.args["lat"])
        lng = float(request.args["lng"])
    except (KeyError, ValueError):
        return jsonify({"error": "Valid lat and lng query parameters required"}), 400
    return jsonify(reverse_geocode_location(lat, lng))


@app.route("/api/navigate/nearby")
def api_nearby_places():
    """Return nearest flagship tourist places sorted by Haversine distance from live coords."""
    try:
        lat = float(request.args.get("lat", ACADEMIC_INFO["default_origin"]["lat"]))
        lng = float(request.args.get("lng", ACADEMIC_INFO["default_origin"]["lng"]))
        limit = int(request.args.get("limit", 8))
    except ValueError:
        return jsonify({"error": "Invalid numeric parameter"}), 400
    return jsonify({
        "origin": {"lat": round(lat, 6), "lng": round(lng, 6)},
        "places": find_nearby_places(lat, lng, limit=limit),
    })


@app.route("/api/discover/nearby-top5")
def api_discover_nearby_top5():
    """AI-powered Top 5 nearby tourist discovery ranked by proximity, footfall, and popularity."""
    try:
        lat = float(request.args.get("lat", ACADEMIC_INFO["default_origin"]["lat"]))
        lng = float(request.args.get("lng", ACADEMIC_INFO["default_origin"]["lng"]))
    except ValueError:
        return jsonify({"error": "Valid lat and lng required"}), 400

    scope = request.args.get("scope", "smart")
    if scope not in ("smart", "state_only"):
        scope = "smart"
    travel_mode = request.args.get("travel_mode", "driving")
    override_state = (request.args.get("state_id") or "").strip() or None

    return jsonify(
        discover_nearby_top5(
            lat=lat,
            lng=lng,
            scope=scope,
            travel_mode=travel_mode,
            override_state_id=override_state,
        )
    )


@app.route("/api/ml/crowd")
def api_ml_crowd():
    """Return ML RandomForest crowd prediction for a destination."""
    place_id = request.args.get("place_id", "ker-munnar")
    try:
        month = max(1, min(12, int(request.args.get("month", 12))))
        is_weekend = 1 if str(request.args.get("weekend", "0")).lower() in ("1", "true", "yes") else 0
        hour = max(6, min(20, int(request.args.get("hour", 10))))
    except ValueError:
        return jsonify({"error": "Invalid numeric parameter"}), 400

    try:
        result = get_predictor().predict(place_id, month=month, is_weekend=is_weekend, hour=hour)
        return jsonify(result)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 404


@app.route("/api/itinerary/generate", methods=["POST"])
def api_itinerary_generate():
    """Generate an AI route-optimized itinerary + INR budget breakdown."""
    data = request.get_json(silent=True) or {}
    state_id = data.get("state_id", "kerala")
    days = int(data.get("days", 3))
    budget_tier = data.get("budget_tier", "standard")
    interest = data.get("interest", "balanced")
    origin_lat = float(data.get("origin_lat", ACADEMIC_INFO["default_origin"]["lat"]))
    origin_lng = float(data.get("origin_lng", ACADEMIC_INFO["default_origin"]["lng"]))
    persist = bool(data.get("save", False))

    try:
        plan = generate_smart_itinerary(
            state_id=state_id,
            days=days,
            budget_tier=budget_tier,
            interest=interest,
            origin_lat=origin_lat,
            origin_lng=origin_lng,
        )
        if persist:
            plan["saved_id"] = save_itinerary(state_id, days, budget_tier, interest, plan)
        return jsonify(plan)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 404


@app.route("/api/ai/cultural-guide", methods=["POST"])
def api_cultural_guide():
    """Answer cultural, food, etiquette, and safety questions for any State/UT."""
    data = request.get_json(silent=True) or {}
    state_id = data.get("state_id", "kerala")
    question = data.get("question", "")
    try:
        return jsonify(ask_cultural_guide(state_id, question))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 404


@app.route("/api/bookmarks", methods=["GET"])
def api_bookmarks():
    """List saved place bookmarks."""
    return jsonify({"bookmarks": list_bookmarks()})


@app.route("/api/bookmarks/toggle", methods=["POST"])
def api_bookmark_toggle():
    """Toggle a tourist place bookmark in SQLite."""
    data = request.get_json(silent=True) or {}
    place_id = data.get("place_id")
    place = get_place_by_id(place_id) if place_id else None
    if not place:
        return jsonify({"error": "Invalid place_id"}), 404
    res = toggle_bookmark(place["id"], place["state_id"], place["name"])
    res["bookmarks"] = list_bookmarks()
    return jsonify(res)


@app.route("/api/analytics")
def api_analytics():
    """Return Pan-India tourism analytics, ML metrics, and academic attribution."""
    states = get_all_states()
    top_footfall = sorted(states, key=lambda s: s["footfall_million"], reverse=True)[:10]
    regions = {}
    for st in states:
        reg = st["region"]
        regions[reg] = regions.get(reg, 0) + 1

    return jsonify({
        "academic": ACADEMIC_INFO,
        "dataset_summary": {
            "total_states_uts": len(states),
            "states_count": sum(1 for s in states if s["type"] == "State"),
            "ut_count": sum(1 for s in states if s["type"] == "Union Territory"),
            "total_places": len(get_all_places()),
            "regions_distribution": regions,
        },
        "top_footfall_states": [
            {
                "id": s["id"],
                "name": s["display_name"],
                "footfall_million": s["footfall_million"],
                "foreign_footfall_lakhs": s["foreign_footfall_lakhs"],
            }
            for s in top_footfall
        ],
        "ml_model": get_predictor().metrics,
        "telemetry": get_navigation_stats(),
    })


bootstrap()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5055, debug=False)
