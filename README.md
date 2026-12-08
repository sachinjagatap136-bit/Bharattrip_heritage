# BharatTrip — Discover India, Experience Its Culture

Full-Stack AI Smart Tourism, Cultural Discovery, and Real-Time Pan-India Click-to-Navigate Platform.

## Academic Attribution
- **Group:** Group No. 22
- **Team Members:**
  - Sachin J (`2AG24CS094`)
  - Prashant Bhairanatti (`2AG24CS080`)
  - Shashank Patil (`2AG24CS110`)
  - Prajwal K (`2AG24CS078`)
- **Project Guide:** Prof. Shubangi
- **Institution:** Suresh Angadi Education Foundation's Angadi Institute of Technology and Management (AITM), Savagaon Road, Belagavi – 590 009 (Approved by AICTE, Affiliated to VTU Belagavi, Accredited by NAAC & NBA).

## Key Capabilities
1. **Cinematic Full-Viewport Hero (`100vw × 100vh`)**: Translucent glass nav, left vertical step rail (`EXPLORE INDIA`), giant condensed state typography with ghosted watermark, frosted `Explore →` CTA, and overlapping 3-card vertical carousel with bookmarking and `01 —— 36` counter.
2. **Pan-India Click-to-Navigate Engine**: Real-time Geolocation API (`navigator.geolocation.getCurrentPosition`) + Indian City Hub fallback, exact Haversine distance (`r = 6371 km`), multi-modal ETA (`Car/Cab`, `Two-Wheeler`, `Walking`, `Transit`), Great-Circle Canvas visualizer, and universal Google Maps Directions deep-link.
3. **36 States & Union Territories (180 Flagship Places)**: All 28 States and 8 UTs with WGS-84 coordinates, verified street addresses, timings, entry fees, and official tourism footfall context.
4. **AI Top-5 Discovery + 7 Smart Features**: Route-optimized Itinerary Planner, `scikit-learn` RandomForest Crowd Predictor, Cultural AI Guide (optional Gemini API + built-in cultural knowledge engine + Web Speech readout), INR Budget Estimator, Weather & Season Advisor, Safety/SOS Helplines, and SQLite-persisted Trip Board.

## Running Locally
```powershell
python app.py
```
Then open `http://127.0.0.1:5055` in your browser.
