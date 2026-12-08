"""Scikit-learn RandomForestRegressor Crowd & Footfall Prediction Engine."""

import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.model_selection import train_test_split
from database.india_data import get_all_states, get_place_by_id, get_state_by_id


class CrowdPredictor:
    """Predicts tourist crowd index (0-100%) across states, places, months, and hours."""

    def __init__(self):
        self.model = RandomForestRegressor(n_estimators=90, max_depth=10, random_state=42)
        self.metrics = {}
        self._train_model()

    def _build_training_data(self):
        """Generate structured seasonal-temporal tourism samples anchored to state baselines."""
        rng = np.random.default_rng(42)
        states = get_all_states()
        X, y = [], []
        for st in states:
            best_months = set(st["best_months"])
            for p in st["places"]:
                base = p["crowd_baseline"]
                rating = p["rating"]
                for month in range(1, 13):
                    is_peak_season = 1.0 if month in best_months else 0.0
                    for is_weekend in (0, 1):
                        for hour in (7, 10, 13, 16, 19):
                            # Morning/late afternoon peaks, mid-day lull or weekend surge
                            hour_curve = {7: 0.58, 10: 0.92, 13: 0.78, 16: 0.95, 19: 0.68}[hour]
                            season_mult = 1.15 if is_peak_season else 0.74
                            weekend_mult = 1.18 if is_weekend else 0.93
                            noise = rng.normal(0, 0.025)
                            score = np.clip(base * hour_curve * season_mult * weekend_mult + noise, 0.08, 0.99)
                            X.append([base, rating, month, is_peak_season, is_weekend, hour])
                            y.append(score * 100.0)
        return np.array(X, dtype=float), np.array(y, dtype=float)

    def _train_model(self):
        X, y = self._build_training_data()
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
        self.model.fit(X_train, y_train)
        preds = self.model.predict(X_test)
        self.metrics = {
            "algorithm": "RandomForestRegressor (90 trees, depth 10)",
            "training_samples": int(len(X_train)),
            "test_samples": int(len(X_test)),
            "r2_score": round(float(r2_score(y_test, preds)), 4),
            "mae_percent": round(float(mean_absolute_error(y_test, preds)), 2),
            "features": [
                "destination_baseline",
                "rating",
                "month",
                "is_peak_season",
                "is_weekend",
                "hour_of_day",
            ],
        }

    def predict(self, place_id: str, month: int = 12, is_weekend: int = 0, hour: int = 10) -> dict:
        """Predict crowd density % and hourly curve for a destination."""
        place = get_place_by_id(place_id)
        if not place:
            raise ValueError(f"Unknown place_id: {place_id}")
        state = get_state_by_id(place["state_id"])
        is_peak = 1.0 if month in state["best_months"] else 0.0
        features = np.array([[place["crowd_baseline"], place["rating"], month, is_peak, is_weekend, hour]])
        crowd_pct = float(np.clip(self.model.predict(features)[0], 5.0, 99.0))

        if crowd_pct >= 75:
            level = "High"
            advice = "Arrive before 07:30 AM or book priority passes in advance."
        elif crowd_pct >= 48:
            level = "Moderate"
            advice = "Pleasant visitor flow; late morning or sunset slots work well."
        else:
            level = "Low / Serene"
            advice = "Quiet off-peak window—ideal for photography and unhurried exploration."

        hourly = []
        for h in range(6, 21, 2):
            row = np.array([[place["crowd_baseline"], place["rating"], month, is_peak, is_weekend, h]])
            val = round(float(np.clip(self.model.predict(row)[0], 5.0, 99.0)), 1)
            hourly.append({"hour": f"{h:02d}:00", "crowd_pct": val})

        best_hour = min(hourly, key=lambda x: x["crowd_pct"])
        return {
            "place_id": place_id,
            "place_name": place["name"],
            "state_name": state["display_name"],
            "month": month,
            "is_weekend": bool(is_weekend),
            "hour": hour,
            "crowd_pct": round(crowd_pct, 1),
            "level": level,
            "advice": advice,
            "optimal_window": best_hour["hour"],
            "hourly_forecast": hourly,
            "model_metrics": self.metrics,
        }


_PREDICTOR_SINGLETON = None


def get_predictor() -> CrowdPredictor:
    """Lazy singleton accessor for the trained ML predictor."""
    global _PREDICTOR_SINGLETON
    if _PREDICTOR_SINGLETON is None:
        _PREDICTOR_SINGLETON = CrowdPredictor()
    return _PREDICTOR_SINGLETON
