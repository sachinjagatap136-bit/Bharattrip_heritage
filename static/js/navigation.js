/**
 * BharatTrip Pan-India Click-to-Navigate Location & Direction Engine
 * - Real-time Geolocation API (navigator.geolocation.getCurrentPosition)
 * - Exact Haversine Distance (r = 6371 km) & Multi-Modal ETA
 * - Universal Google Maps Directions Deep-Link
 * - Great-Circle Route Canvas Visualizer + Live Map Embed
 */

(function (global) {
  "use strict";

  const EARTH_RADIUS_KM = 6371.0;

  const MODE_META = {
    driving: { label: "Car / Cab", speed: 48.0, factor: 1.24, gmaps: "driving", costPerKm: 8.5 },
    two_wheeler: { label: "Two-Wheeler", speed: 42.0, factor: 1.22, gmaps: "driving", costPerKm: 2.8 },
    cycling: { label: "Cycling", speed: 16.0, factor: 1.18, gmaps: "bicycling", costPerKm: 0.0 },
    walking: { label: "Walking", speed: 4.8, factor: 1.15, gmaps: "walking", costPerKm: 0.0 },
    transit: { label: "Transit", speed: 58.0, factor: 1.20, gmaps: "transit", costPerKm: 1.8 },
  };

  function toRad(deg) {
    return (deg * Math.PI) / 180.0;
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    const phi1 = toRad(lat1);
    const phi2 = toRad(lat2);
    const dPhi = toRad(lat2 - lat1);
    const dLam = toRad(lng2 - lng1);
    const a =
      Math.sin(dPhi / 2) ** 2 +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLam / 2) ** 2;
    return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
  }

  function formatDuration(minutes) {
    const mins = Math.max(1, Math.round(minutes));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m} min`;
    if (h >= 24) {
      const d = Math.floor(h / 24);
      return `${d}d ${h % 24}h ${m}m`;
    }
    return `${h}h ${m}m`;
  }

  function buildGoogleMapsUrl(originLat, originLng, destLat, destLng, travelMode) {
    const cfg = MODE_META[travelMode] || MODE_META.driving;
    return (
      `https://www.google.com/maps/dir/?api=1` +
      `&origin=${originLat.toFixed(6)},${originLng.toFixed(6)}` +
      `&destination=${destLat.toFixed(6)},${destLng.toFixed(6)}` +
      `&travelmode=${cfg.gmaps}&dir_action=navigate`
    );
  }

  const NavEngine = {
    origin: {
      name: "AITM Belagavi",
      lat: 15.8336,
      lng: 74.4774,
      isLiveGps: false,
      accuracyM: null,
      address: "AITM Campus, Belagavi, Karnataka",
      city: "Belagavi",
      district: "Belagavi",
      state: "Karnataka",
      stateId: "karnataka",
    },
    watchId: null,
    activePlace: null,
    activeMode: "driving",

    init(onOriginChange) {
      this.onOriginChange = onOriginChange || (() => {});
      this.bindDom();
      this.syncOriginUi();
      // Attempt silent real-time geolocation detection on startup if permitted
      this.detectLiveGps(true);
    },

    bindDom() {
      const closeBtn = document.getElementById("closeDrawerBtn");
      const backdrop = document.getElementById("drawerBackdrop");
      const detectBtn = document.getElementById("detectGpsBtn");
      const watchBtn = document.getElementById("watchGpsBtn");
      const hubSelect = document.getElementById("originHubSelect");
      const applyManualBtn = document.getElementById("applyManualOriginBtn");
      const copyBtn = document.getElementById("copyCoordsBtn");
      const tabVector = document.getElementById("tabVectorRoute");
      const tabEmbed = document.getElementById("tabMapEmbed");

      closeBtn?.addEventListener("click", () => this.closeDrawer());
      backdrop?.addEventListener("click", () => this.closeDrawer());
      detectBtn?.addEventListener("click", () => this.detectLiveGps(false));
      watchBtn?.addEventListener("click", () => this.toggleLiveWatch());

      hubSelect?.addEventListener("change", (e) => {
        if (e.target.value === "live") {
          this.detectLiveGps(false);
          return;
        }
        this.stopLiveWatch();
        const [latStr, lngStr] = e.target.value.split(",");
        const label = e.target.options[e.target.selectedIndex].text.split("(")[0].trim();
        this.setOrigin(parseFloat(latStr), parseFloat(lngStr), label, false, null, e.target.options[e.target.selectedIndex].text);
        this.resolveOriginLabel(parseFloat(latStr), parseFloat(lngStr), false);
      });

      applyManualBtn?.addEventListener("click", () => {
        this.stopLiveWatch();
        const lat = parseFloat(document.getElementById("manualOriginLat").value);
        const lng = parseFloat(document.getElementById("manualOriginLng").value);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
          global.BharatToast?.("Enter valid latitude (-90..90) and longitude (-180..180)");
          return;
        }
        this.setOrigin(lat, lng, "Custom Origin", false, null, `Custom (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
        this.resolveOriginLabel(lat, lng, false);
      });

      document.querySelectorAll(".mode-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.activeMode = btn.dataset.mode;
          document.querySelectorAll(".mode-btn").forEach((b) => b.classList.toggle("active", b === btn));
          this.recalculate();
        });
      });

      copyBtn?.addEventListener("click", () => {
        if (!this.activePlace) return;
        const txt = `${this.activePlace.lat.toFixed(6)}, ${this.activePlace.lng.toFixed(6)}`;
        navigator.clipboard?.writeText(txt).then(() => {
          global.BharatToast?.(`Copied WGS-84: ${txt}`);
        }).catch(() => {
          global.BharatToast?.(`Coordinates: ${txt}`);
        });
      });

      tabVector?.addEventListener("click", () => {
        tabVector.classList.add("active");
        tabEmbed.classList.remove("active");
        document.getElementById("routeCanvas").classList.remove("hidden");
        document.getElementById("gmapsEmbedFrame").classList.add("hidden");
      });

      tabEmbed?.addEventListener("click", () => {
        tabEmbed.classList.add("active");
        tabVector.classList.remove("active");
        document.getElementById("routeCanvas").classList.add("hidden");
        const frame = document.getElementById("gmapsEmbedFrame");
        frame.classList.remove("hidden");
        if (this.activePlace) {
          frame.src = `https://maps.google.com/maps?saddr=${this.origin.lat},${this.origin.lng}&daddr=${this.activePlace.lat},${this.activePlace.lng}&output=embed`;
        }
      });

      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") this.closeDrawer();
      });
    },

    setOrigin(lat, lng, name, isLiveGps, accuracyM = null, address = "") {
      this.origin = {
        lat,
        lng,
        name,
        isLiveGps: Boolean(isLiveGps),
        accuracyM,
        address: address || name,
      };
      this.syncOriginUi();
      this.onOriginChange(this.origin);
      if (this.activePlace) {
        this.recalculate();
      }
    },

    syncOriginUi() {
      const gpsLabel = document.getElementById("gpsCityLabel");
      const latInput = document.getElementById("manualOriginLat");
      const lngInput = document.getElementById("manualOriginLng");
      const hubSelect = document.getElementById("originHubSelect");
      const details = document.getElementById("liveLocationDetails");
      const watchBtn = document.getElementById("watchGpsBtn");

      if (gpsLabel) {
        gpsLabel.textContent = this.origin.isLiveGps
          ? `${this.origin.name} · Live GPS`
          : this.origin.name;
      }
      if (latInput) latInput.value = this.origin.lat.toFixed(4);
      if (lngInput) lngInput.value = this.origin.lng.toFixed(4);
      if (hubSelect && this.origin.isLiveGps) {
        hubSelect.value = "live";
      }
      if (details) {
        const accTxt = this.origin.accuracyM ? ` (±${Math.round(this.origin.accuracyM)}m)` : "";
        const modeTxt = this.origin.isLiveGps ? "Live GPS" : "Selected Hub";
        details.textContent = `${modeTxt}: ${this.origin.address || this.origin.name}${accTxt}`;
      }
      if (watchBtn) {
        watchBtn.classList.toggle("active", this.watchId !== null);
        watchBtn.textContent = this.watchId !== null ? "Live Watching ●" : "Watch Live";
      }
    },

    async resolveOriginLabel(lat, lng, isLiveGps) {
      try {
        const res = await fetch(`/api/navigate/reverse-geocode?lat=${lat}&lng=${lng}`);
        if (res.ok) {
          const geo = await res.json();
          if (Math.abs(this.origin.lat - lat) < 0.001 && Math.abs(this.origin.lng - lng) < 0.001) {
            this.origin.name = geo.city || geo.label || (isLiveGps ? "Live GPS" : this.origin.name);
            this.origin.address = geo.display_name || geo.label;
            this.origin.city = geo.city || "";
            this.origin.district = geo.district || "";
            this.origin.state = geo.state || "";
            this.origin.stateId = geo.state_id || "";
            this.syncOriginUi();
            this.onOriginChange(this.origin);
          }
        }
      } catch (_) {
        // Keep coordinates label
      }
    },

    detectLiveGps(silent) {
      if (!navigator.geolocation) {
        if (!silent) global.BharatToast?.("Geolocation unavailable in browser; using selected city hub.");
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude, accuracy } = pos.coords;
          this.setOrigin(latitude, longitude, "Live GPS", true, accuracy, `Detecting city (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`);
          this.resolveOriginLabel(latitude, longitude, true);
          if (!silent) global.BharatToast?.("Live GPS location detected!");
        },
        () => {
          const hubSelect = document.getElementById("originHubSelect");
          if (hubSelect && hubSelect.value === "live" && hubSelect.options.length > 1) {
            hubSelect.selectedIndex = 1;
          }
          if (!silent) global.BharatToast?.("GPS permission declined; using selected origin hub.");
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
      );
    },

    toggleLiveWatch() {
      if (this.watchId !== null) {
        this.stopLiveWatch();
        global.BharatToast?.("Stopped continuous live location tracking.");
        return;
      }
      if (!navigator.geolocation) {
        global.BharatToast?.("Geolocation unavailable in this browser.");
        return;
      }
      this.watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const { latitude, longitude, accuracy } = pos.coords;
          this.setOrigin(latitude, longitude, this.origin.name === "AITM Belagavi" ? "Live GPS" : this.origin.name, true, accuracy, this.origin.address);
          this.resolveOriginLabel(latitude, longitude, true);
        },
        () => {
          this.stopLiveWatch();
          global.BharatToast?.("Unable to watch live GPS location.");
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
      );
      this.syncOriginUi();
      global.BharatToast?.("Live movement tracking enabled!");
    },

    stopLiveWatch() {
      if (this.watchId !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(this.watchId);
      }
      this.watchId = null;
      this.syncOriginUi();
    },

    openPlace(place, stateName) {
      if (!place) return;
      this.activePlace = {
        ...place,
        state_name: place.state_name || stateName || "",
      };

      document.getElementById("drawerStateBadge").textContent =
        `${(this.activePlace.state_name || "INDIA").toUpperCase()} · ${this.activePlace.category.toUpperCase()}`;
      document.getElementById("drawerPlaceTitle").textContent = this.activePlace.name;
      document.getElementById("drawerAddress").textContent = this.activePlace.address;
      document.getElementById("drawerDestCoords").textContent =
        `${this.activePlace.lat.toFixed(4)}, ${this.activePlace.lng.toFixed(4)}`;
      document.getElementById("drawerTimings").textContent =
        `${this.activePlace.timings} (${this.activePlace.best_season})`;
      document.getElementById("drawerEntryFee").textContent =
        `${this.activePlace.entry_fee_inr === 0 ? "Free Entry" : "₹" + this.activePlace.entry_fee_inr} · ★ ${this.activePlace.rating}`;
      document.getElementById("drawerPlaceDesc").textContent = this.activePlace.description;

      // Reset preview to vector canvas first
      document.getElementById("tabVectorRoute").classList.add("active");
      document.getElementById("tabMapEmbed").classList.remove("active");
      document.getElementById("routeCanvas").classList.remove("hidden");
      document.getElementById("gmapsEmbedFrame").classList.add("hidden");

      document.getElementById("drawerBackdrop").classList.remove("hidden");
      document.getElementById("navDrawer").classList.remove("hidden");

      global.BharatSyncBookmarkBtn?.(this.activePlace.id);
      this.recalculate();
    },

    closeDrawer() {
      document.getElementById("drawerBackdrop")?.classList.add("hidden");
      document.getElementById("navDrawer")?.classList.add("hidden");
    },

    async recalculate() {
      if (!this.activePlace) return;
      const p = this.activePlace;
      const straightKm = haversineKm(this.origin.lat, this.origin.lng, p.lat, p.lng);
      const cfg = MODE_META[this.activeMode] || MODE_META.driving;
      const roadKm = straightKm * cfg.factor;
      const etaMin = (roadKm / cfg.speed) * 60;
      const costInr = Math.round(roadKm * cfg.costPerKm);
      const gmapsUrl = buildGoogleMapsUrl(this.origin.lat, this.origin.lng, p.lat, p.lng, this.activeMode);

      this.renderRouteSummary(straightKm, roadKm, formatDuration(etaMin), costInr, gmapsUrl);
      this.drawRouteCanvas(straightKm, roadKm);

      // Sync with backend Haversine & Telemetry API
      try {
        const res = await fetch("/api/navigate/route", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            origin_lat: this.origin.lat,
            origin_lng: this.origin.lng,
            place_id: p.id,
            travel_mode: this.activeMode,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const sel = data.selected;
          this.renderRouteSummary(data.haversine_km, sel.road_km, sel.eta_text, sel.est_cost_inr, sel.gmaps_url);
        }
      } catch (_) {
        // Client-side Haversine already rendered
      }
    },

    renderRouteSummary(haversine, roadKm, etaText, costInr, gmapsUrl) {
      document.getElementById("drawerHaversine").textContent = `${haversine.toFixed(1)} km`;
      document.getElementById("routeRoadKm").textContent = `${roadKm.toFixed(1)} km`;
      document.getElementById("routeEta").textContent = etaText;
      document.getElementById("routeCost").textContent = costInr === 0 ? "Free" : `₹${costInr.toLocaleString("en-IN")}`;
      document.getElementById("startTurnByTurnBtn").href = gmapsUrl;
    },

    drawRouteCanvas(straightKm, roadKm) {
      const canvas = document.getElementById("routeCanvas");
      if (!canvas || !this.activePlace) return;
      const ctx = canvas.getContext("2d");
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Background grid
      ctx.fillStyle = "#081224";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(255,255,255,0.06)";
      ctx.lineWidth = 1;
      for (let x = 24; x < w; x += 32) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let y = 24; y < h; y += 32) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }

      // Compute relative projection on canvas
      const lat1 = this.origin.lat;
      const lng1 = this.origin.lng;
      const lat2 = this.activePlace.lat;
      const lng2 = this.activePlace.lng;
      const pad = 54;
      const dLng = lng2 - lng1;
      const dLat = lat2 - lat1;
      const span = Math.max(0.01, Math.hypot(dLng, dLat));
      const ux = dLng / span;
      const uy = -dLat / span;

      const cx = w / 2;
      const cy = h / 2 + 4;
      const halfLen = Math.min(w - pad * 2, 240) * 0.42;
      const ox = cx - ux * halfLen;
      const oy = cy - uy * (halfLen * 0.44);
      const dx = cx + ux * halfLen;
      const dy = cy + uy * (halfLen * 0.44);

      // Curved great-circle arc (bend horizontally when vertical, or upward otherwise)
      const isMostlyVertical = Math.abs(dx - ox) < 60;
      const mx = (ox + dx) / 2 + (isMostlyVertical ? 48 : 0);
      const my = (oy + dy) / 2 - (isMostlyVertical ? 6 : 30);
      const grad = ctx.createLinearGradient(ox, oy, dx, dy);
      grad.addColorStop(0, "#ff9933");
      grad.addColorStop(1, "#2dd4bf");

      ctx.strokeStyle = grad;
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.quadraticCurveTo(mx, my, dx, dy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Origin node
      ctx.fillStyle = "#ff9933";
      ctx.beginPath(); ctx.arc(ox, oy, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "600 11px Plus Jakarta Sans, sans-serif";
      const oLabelY = oy <= dy ? Math.max(14, oy - 12) : Math.min(h - 10, oy + 18);
      ctx.fillText(this.origin.name.slice(0, 18), Math.max(10, ox - 28), oLabelY);

      // Destination node
      ctx.fillStyle = "#2dd4bf";
      ctx.beginPath(); ctx.arc(dx, dy, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffffff";
      const dLabelY = dy >= oy ? Math.min(h - 10, dy + 18) : Math.max(14, dy - 12);
      ctx.fillText(this.activePlace.name.slice(0, 22), Math.min(w - 135, Math.max(10, dx - 44)), dLabelY);

      // Distance badge pinned cleanly in top-left HUD corner
      ctx.fillStyle = "rgba(15, 29, 52, 0.92)";
      ctx.fillRect(10, 10, 152, 22);
      ctx.strokeStyle = "rgba(45, 212, 191, 0.5)";
      ctx.strokeRect(10, 10, 152, 22);
      ctx.fillStyle = "#99f6e4";
      ctx.font = "700 10px Plus Jakarta Sans, sans-serif";
      ctx.fillText(`d = ${straightKm.toFixed(1)} km · ~${roadKm.toFixed(1)} km`, 18, 25);
    },
  };

  global.BharatNav = NavEngine;
  global.BharatHaversineKm = haversineKm;
})(window);
