"""Application configuration and academic metadata for BharatTrip."""

import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def _load_dotenv(env_path: str):
    """Load key=value pairs from .env into os.environ without overriding existing env vars."""
    if not os.path.exists(env_path):
        return
    with open(env_path, "r", encoding="utf-8") as fh:
        for raw_line in fh:
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key:
                os.environ.setdefault(key, val)


_load_dotenv(os.path.join(BASE_DIR, ".env"))

DB_PATH = os.path.join(BASE_DIR, "database", "bharattrip.db")
SECRET_KEY = os.environ.get("BHARATTRIP_SECRET_KEY", "bharattrip-aitm-group22-vtu-2026")
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")

ACADEMIC_INFO = {
    "project_name": "BharatTrip",
    "tagline": "Discover India, Experience Its Culture",
    "group_number": "Group No. 22",
    "team_members": [
        {"name": "Sachin J", "usn": "2AG24CS094", "role": "Full-Stack Architecture & Pan-India Navigation Engine"},
        {"name": "Prashant Bhairanatti", "usn": "2AG24CS080", "role": "ML Crowd Predictor & Analytics Pipeline"},
        {"name": "Shashank Patil", "usn": "2AG24CS110", "role": "Cinematic Hero UI & Interactive Carousel"},
        {"name": "Prajwal K", "usn": "2AG24CS078", "role": "36-State Cultural Dataset & 7 Smart Features"},
    ],
    "guide": "Prof. Shubangi",
    "institution": "Suresh Angadi Education Foundation's Angadi Institute of Technology and Management (AITM)",
    "address": "Savagaon Road, Belagavi – 590 009, Karnataka, India",
    "affiliations": [
        "Approved by AICTE",
        "Affiliated to Visvesvaraya Technological University (VTU), Belagavi",
        "Accredited by NAAC & NBA",
    ],
    "default_origin": {
        "name": "AITM Campus, Belagavi",
        "lat": 15.8336,
        "lng": 74.4774,
    },
}
