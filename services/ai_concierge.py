"""AI Smart Itinerary Planner, Cultural Guide & Budget/Weather/Safety Advisor."""

import os
from config import GEMINI_API_KEY
from database.india_data import get_state_by_id
from services.navigation import haversine_km


WEATHER_PROFILES = {
    "backwaters": {"temp_c": "24°C – 32°C", "aqi": "38 (Good)", "climate": "Tropical Coastal", "pack": ["Light cottons", "Rain poncho (Jun-Sep)", "Polarized sunglasses", "Mosquito repellent"]},
    "tea_hills": {"temp_c": "12°C – 23°C", "aqi": "26 (Good)", "climate": "Misty Montane", "pack": ["Light fleece jacket", "Grip walking shoes", "Rain shell", "Camera dry bag"]},
    "heritage_stone": {"temp_c": "18°C – 33°C", "aqi": "54 (Satisfactory)", "climate": "Semi-Arid Deccan", "pack": ["Breathable linen", "Sun hat & SPF 50", "Refillable water flask", "Comfortable sneakers"]},
    "palace": {"temp_c": "16°C – 31°C", "aqi": "68 (Moderate)", "climate": "Sub-Tropical Plains", "pack": ["Smart casuals", "Sunscreen", "Power bank", "Light shawl for evenings"]},
    "desert_palace": {"temp_c": "11°C – 34°C", "aqi": "62 (Moderate)", "climate": "Arid Desert", "pack": ["Cotton daywear", "Warm evening layer (Nov-Feb)", "UV sunglasses", "Lip balm & hydrator"]},
    "himalaya_lake": {"temp_c": "-4°C – 16°C", "aqi": "18 (Pristine)", "climate": "Trans-Himalayan Alpine", "pack": ["Thermal base layers", "Down puffer jacket", "UV400 glacier glasses", "Altitude hydration & Diamox consult"]},
    "himalaya_pine": {"temp_c": "4°C – 21°C", "aqi": "22 (Good)", "climate": "Temperate Himalayan", "pack": ["Layered woolens", "Trekking boots", "Windproof shell", "Warm gloves"]},
    "monastery": {"temp_c": "6°C – 22°C", "aqi": "24 (Good)", "climate": "Highland Heritage", "pack": ["Modest shoulder-covering attire", "Slip-on shoes", "Warm scarf", "Flashlight"]},
    "taj_heritage": {"temp_c": "14°C – 33°C", "aqi": "88 (Moderate)", "climate": "Indo-Gangetic Plains", "pack": ["Early morning layer", "Sun protection", "Shoe covers (provided)", "Minimal bag (strict security)"]},
    "river_ghat": {"temp_c": "15°C – 32°C", "aqi": "74 (Moderate)", "climate": "Riverine Plains", "pack": ["Modest attire", "Quick-dry sandals", "Light scarf", "Reusable bottle"]},
    "coastal_beach": {"temp_c": "23°C – 32°C", "aqi": "34 (Good)", "climate": "Tropical Littoral", "pack": ["Reef-safe SPF 50", "Breathable shorts", "Flip-flops", "Waterproof phone pouch"]},
    "coastal_heritage": {"temp_c": "24°C – 32°C", "aqi": "40 (Good)", "climate": "Maritime Heritage", "pack": ["Linen shirts", "Walking sandals", "Hat", "Sunscreen"]},
    "waterfall": {"temp_c": "17°C – 27°C", "aqi": "24 (Good)", "climate": "Monsoon Rainforest", "pack": ["Waterproof trekking shoes", "Dry-fit clothes", "Microfiber towel", "Leech socks (monsoon)"]},
    "temple": {"temp_c": "20°C – 33°C", "aqi": "52 (Satisfactory)", "climate": "Tropical Heritage", "pack": ["Traditional/modest dress", "Easy slip-on footwear", "Cotton socks for hot stone", "Water bottle"]},
    "wildlife": {"temp_c": "14°C – 30°C", "aqi": "28 (Good)", "climate": "Savanna & Sal Forest", "pack": ["Earth-toned clothing", "Binoculars", "Early-morning fleece", "Dust scarf"]},
    "island_lagoon": {"temp_c": "25°C – 31°C", "aqi": "16 (Pristine)", "climate": "Equatorial Coral Atoll", "pack": ["Rash guard & snorkel mask", "Reef-safe sunscreen", "Permit printout", "Light cottons"]},
}


def generate_smart_itinerary(
    state_id: str,
    days: int = 3,
    budget_tier: str = "standard",
    interest: str = "balanced",
    origin_lat: float = 15.8336,
    origin_lng: float = 74.4774,
) -> dict:
    """Build an optimized multi-day itinerary + budget breakdown across a State's Top-5."""
    state = get_state_by_id(state_id)
    if not state:
        raise ValueError(f"Unknown state_id: {state_id}")

    days = max(1, min(7, int(days)))
    tier = budget_tier if budget_tier in ("budget", "standard", "luxury") else "standard"
    places = list(state["places"])

    # Score places by interest preference
    def score_place(p):
        cat = (p["category"] + " " + p["description"]).lower()
        bonus = 0.0
        if interest == "heritage" and any(k in cat for k in ("unesco", "temple", "fort", "palace", "heritage", "monastery")):
            bonus = 1.5
        elif interest == "nature" and any(k in cat for k in ("lake", "waterfall", "valley", "beach", "wildlife", "park", "island", "hills")):
            bonus = 1.5
        elif interest == "spiritual" and any(k in cat for k in ("temple", "shrine", "monastery", "sacred", "pilgrimage", "ghat")):
            bonus = 1.5
        elif interest == "adventure" and any(k in cat for k in ("trek", "ski", "pass", "gorge", "safari", "scuba", "rafting")):
            bonus = 1.5
        return p["rating"] + bonus

    ranked = sorted(places, key=score_place, reverse=True)

    # Order stops greedily from nearest to origin to minimize backtracking
    ordered = []
    curr_lat, curr_lng = origin_lat, origin_lng
    remaining = list(ranked)
    while remaining:
        nxt = min(remaining, key=lambda x: haversine_km(curr_lat, curr_lng, x["lat"], x["lng"]))
        ordered.append(nxt)
        curr_lat, curr_lng = nxt["lat"], nxt["lng"]
        remaining.remove(nxt)

    # Distribute across requested days
    day_plans = []
    for d in range(days):
        day_plans.append({"day": d + 1, "title": f"Day {d + 1} · {state['display_name']} Discovery", "stops": []})

    for idx, p in enumerate(ordered):
        day_idx = min(days - 1, (idx * days) // len(ordered))
        slot = "Morning (08:30 AM)" if len(day_plans[day_idx]["stops"]) == 0 else "Afternoon (02:30 PM)"
        day_plans[day_idx]["stops"].append({
            "place_id": p["id"],
            "name": p["name"],
            "city": p["city"],
            "slot": slot,
            "lat": p["lat"],
            "lng": p["lng"],
            "avg_visit_hours": p["avg_visit_hours"],
            "entry_fee_inr": p["entry_fee_inr"],
            "category": p["category"],
        })

    # If user picked more days than 5 places, enrich extra days with culinary & cultural immersion
    for d_plan in day_plans:
        if not d_plan["stops"]:
            d_plan["stops"].append({
                "place_id": ordered[0]["id"],
                "name": f"{state['capital']} Heritage & Craft Walk",
                "city": state["capital"],
                "slot": "Full Day Cultural Immersion",
                "lat": state["lat"],
                "lng": state["lng"],
                "avg_visit_hours": 4.0,
                "entry_fee_inr": 0,
                "category": "Local Culture & Cuisine",
            })

    daily_rate = state["avg_daily_budget_inr"][tier]
    entry_sum = sum(p["entry_fee_inr"] for p in ordered)
    stay_cost = round(daily_rate * days * 0.45)
    food_cost = round(daily_rate * days * 0.25)
    local_transit_cost = round(daily_rate * days * 0.25)
    misc_cost = round(daily_rate * days * 0.05) + entry_sum
    total_inr = stay_cost + food_cost + local_transit_cost + misc_cost

    weather = WEATHER_PROFILES.get(state["theme"], WEATHER_PROFILES["heritage_stone"])

    return {
        "state_id": state_id,
        "state_name": state["display_name"],
        "days": days,
        "budget_tier": tier,
        "interest": interest,
        "day_plans": day_plans,
        "budget_breakdown": {
            "currency": "INR",
            "stay_inr": stay_cost,
            "food_inr": food_cost,
            "local_transport_inr": local_transit_cost,
            "tickets_and_misc_inr": misc_cost,
            "total_estimated_inr": total_inr,
            "daily_avg_inr": round(total_inr / days),
        },
        "weather_advisor": weather,
        "cultural_tip": state["culture"],
        "cuisine_highlights": state["cuisine"],
        "greeting": state["greeting"],
        "ai_engine": "BharatTrip Route-Optimized Planner" + (" + Gemini" if GEMINI_API_KEY else ""),
    }


def ask_cultural_guide(state_id: str, question: str) -> dict:
    """Answer cultural, food, etiquette, and travel questions (uses Gemini if configured, else rich deterministic guide)."""
    state = get_state_by_id(state_id)
    if not state:
        raise ValueError(f"Unknown state_id: {state_id}")

    q = (question or "").strip()
    if GEMINI_API_KEY and q:
        try:
            from google import genai
            client = genai.Client(api_key=GEMINI_API_KEY)
            prompt = (
                f"You are BharatTrip Cultural AI Guide for {state['display_name']}, India. "
                f"Give a concise, accurate, helpful 3-4 sentence answer for a traveller asking: {q}"
            )
            resp = client.models.generate_content(model="gemini-2.5-flash", contents=prompt)
            if resp and getattr(resp, "text", None):
                return {
                    "state_id": state_id,
                    "answer": resp.text.strip(),
                    "source": "Gemini AI Concierge",
                    "greeting": state["greeting"],
                }
        except Exception:
            pass

    q_lower = q.lower()
    weather = WEATHER_PROFILES.get(state["theme"], WEATHER_PROFILES["heritage_stone"])
    if any(w in q_lower for w in ("food", "eat", "dish", "cuisine", "restaurant")):
        answer = (
            f"In {state['display_name']}, don't miss {', '.join(state['cuisine'])}. "
            f"Greet local hosts with '{state['greeting']}' in {state['language']}—warm hospitality is central to local dining."
        )
    elif any(w in q_lower for w in ("weather", "season", "pack", "month", "when", "rain", "cold")):
        months_map = {1:"Jan",2:"Feb",3:"Mar",4:"Apr",5:"May",6:"Jun",7:"Jul",8:"Aug",9:"Sep",10:"Oct",11:"Nov",12:"Dec"}
        best_str = ", ".join(months_map[m] for m in state["best_months"])
        answer = (
            f"The ideal months to visit {state['display_name']} are {best_str} ({weather['climate']}, {weather['temp_c']}, AQI {weather['aqi']}). "
            f"Essential packing: {', '.join(weather['pack'])}."
        )
    elif any(w in q_lower for w in ("safe", "emergency", "police", "helpline", "permit")):
        answer = (
            f"Emergency response across {state['display_name']} is unified under 112, with dedicated tourism assistance at {state['emergency_helpline']}. "
            f"Carry government photo ID for heritage monuments and check local permits where applicable (e.g., border/atoll zones)."
        )
    elif any(w in q_lower for w in ("culture", "festival", "dance", "dress", "etiquette")):
        answer = (
            f"{state['display_name']} celebrates {state['culture']} "
            f"When visiting temples or monasteries, dress modestly (covered shoulders/knees) and remove footwear at the threshold."
        )
    else:
        top_names = ", ".join(p["name"] for p in state["places"][:3])
        answer = (
            f"Welcome to {state['display_name']} ({state['greeting']})! Start with {top_names}. "
            f"Cultural highlight: {state['culture']} Must-try flavours: {', '.join(state['cuisine'][:3])}."
        )

    return {
        "state_id": state_id,
        "answer": answer,
        "source": "BharatTrip Cultural Knowledge Engine",
        "greeting": state["greeting"],
        "language": state["language"],
    }
