"""SQLite persistence layer for BharatTrip bookmarks, itineraries, and telemetry."""

import json
import sqlite3
from datetime import datetime, timezone
from config import DB_PATH


def get_connection():
    """Return a SQLite connection with row dictionary access."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """Initialize SQLite tables for bookmarks, saved itineraries, and navigation logs."""
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS bookmarks (
                place_id TEXT PRIMARY KEY,
                state_id TEXT NOT NULL,
                place_name TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS saved_itineraries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                state_id TEXT NOT NULL,
                days INTEGER NOT NULL,
                budget_tier TEXT NOT NULL,
                interest TEXT NOT NULL,
                plan_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS navigation_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                origin_lat REAL NOT NULL,
                origin_lng REAL NOT NULL,
                place_id TEXT NOT NULL,
                travel_mode TEXT NOT NULL,
                distance_km REAL NOT NULL,
                eta_minutes REAL NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.commit()
    finally:
        conn.close()


def list_bookmarks():
    """Return all bookmarked place IDs and metadata."""
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT place_id, state_id, place_name, created_at FROM bookmarks ORDER BY created_at DESC"
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def toggle_bookmark(place_id: str, state_id: str, place_name: str) -> dict:
    """Add or remove a place bookmark and return current state."""
    conn = get_connection()
    try:
        existing = conn.execute(
            "SELECT place_id FROM bookmarks WHERE place_id = ?", (place_id,)
        ).fetchone()
        if existing:
            conn.execute("DELETE FROM bookmarks WHERE place_id = ?", (place_id,))
            conn.commit()
            return {"place_id": place_id, "bookmarked": False}
        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            "INSERT INTO bookmarks (place_id, state_id, place_name, created_at) VALUES (?, ?, ?, ?)",
            (place_id, state_id, place_name, now),
        )
        conn.commit()
        return {"place_id": place_id, "bookmarked": True}
    finally:
        conn.close()


def save_itinerary(state_id: str, days: int, budget_tier: str, interest: str, plan: dict) -> int:
    """Persist a generated smart itinerary."""
    conn = get_connection()
    try:
        now = datetime.now(timezone.utc).isoformat()
        cur = conn.execute(
            """
            INSERT INTO saved_itineraries (state_id, days, budget_tier, interest, plan_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (state_id, days, budget_tier, interest, json.dumps(plan), now),
        )
        conn.commit()
        return cur.lastrowid
    finally:
        conn.close()


def log_navigation(origin_lat: float, origin_lng: float, place_id: str, travel_mode: str, distance_km: float, eta_minutes: float):
    """Record a Click-to-Navigate route lookup for analytics."""
    conn = get_connection()
    try:
        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            INSERT INTO navigation_logs (origin_lat, origin_lng, place_id, travel_mode, distance_km, eta_minutes, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (origin_lat, origin_lng, place_id, travel_mode, distance_km, eta_minutes, now),
        )
        conn.commit()
    finally:
        conn.close()


def get_navigation_stats():
    """Return aggregate navigation telemetry."""
    conn = get_connection()
    try:
        total = conn.execute("SELECT COUNT(*) AS cnt FROM navigation_logs").fetchone()["cnt"]
        bm_count = conn.execute("SELECT COUNT(*) AS cnt FROM bookmarks").fetchone()["cnt"]
        itin_count = conn.execute("SELECT COUNT(*) AS cnt FROM saved_itineraries").fetchone()["cnt"]
        return {
            "total_routes_computed": total,
            "bookmarked_places": bm_count,
            "saved_itineraries": itin_count,
        }
    finally:
        conn.close()
