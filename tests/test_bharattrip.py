"""Automated verification suite for BharatTrip Pan-India Tourism Platform."""

import unittest
import app as bharattrip_app
from database.india_data import get_all_places, get_all_states
from services.navigation import build_google_maps_deeplink, haversine_km


class BharatTripTestSuite(unittest.TestCase):
    """Verify 36-State dataset, Haversine math, ML model, and Flask REST APIs."""

    @classmethod
    def setUpClass(cls):
        bharattrip_app.app.config["TESTING"] = True
        cls.client = bharattrip_app.app.test_client()

    def test_36_states_and_180_places_integrity(self):
        states = get_all_states()
        places = get_all_places()
        self.assertEqual(len(states), 36, "Expected exactly 28 States + 8 Union Territories")
        self.assertEqual(sum(1 for s in states if s["type"] == "State"), 28)
        self.assertEqual(sum(1 for s in states if s["type"] == "Union Territory"), 8)
        self.assertEqual(len(places), 180, "Expected 5 flagship places per State/UT (180 total)")

        seen_ids = set()
        for p in places:
            self.assertNotIn(p["id"], seen_ids)
            seen_ids.add(p["id"])
            self.assertTrue(6.0 <= p["lat"] <= 37.5, f"Latitude out of India bounds for {p['id']}")
            self.assertTrue(68.0 <= p["lng"] <= 97.5, f"Longitude out of India bounds for {p['id']}")
            self.assertTrue(len(p["address"]) > 8)

    def test_haversine_distance_and_google_maps_deeplink(self):
        # Belagavi AITM (15.8336, 74.4774) to Taj Mahal (27.1751, 78.0421) ~ 1312 km
        dist = haversine_km(15.8336, 74.4774, 27.1751, 78.0421)
        self.assertTrue(1280 < dist < 1350, f"Unexpected Haversine distance: {dist}")
        self.assertAlmostEqual(haversine_km(10.0, 76.0, 10.0, 76.0), 0.0, places=5)

        url = build_google_maps_deeplink(15.8336, 74.4774, 10.0889, 77.0595, "driving")
        self.assertIn("https://www.google.com/maps/dir/?api=1", url)
        self.assertIn("origin=15.833600,74.477400", url)
        self.assertIn("destination=10.088900,77.059500", url)
        self.assertIn("travelmode=driving", url)
        self.assertIn("dir_action=navigate", url)

    def test_homepage_and_health_endpoints(self):
        res = self.client.get("/")
        self.assertEqual(res.status_code, 200)
        html = res.data.decode("utf-8")
        self.assertIn("BharatTrip", html)
        self.assertIn("KERALA", html)
        self.assertIn("EXPLORE INDIA", html)

        health = self.client.get("/api/health").get_json()
        self.assertEqual(health["states_count"], 36)
        self.assertEqual(health["places_count"], 180)

    def test_navigation_route_api(self):
        res = self.client.post(
            "/api/navigate/route",
            json={
                "origin_lat": 15.8336,
                "origin_lng": 74.4774,
                "place_id": "ker-munnar",
                "travel_mode": "two_wheeler",
            },
        )
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["active_mode"], "two_wheeler")
        self.assertGreater(data["haversine_km"], 500)
        self.assertIn("driving", data["modes"])
        self.assertIn("walking", data["modes"])
        self.assertIn("transit", data["modes"])
        self.assertIn("dir_action=navigate", data["selected"]["gmaps_url"])

    def test_reverse_geocode_and_nearby_api(self):
        geo = self.client.get("/api/navigate/reverse-geocode?lat=15.8336&lng=74.4774").get_json()
        self.assertIn("city", geo)
        self.assertIn("label", geo)

        nearby = self.client.get("/api/navigate/nearby?lat=15.8336&lng=74.4774&limit=5").get_json()
        self.assertEqual(len(nearby["places"]), 5)
        distances = [p["distance_km"] for p in nearby["places"]]
        self.assertEqual(distances, sorted(distances))
        self.assertEqual(nearby["places"][0]["id"], "kar-gokak")

    def test_ai_discover_nearby_top5_across_states_and_cycling(self):
        # 1. Karnataka (Belagavi) with state_only scope
        ka = self.client.get("/api/discover/nearby-top5?lat=15.8336&lng=74.4774&scope=state_only&travel_mode=cycling").get_json()
        self.assertEqual(ka["detected_state"]["id"], "karnataka")
        self.assertEqual(len(ka["recommendations"]), 5)
        self.assertTrue(all(r["state_id"] == "karnataka" for r in ka["recommendations"]))
        self.assertEqual([r["rank"] for r in ka["recommendations"]], [1, 2, 3, 4, 5])
        top1 = ka["recommendations"][0]
        self.assertIn("popularity_pct", top1["popularity"])
        self.assertIn("annual_visitors", top1["popularity"])
        self.assertIn("travelmode=bicycling", top1["route"]["cycling"]["gmaps_url"])

        # 2. Maharashtra (Mumbai)
        mh = self.client.get("/api/discover/nearby-top5?lat=19.0760&lng=72.8777&scope=state_only").get_json()
        self.assertEqual(mh["detected_state"]["id"], "maharashtra")
        self.assertTrue(all(r["state_id"] == "maharashtra" for r in mh["recommendations"]))

        # 3. Kerala (Kochi)
        kl = self.client.get("/api/discover/nearby-top5?lat=9.9312&lng=76.2673&scope=state_only").get_json()
        self.assertEqual(kl["detected_state"]["id"], "kerala")
        self.assertTrue(all(r["state_id"] == "kerala" for r in kl["recommendations"]))

    def test_ml_crowd_and_itinerary_and_bookmarks(self):
        crowd = self.client.get("/api/ml/crowd?place_id=up-taj&month=12&weekend=1&hour=10").get_json()
        self.assertGreaterEqual(crowd["crowd_pct"], 50.0)
        self.assertEqual(len(crowd["hourly_forecast"]), 8)
        self.assertGreater(crowd["model_metrics"]["r2_score"], 0.90)

        itin = self.client.post(
            "/api/itinerary/generate",
            json={"state_id": "karnataka", "days": 3, "budget_tier": "standard", "interest": "heritage"},
        ).get_json()
        self.assertEqual(len(itin["day_plans"]), 3)
        self.assertGreater(itin["budget_breakdown"]["total_estimated_inr"], 0)

        guide = self.client.post(
            "/api/ai/cultural-guide",
            json={"state_id": "rajasthan", "question": "What food should I try?"},
        ).get_json()
        self.assertIn("Dal Baati", guide["answer"])

        bm1 = self.client.post("/api/bookmarks/toggle", json={"place_id": "lad-pangong"}).get_json()
        self.assertIn("bookmarked", bm1)
        bm2 = self.client.post("/api/bookmarks/toggle", json={"place_id": "lad-pangong"}).get_json()
        self.assertNotEqual(bm1["bookmarked"], bm2["bookmarked"])

        analytics = self.client.get("/api/analytics").get_json()
        self.assertEqual(analytics["academic"]["group_number"], "Group No. 22")
        self.assertEqual(len(analytics["top_footfall_states"]), 10)


if __name__ == "__main__":
    unittest.main(verbosity=2)
