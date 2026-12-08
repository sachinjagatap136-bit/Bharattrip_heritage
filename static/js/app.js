/**
 * BharatTrip Frontend Controller
 * - Cinematic Hero & 36-State Overlapping Carousel
 * - Pan-India Search Autocomplete
 * - AI Top-5 Discovery + 7 Smart Features Workspace
 * - Analytics, ML Crowd Evaluation & Group 22 Attribution
 */

(function () {
  "use strict";

  const BOOT = window.__BHARATTRIP_BOOTSTRAP__ || { states: [], originHubs: [], academic: {} };
  const STATES = BOOT.states || [];
  const ALL_PLACES = STATES.flatMap((st) =>
    st.places.map((p) => ({ ...p, state_id: st.id, state_name: st.display_name, state_order: st.order }))
  );

  let activeIdx = 0; // 0..35
  let prevIdx = 1; // Ghosted upcoming state watermark on initial load
  let activeSection = "home"; // home | destinations | features | analytics
  let activeFeatureTab = "itinerary";
  let bookmarkedIds = new Set();

  // =========================================================================
  // Toast & Bookmark Helpers
  // =========================================================================
  function showToast(msg) {
    const el = document.getElementById("toastBanner");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.add("hidden"), 3000);
  }
  window.BharatToast = showToast;

  async function loadBookmarks() {
    try {
      const res = await fetch("/api/bookmarks");
      if (res.ok) {
        const data = await res.json();
        bookmarkedIds = new Set((data.bookmarks || []).map((b) => b.place_id));
      }
    } catch (_) {
      // Fallback gracefully
    }
    renderCarousel();
  }

  async function toggleBookmark(place) {
    try {
      const res = await fetch("/api/bookmarks/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ place_id: place.id }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.bookmarked) {
          bookmarkedIds.add(place.id);
          showToast(`Pinned "${place.name}" to Trip Board`);
        } else {
          bookmarkedIds.delete(place.id);
          showToast(`Removed "${place.name}" from Trip Board`);
        }
        renderCarousel();
        syncDrawerBookmarkBtn(place.id);
        if (activeSection === "features" && activeFeatureTab === "bookmarks") {
          renderFeatureTab("bookmarks");
        }
      }
    } catch (_) {
      showToast("Unable to update bookmark right now.");
    }
  }

  function syncDrawerBookmarkBtn(placeId) {
    const btn = document.getElementById("drawerBookmarkBtn");
    if (!btn) return;
    const saved = bookmarkedIds.has(placeId);
    btn.textContent = saved ? "Pinned on Trip Board ✓" : "Bookmark Place";
    btn.classList.toggle("active", saved);
  }
  window.BharatSyncBookmarkBtn = syncDrawerBookmarkBtn;

  // =========================================================================
  // Section Switching (Home Hero vs Expanded Workspace)
  // =========================================================================
  function switchSection(section) {
    activeSection = section;
    document.querySelectorAll(".nav-link").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.section === section);
    });

    const hero = document.getElementById("homeSection");
    const ws = document.getElementById("workspaceShell");
    const pNearby = document.getElementById("panelNearby");
    const pDest = document.getElementById("panelDestinations");
    const pFeat = document.getElementById("panelFeatures");
    const pAna = document.getElementById("panelAnalytics");

    if (section === "home") {
      hero.classList.remove("hidden");
      ws.classList.add("hidden");
    } else {
      hero.classList.add("hidden");
      ws.classList.remove("hidden");
      pNearby.classList.toggle("hidden", section !== "nearby");
      pDest.classList.toggle("hidden", section !== "destinations");
      pFeat.classList.toggle("hidden", section !== "features");
      pAna.classList.toggle("hidden", section !== "analytics");

      if (section === "nearby") renderNearbyDashboard();
      if (section === "destinations") renderDirectory();
      if (section === "features") renderFeaturesWorkspace();
      if (section === "analytics") renderAnalytics();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  // =========================================================================
  // Hero Canvas, Left Rail & Overlapping 3-Card Carousel
  // =========================================================================
  function renderRailDots() {
    const rail = document.getElementById("railDots");
    if (!rail) return;
    rail.innerHTML = "";
    // Show 12 evenly spaced interactive milestone dots across 36 states (or highlight nearest)
    const step = 3;
    for (let i = 0; i < STATES.length; i += step) {
      const st = STATES[i];
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "rail-dot";
      dot.title = `${String(st.order).padStart(2, "0")} · ${st.display_name}`;
      dot.setAttribute("aria-label", `Jump to ${st.display_name}`);
      const isActiveGroup = activeIdx >= i && activeIdx < i + step;
      if (isActiveGroup) dot.classList.add("active");
      dot.addEventListener("click", () => goToSlide(i));
      rail.appendChild(dot);
    }
  }

  function getHeroImg(st) {
    return st.hero_image || `/static/images/hero/${st.theme}.jpg`;
  }

  function getCardImg(p) {
    return p.image_url || `/static/images/cards/${p.theme}.jpg`;
  }

  function renderHero() {
    if (!STATES.length) return;
    const st = STATES[activeIdx];
    const prevSt = STATES[prevIdx] || STATES[(activeIdx + 1) % STATES.length];

    // Crossfade background
    const bgPrev = document.getElementById("heroBgPrev");
    const bgCurr = document.getElementById("heroBgCurr");
    const newBgUrl = `url('${getHeroImg(st)}')`;
    if (bgCurr.style.backgroundImage !== newBgUrl) {
      bgPrev.style.backgroundImage = bgCurr.style.backgroundImage || newBgUrl;
      bgCurr.classList.remove("active");
      void bgCurr.offsetWidth;
      bgCurr.style.backgroundImage = newBgUrl;
      bgCurr.classList.add("active");
    }

    document.getElementById("heroTypePill").textContent = `${st.type.toUpperCase()} · ${st.region.toUpperCase()}`;
    document.getElementById("heroFootfallPill").textContent = `${st.footfall_million}M Annual Visitors`;
    document.getElementById("heroWatermark").textContent = prevSt.name;
    document.getElementById("heroTitle").textContent = st.name;
    document.getElementById("heroSubtext").textContent = st.summary;

    document.getElementById("counterCurrent").textContent = String(activeIdx + 1).padStart(2, "0");
    document.getElementById("counterTotal").textContent = String(STATES.length).padStart(2, "0");

    renderRailDots();
    renderCarousel();
  }

  function renderCarousel() {
    const track = document.getElementById("carouselTrack");
    if (!track || !STATES.length) return;
    track.innerHTML = "";

    // Display 3 visible overlapping vertical cards:
    // Focal card = active state's flagship place; 2nd & 3rd = upcoming states' flagship places
    const visibleOffsets = [0, 1, 2];
    visibleOffsets.forEach((offset, pos) => {
      const idx = (activeIdx + offset) % STATES.length;
      const st = STATES[idx];
      const focalPlace = st.places[0];
      const isFocal = pos === 0;
      const isSaved = bookmarkedIds.has(focalPlace.id);

      const card = document.createElement("article");
      card.className = `dest-card${isFocal ? " focal" : ""}`;
      card.setAttribute("tabindex", "0");
      card.setAttribute("role", "button");
      card.setAttribute("aria-label", `Navigate to ${focalPlace.name} in ${st.display_name}`);

      card.innerHTML = `
        <img class="dest-card-img" src="${getCardImg(focalPlace)}" alt="${focalPlace.name}, ${st.display_name}" loading="lazy" />
        <div class="dest-card-overlay">
          <div class="dest-card-top">
            <div>
              <div class="dest-card-title">${focalPlace.name}</div>
              <div class="dest-card-state">${st.display_name} · ${focalPlace.city}</div>
              <div class="dest-card-stars" aria-label="Rated ${focalPlace.rating} out of 5">★★★★★ <span style="color:#fff;font-size:0.74rem;">${focalPlace.rating}</span></div>
            </div>
            <button type="button" class="bookmark-btn${isSaved ? " saved" : ""}" aria-label="${isSaved ? "Remove bookmark" : "Bookmark"} ${focalPlace.name}" title="Pin / Bookmark Place">
              <svg viewBox="0 0 24 24" fill="${isSaved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
              </svg>
            </button>
          </div>
          <div class="dest-card-bottom">
            <span>${focalPlace.category}</span>
            <span class="card-nav-hint">Navigate →</span>
          </div>
        </div>
      `;

      // Bookmark button stops propagation so clicking card triggers navigation cleanly
      const bmBtn = card.querySelector(".bookmark-btn");
      bmBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleBookmark(focalPlace);
      });

      const openNav = () => window.BharatNav.openPlace(focalPlace, st.display_name);
      card.addEventListener("click", openNav);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openNav();
        }
      });

      track.appendChild(card);
    });
  }

  function goToSlide(nextIndex) {
    prevIdx = activeIdx;
    activeIdx = (nextIndex + STATES.length) % STATES.length;
    renderHero();
  }

  // =========================================================================
  // 36 States & Union Territories Directory
  // =========================================================================
  function renderDirectory() {
    const grid = document.getElementById("statesDirectoryGrid");
    if (!grid) return;
    const regionFilter = document.getElementById("regionFilterSelect")?.value || "ALL";
    const query = (document.getElementById("dirSearchInput")?.value || "").trim().toLowerCase();

    const filtered = STATES.filter((st) => {
      const regionMatch =
        regionFilter === "ALL" || st.region.toLowerCase().includes(regionFilter.toLowerCase());
      if (!regionMatch) return false;
      if (!query) return true;
      return (
        st.display_name.toLowerCase().includes(query) ||
        st.capital.toLowerCase().includes(query) ||
        st.places.some(
          (p) =>
            p.name.toLowerCase().includes(query) ||
            p.city.toLowerCase().includes(query) ||
            p.category.toLowerCase().includes(query)
        )
      );
    });

    grid.innerHTML = "";
    filtered.forEach((st, i) => {
      const realIdx = STATES.findIndex((x) => x.id === st.id);
      const card = document.createElement("div");
      card.className = "state-dir-card";

      const placesHtml = st.places
        .map(
          (p) => `
          <button type="button" class="mini-place-row" data-place-id="${p.id}">
            <span>${p.name}</span>
            <span class="mini-place-city">${p.city} →</span>
          </button>`
        )
        .join("");

      card.innerHTML = `
        <div class="state-dir-banner" style="background-image:url('${getHeroImg(st)}')">
          <div class="state-dir-top">
            <span>${String(st.order).padStart(2, "0")} · ${st.type}</span>
            <span>${st.region}</span>
          </div>
          <div class="state-dir-name">${st.display_name}</div>
        </div>
        <div class="state-dir-places">
          ${placesHtml}
          <button type="button" class="btn-primary-sm" style="margin-top:6px;width:100%;" data-explore-idx="${realIdx}">
            Open ${st.display_name} Smart Workspace →
          </button>
        </div>
      `;

      card.querySelector(".state-dir-banner").addEventListener("click", () => {
        activeIdx = realIdx;
        switchSection("features");
      });

      card.querySelectorAll(".mini-place-row").forEach((btn) => {
        btn.addEventListener("click", () => {
          const p = st.places.find((x) => x.id === btn.dataset.placeId);
          window.BharatNav.openPlace(p, st.display_name);
        });
      });

      card.querySelector("[data-explore-idx]").addEventListener("click", () => {
        activeIdx = realIdx;
        switchSection("features");
      });

      grid.appendChild(card);
    });
  }

  // =========================================================================
  // AI Top-5 Discovery + 7 Smart Features Workspace
  // =========================================================================
  function populateStateSwitcher() {
    const sel = document.getElementById("wsStateSelect");
    if (!sel) return;
    sel.innerHTML = STATES.map(
      (st, idx) =>
        `<option value="${idx}">${String(st.order).padStart(2, "0")} · ${st.display_name} (${st.type})</option>`
    ).join("");
    sel.value = String(activeIdx);
  }

  function renderFeaturesWorkspace() {
    const st = STATES[activeIdx];
    if (!st) return;
    populateStateSwitcher();

    document.getElementById("wsStateEyebrow").textContent =
      `ACTIVE WORKSPACE · ${st.type.toUpperCase()} #${String(st.order).padStart(2, "0")} · ${st.region.toUpperCase()}`;
    document.getElementById("wsStateTitle").textContent =
      `${st.display_name} — AI Top-5 Discovery & 7 Smart Features`;
    document.getElementById("wsStateCulture").textContent =
      `${st.culture} Signature cuisine: ${st.cuisine.join(", ")}.`;
    document.getElementById("wsStateGreeting").textContent =
      `${st.language}: "${st.greeting}"`;

    // Render Top-5 Places Grid (Every Card Click-to-Navigate)
    const top5Grid = document.getElementById("top5Grid");
    top5Grid.innerHTML = "";
    st.places.forEach((p, idx) => {
      const card = document.createElement("article");
      card.className = "top5-card";
      card.setAttribute("tabindex", "0");
      card.setAttribute("role", "button");
      card.innerHTML = `
        <div class="top5-thumb" style="background-image:url('${getCardImg(p)}')">
          <span class="top5-rank">#${idx + 1} · ★ ${p.rating}</span>
        </div>
        <div class="top5-body">
          <h4>${p.name}</h4>
          <div class="top5-meta">${p.city} · ${p.category}</div>
          <div class="top5-meta">${p.timings}</div>
          <div class="top5-nav-pill">Click for Haversine Route &amp; GPS →</div>
        </div>
      `;
      const open = () => window.BharatNav.openPlace(p, st.display_name);
      card.addEventListener("click", open);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
      top5Grid.appendChild(card);
    });

    renderFeatureTab(activeFeatureTab);
  }

  function renderFeatureTab(tabKey) {
    activeFeatureTab = tabKey;
    document.querySelectorAll(".feature-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.ftab === tabKey);
    });

    const body = document.getElementById("featureTabContent");
    const st = STATES[activeIdx];
    if (!body || !st) return;

    if (tabKey === "itinerary") {
      body.innerHTML = `
        <div class="feature-grid-2">
          <div class="feature-card">
            <h4>1. AI Route-Optimized Itinerary Builder</h4>
            <p class="panel-desc" style="margin-bottom:12px;">Orders ${st.display_name}'s Top-5 attractions using greedy nearest-neighbor Haversine distance from your active origin (${window.BharatNav.origin.name}).</p>
            <div class="form-row">
              <select id="itinDays" class="glass-input">
                <option value="2">2 Days</option>
                <option value="3" selected>3 Days</option>
                <option value="4">4 Days</option>
                <option value="5">5 Days</option>
              </select>
              <select id="itinTier" class="glass-input">
                <option value="budget">Backpacker (Budget)</option>
                <option value="standard" selected>Standard Comfort</option>
                <option value="luxury">Heritage Luxury</option>
              </select>
              <select id="itinInterest" class="glass-input">
                <option value="balanced">Balanced Discovery</option>
                <option value="heritage">Heritage &amp; UNESCO</option>
                <option value="nature">Nature &amp; Scenic</option>
                <option value="spiritual">Spiritual &amp; Temples</option>
                <option value="adventure">Adventure &amp; Treks</option>
              </select>
            </div>
            <div class="form-row">
              <button type="button" id="genItinBtn" class="btn-primary-sm">Generate AI Itinerary</button>
              <button type="button" id="saveItinBtn" class="mini-btn">Generate &amp; Save to DB</button>
            </div>
          </div>
          <div id="itinOutput" class="feature-card">
            <h4>Generated Plan</h4>
            <p class="panel-desc">Click "Generate AI Itinerary" to build your optimized multi-day schedule.</p>
          </div>
        </div>
      `;
      const runItin = async (saveFlag) => {
        const res = await fetch("/api/itinerary/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            state_id: st.id,
            days: parseInt(document.getElementById("itinDays").value, 10),
            budget_tier: document.getElementById("itinTier").value,
            interest: document.getElementById("itinInterest").value,
            origin_lat: window.BharatNav.origin.lat,
            origin_lng: window.BharatNav.origin.lng,
            save: saveFlag,
          }),
        });
        const plan = await res.json();
        const out = document.getElementById("itinOutput");
        out.innerHTML = `
          <h4>${plan.state_name} · ${plan.days}-Day Plan (Est. ₹${plan.budget_breakdown.total_estimated_inr.toLocaleString("en-IN")})</h4>
          <p class="top5-meta" style="margin-bottom:10px;">Engine: ${plan.ai_engine}${plan.saved_id ? " · Saved #" + plan.saved_id : ""}</p>
          ${plan.day_plans
            .map(
              (dp) => `
            <div class="itin-day">
              <strong>${dp.title}</strong>
              ${dp.stops
                .map(
                  (stop) => `
                <div class="itin-stop" data-stop-place="${stop.place_id}">
                  <div>
                    <div style="font-weight:600;font-size:0.86rem;">${stop.name}</div>
                    <div class="top5-meta">${stop.slot} · ${stop.city} (${stop.avg_visit_hours}h)</div>
                  </div>
                  <span class="mini-place-city">Navigate →</span>
                </div>`
                )
                .join("")}
            </div>`
            )
            .join("")}
        `;
        out.querySelectorAll("[data-stop-place]").forEach((row) => {
          row.addEventListener("click", () => {
            const p = ALL_PLACES.find((x) => x.id === row.dataset.stopPlace);
            if (p) window.BharatNav.openPlace(p, st.display_name);
          });
        });
        if (saveFlag) showToast("Itinerary saved to SQLite database!");
      };
      document.getElementById("genItinBtn").addEventListener("click", () => runItin(false));
      document.getElementById("saveItinBtn").addEventListener("click", () => runItin(true));
      runItin(false);
    } else if (tabKey === "crowd") {
      body.innerHTML = `
        <div class="feature-grid-2">
          <div class="feature-card">
            <h4>2. ML RandomForest Crowd &amp; Footfall Predictor</h4>
            <p class="panel-desc" style="margin-bottom:12px;">Trained on seasonal-temporal tourism baselines across 180 Pan-India attractions.</p>
            <div class="form-row">
              <select id="crowdPlaceSelect" class="glass-input">
                ${st.places.map((p) => `<option value="${p.id}">${p.name}</option>`).join("")}
              </select>
              <select id="crowdMonthSelect" class="glass-input">
                ${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"]
                  .map((m, i) => `<option value="${i + 1}" ${i === 11 ? "selected" : ""}>${m}</option>`)
                  .join("")}
              </select>
              <select id="crowdWeekendSelect" class="glass-input">
                <option value="0">Weekday</option>
                <option value="1">Weekend / Holiday</option>
              </select>
            </div>
            <button type="button" id="runCrowdBtn" class="btn-primary-sm">Predict Crowd Curve</button>
          </div>
          <div id="crowdResultCard" class="feature-card">Loading ML prediction...</div>
        </div>
      `;
      const runCrowd = async () => {
        const pid = document.getElementById("crowdPlaceSelect").value;
        const month = document.getElementById("crowdMonthSelect").value;
        const wk = document.getElementById("crowdWeekendSelect").value;
        const res = await fetch(`/api/ml/crowd?place_id=${pid}&month=${month}&weekend=${wk}&hour=10`);
        const d = await res.json();
        const card = document.getElementById("crowdResultCard");
        const maxVal = 100;
        const bars = d.hourly_forecast
          .map((pt, idx) => {
            const h = Math.round((pt.crowd_pct / maxVal) * 90);
            const x = 20 + idx * 52;
            const y = 105 - h;
            const col = pt.crowd_pct >= 75 ? "#fb7185" : pt.crowd_pct >= 48 ? "#fbbf24" : "#2dd4bf";
            return `
              <rect x="${x}" y="${y}" width="32" height="${h}" rx="5" fill="${col}" opacity="0.88"></rect>
              <text x="${x + 16}" y="${y - 5}" text-anchor="middle" fill="#fff" font-size="10">${Math.round(pt.crowd_pct)}%</text>
              <text x="${x + 16}" y="122" text-anchor="middle" fill="rgba(255,255,255,0.72)" font-size="10">${pt.hour}</text>
            `;
          })
          .join("");
        card.innerHTML = `
          <h4>${d.place_name} · <span style="color:var(--accent-teal)">${d.crowd_pct}% (${d.level})</span></h4>
          <p class="top5-meta" style="margin-bottom:8px;">Best Visit Window: <strong>${d.optimal_window}</strong> · ${d.advice}</p>
          <svg viewBox="0 0 440 132" style="width:100%;height:auto;background:rgba(7,13,24,0.65);border-radius:10px;padding:6px;">
            ${bars}
          </svg>
          <div class="top5-meta" style="margin-top:8px;">Model: ${d.model_metrics.algorithm} · R² = ${d.model_metrics.r2_score} · MAE = ${d.model_metrics.mae_percent}%</div>
        `;
      };
      document.getElementById("runCrowdBtn").addEventListener("click", runCrowd);
      runCrowd();
    } else if (tabKey === "guide") {
      body.innerHTML = `
        <div class="feature-grid-2">
          <div class="feature-card">
            <h4>3. Cultural &amp; Heritage AI Concierge</h4>
            <p class="top5-meta" style="margin-bottom:10px;">Local Language: <strong>${st.language}</strong> · Greeting: <strong>${st.greeting}</strong></p>
            <div class="form-row">
              <button type="button" class="mini-btn" data-q="What are the must-try local foods?">Local Food</button>
              <button type="button" class="mini-btn" data-q="What cultural etiquette and festivals should I know?">Etiquette &amp; Festivals</button>
              <button type="button" class="mini-btn" data-q="When is the best weather and what should I pack?">Season &amp; Packing</button>
              <button type="button" id="speakGreetingBtn" class="mini-btn">🔊 Speak Greeting</button>
            </div>
            <div class="form-row">
              <input id="aiQuestionInput" type="text" class="glass-input" style="flex:1;" placeholder="Ask anything about ${st.display_name}..." />
              <button type="button" id="askAiBtn" class="btn-primary-sm">Ask AI</button>
            </div>
          </div>
          <div id="aiGuideResponse" class="feature-card">
            <h4>Cultural Insights — ${st.display_name}</h4>
            <p class="panel-desc">${st.culture}</p>
            <p class="top5-meta" style="margin-top:10px;">Signature Flavours: ${st.cuisine.join(" · ")}</p>
          </div>
        </div>
      `;
      const ask = async (q) => {
        const res = await fetch("/api/ai/cultural-guide", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ state_id: st.id, question: q }),
        });
        const d = await res.json();
        document.getElementById("aiGuideResponse").innerHTML = `
          <h4>${d.source}</h4>
          <p style="line-height:1.6;font-size:0.9rem;margin-top:6px;">${d.answer}</p>
        `;
      };
      body.querySelectorAll("[data-q]").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.getElementById("aiQuestionInput").value = btn.dataset.q;
          ask(btn.dataset.q);
        });
      });
      document.getElementById("askAiBtn").addEventListener("click", () => {
        ask(document.getElementById("aiQuestionInput").value);
      });
      document.getElementById("speakGreetingBtn").addEventListener("click", () => {
        if ("speechSynthesis" in window) {
          const u = new SpeechSynthesisUtterance(`Namaste! Welcome to ${st.display_name}. ${st.tagline}`);
          window.speechSynthesis.speak(u);
        } else {
          showToast(st.greeting);
        }
      });
    } else if (tabKey === "budget") {
      const b = st.avg_daily_budget_inr;
      const distKm = window.BharatHaversineKm(
        window.BharatNav.origin.lat,
        window.BharatNav.origin.lng,
        st.lat,
        st.lng
      );
      body.innerHTML = `
        <div class="feature-grid-2">
          <div class="feature-card">
            <h4>4. Smart Budget &amp; Travel Cost Estimator</h4>
            <div class="form-row">
              <label style="font-size:0.84rem;">Days: <input id="budDays" type="number" min="1" max="14" value="3" class="glass-input" style="width:76px;margin-left:6px;"/></label>
              <label style="font-size:0.84rem;">Travellers: <input id="budPax" type="number" min="1" max="10" value="2" class="glass-input" style="width:76px;margin-left:6px;"/></label>
            </div>
            <p class="top5-meta">Origin Distance from ${window.BharatNav.origin.name} to ${st.display_name}: <strong>${Math.round(distKm)} km</strong></p>
          </div>
          <div id="budgetCards" class="feature-card"></div>
        </div>
      `;
      const updateBud = () => {
        const days = Math.max(1, parseInt(document.getElementById("budDays").value || "3", 10));
        const pax = Math.max(1, parseInt(document.getElementById("budPax").value || "2", 10));
        const transitPerPax = Math.round(distKm * 2.2 * 2); // round-trip rail/highway approx
        document.getElementById("budgetCards").innerHTML = `
          <h4>Estimated Trip Cost (${days} Days · ${pax} Travellers)</h4>
          <div class="stat-kpi-row" style="margin-top:10px;">
            <div class="kpi-tile"><span>Backpacker</span><strong>₹${((b.budget * days + transitPerPax) * pax).toLocaleString("en-IN")}</strong></div>
            <div class="kpi-tile"><span>Standard</span><strong>₹${((b.standard * days + transitPerPax) * pax).toLocaleString("en-IN")}</strong></div>
            <div class="kpi-tile"><span>Luxury</span><strong>₹${((b.luxury * days + transitPerPax * 2) * pax).toLocaleString("en-IN")}</strong></div>
          </div>
        `;
      };
      document.getElementById("budDays").addEventListener("input", updateBud);
      document.getElementById("budPax").addEventListener("input", updateBud);
      updateBud();
    } else if (tabKey === "weather") {
      const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
      const bestSet = new Set(st.best_months);
      body.innerHTML = `
        <div class="feature-card">
          <h4>5. Best-Season Calendar &amp; Climate Advisory — ${st.display_name}</h4>
          <p class="top5-meta" style="margin-bottom:14px;">Highlighted months indicate optimal temperature, visibility, and festival season.</p>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(68px,1fr));gap:8px;margin-bottom:16px;">
            ${months
              .map((m, idx) => {
                const isBest = bestSet.has(idx + 1);
                return `<div style="padding:10px;border-radius:8px;text-align:center;font-weight:700;font-size:0.82rem;background:${
                  isBest ? "rgba(45,212,191,0.22)" : "rgba(255,255,255,0.04)"
                };border:1px solid ${isBest ? "rgba(45,212,191,0.55)" : "rgba(255,255,255,0.12)"};">${m}<div style="font-size:0.68rem;font-weight:500;margin-top:3px;">${
                  isBest ? "Ideal" : "Off-Peak"
                }</div></div>`;
              })
              .join("")}
          </div>
          <p class="panel-desc">Theme Climate Profile: <strong>${st.theme.replace("_", " ").toUpperCase()}</strong> · Capital Hub: ${st.capital}</p>
        </div>
      `;
    } else if (tabKey === "safety") {
      body.innerHTML = `
        <div class="feature-grid-2">
          <div class="feature-card">
            <h4>6. Verified Safety, SOS &amp; Helpline</h4>
            <div class="stat-kpi-row">
              <div class="kpi-tile"><span>National Emergency</span><strong>112</strong></div>
              <div class="kpi-tile"><span>Incredible India Helpline</span><strong>1363</strong></div>
            </div>
            <p style="font-size:0.88rem;line-height:1.55;">State Helpline: <strong>${st.emergency_helpline}</strong></p>
            <p class="top5-meta" style="margin-top:8px;">Women Safety Helpline: 1091 / 181 · Highway Assistance: 1033</p>
          </div>
          <div class="feature-card">
            <h4>Smart Travel &amp; Permit Checklist</h4>
            <ul style="padding-left:18px;font-size:0.86rem;line-height:1.75;color:var(--text-muted);">
              <li>Carry DigiLocker / Aadhaar / Passport for heritage monument tickets &amp; hotel check-in.</li>
              <li>Use official pre-paid taxi counters or verified GPS turn-by-turn routing from BharatTrip.</li>
              <li>Special Inner Line / Protected Area Permits apply in border zones of Ladakh, Arunachal, Sikkim, Nagaland, and Lakshadweep.</li>
            </ul>
          </div>
        </div>
      `;
    } else if (tabKey === "bookmarks") {
      const savedPlaces = ALL_PLACES.filter((p) => bookmarkedIds.has(p.id));
      body.innerHTML = `
        <div class="feature-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
            <h4>7. Saved Trip Board (${savedPlaces.length} Pinned Places)</h4>
            <button type="button" id="exportPassBtn" class="btn-primary-sm">Download Offline Trip Pass (.json)</button>
          </div>
          ${
            savedPlaces.length
              ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;">
                  ${savedPlaces
                    .map(
                      (p) => `
                    <div class="itin-stop" data-saved-pid="${p.id}">
                      <div>
                        <strong>${p.name}</strong>
                        <div class="top5-meta">${p.state_name} · ${p.city}</div>
                      </div>
                      <span class="mini-place-city">Navigate →</span>
                    </div>`
                    )
                    .join("")}
                </div>`
              : `<p class="panel-desc">No places pinned yet. Click the bookmark button on any Hero carousel card or inside the Direction Drawer!</p>`
          }
        </div>
      `;
      body.querySelectorAll("[data-saved-pid]").forEach((row) => {
        row.addEventListener("click", () => {
          const p = ALL_PLACES.find((x) => x.id === row.dataset.savedPid);
          if (p) window.BharatNav.openPlace(p, p.state_name);
        });
      });
      document.getElementById("exportPassBtn")?.addEventListener("click", () => {
        const blob = new Blob(
          [JSON.stringify({ platform: "BharatTrip", origin: window.BharatNav.origin, pinned_places: savedPlaces }, null, 2)],
          { type: "application/json" }
        );
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "bharattrip-offline-pass.json";
        a.click();
        URL.revokeObjectURL(url);
        showToast("Downloaded BharatTrip Offline Trip Pass!");
      });
    }
  }

  // =========================================================================
  // Analytics & Research View (ML Metrics + Footfall + Group 22 Attribution)
  // =========================================================================
  async function renderAnalytics() {
    const container = document.getElementById("analyticsContainer");
    if (!container) return;
    container.innerHTML = `<div class="feature-card">Loading live analytics &amp; ML metrics...</div>`;
    try {
      const res = await fetch("/api/analytics");
      const data = await res.json();
      const maxFootfall = Math.max(...data.top_footfall_states.map((s) => s.footfall_million), 1);

      const barsSvg = data.top_footfall_states
        .map((s, i) => {
          const y = 14 + i * 26;
          const bw = Math.max(24, Math.round((s.footfall_million / maxFootfall) * 260));
          return `
            <text x="4" y="${y + 13}" fill="rgba(255,255,255,0.88)" font-size="11">${s.name}</text>
            <rect x="135" y="${y}" width="${bw}" height="16" rx="4" fill="url(#barGrad)"></rect>
            <text x="${142 + bw}" y="${y + 12}" fill="#99f6e4" font-size="11" font-weight="700">${s.footfall_million}M</text>
          `;
        })
        .join("");

      const acad = data.academic;
      container.innerHTML = `
        <div class="feature-card">
          <h4>Platform &amp; ML Model KPIs</h4>
          <div class="stat-kpi-row" style="margin-top:12px;">
            <div class="kpi-tile"><span>States &amp; UTs</span><strong>${data.dataset_summary.total_states_uts}</strong></div>
            <div class="kpi-tile"><span>Flagship Places</span><strong>${data.dataset_summary.total_places}</strong></div>
            <div class="kpi-tile"><span>ML R² Score</span><strong>${data.ml_model.r2_score}</strong></div>
            <div class="kpi-tile"><span>ML MAE Error</span><strong>${data.ml_model.mae_percent}%</strong></div>
            <div class="kpi-tile"><span>Routes Computed</span><strong>${data.telemetry.total_routes_computed}</strong></div>
            <div class="kpi-tile"><span>Pinned Places</span><strong>${data.telemetry.bookmarked_places}</strong></div>
          </div>
          <p class="top5-meta">Algorithm: ${data.ml_model.algorithm} · Train: ${data.ml_model.training_samples.toLocaleString()} · Test: ${data.ml_model.test_samples.toLocaleString()}</p>
        </div>

        <div class="feature-card">
          <h4>Top 10 Indian States by Annual Tourism Footfall (Millions)</h4>
          <svg viewBox="0 0 460 280" style="width:100%;height:auto;margin-top:10px;background:rgba(7,13,24,0.65);border-radius:10px;padding:8px;">
            <defs>
              <linearGradient id="barGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="#ff9933"/>
                <stop offset="100%" stop-color="#2dd4bf"/>
              </linearGradient>
            </defs>
            ${barsSvg}
          </svg>
        </div>

        <div class="feature-card" style="grid-column:1 / -1;">
          <span class="eyebrow">${acad.group_number} · ACADEMIC RESEARCH ATTRIBUTION</span>
          <h4>${acad.institution}</h4>
          <p class="top5-meta" style="margin-bottom:12px;">${acad.address} · ${acad.affiliations.join(" · ")} · Guided by <strong>${acad.guide}</strong></p>
          <div class="stat-kpi-row">
            ${acad.team_members
              .map(
                (m) => `
              <div class="kpi-tile">
                <span>${m.usn}</span>
                <strong style="font-size:1.05rem;color:#fff;">${m.name}</strong>
                <span style="display:block;margin-top:4px;">${m.role}</span>
              </div>`
              )
              .join("")}
          </div>
        </div>
      `;
    } catch (_) {
      container.innerHTML = `<div class="feature-card">Unable to load analytics right now.</div>`;
    }
  }

  // =========================================================================
  // Instant Pan-India Search Autocomplete Modal
  // =========================================================================
  function openSearchModal() {
    const modal = document.getElementById("searchModal");
    const input = document.getElementById("globalSearchInput");
    modal.classList.remove("hidden");
    input.value = "";
    renderSearchResults("");
    setTimeout(() => input.focus(), 40);
  }

  function closeSearchModal() {
    document.getElementById("searchModal").classList.add("hidden");
  }

  function renderSearchResults(q) {
    const list = document.getElementById("searchResultsList");
    const term = q.trim().toLowerCase();

    const matchedStates = STATES.filter(
      (st) => !term || st.display_name.toLowerCase().includes(term) || st.capital.toLowerCase().includes(term)
    ).slice(0, term ? 6 : 4);

    const matchedPlaces = ALL_PLACES.filter(
      (p) =>
        !term ||
        p.name.toLowerCase().includes(term) ||
        p.city.toLowerCase().includes(term) ||
        p.state_name.toLowerCase().includes(term) ||
        p.category.toLowerCase().includes(term)
    ).slice(0, 10);

    list.innerHTML = "";
    matchedStates.forEach((st) => {
      const idx = STATES.findIndex((x) => x.id === st.id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "search-item";
      btn.innerHTML = `
        <div>
          <strong>${st.display_name}</strong>
          <div class="top5-meta">${st.type} · Capital: ${st.capital} · ${st.region}</div>
        </div>
        <span class="mini-place-city">Open State →</span>
      `;
      btn.addEventListener("click", () => {
        closeSearchModal();
        goToSlide(idx);
        switchSection("features");
      });
      list.appendChild(btn);
    });

    matchedPlaces.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "search-item";
      btn.innerHTML = `
        <div>
          <strong>${p.name}</strong>
          <div class="top5-meta">${p.city}, ${p.state_name} · ${p.category}</div>
        </div>
        <span class="mini-place-city">Navigate →</span>
      `;
      btn.addEventListener("click", () => {
        closeSearchModal();
        window.BharatNav.openPlace(p, p.state_name);
      });
      list.appendChild(btn);
    });
  }

  // =========================================================================
  // AI-Powered Live Location Discovery & Smart Navigation Dashboard
  // =========================================================================
  let lastDiscoveryPayload = null;
  let selectedNearbyId = null;
  let discoveryFetchSeq = 0;

  async function updateHeroLiveSummary() {
    const o = window.BharatNav.origin;
    const statusEl = document.getElementById("heroLiveStatusText");
    if (!statusEl) return;
    try {
      const res = await fetch(`/api/discover/nearby-top5?lat=${o.lat}&lng=${o.lng}&scope=smart`);
      if (!res.ok) return;
      const data = await res.json();
      lastDiscoveryPayload = data;
      const loc = data.location || {};
      const top1 = (data.recommendations || [])[0];
      const placeLoc = [loc.city, loc.state].filter(Boolean).join(", ");
      statusEl.textContent = top1
        ? `${o.isLiveGps ? "Live GPS" : "Origin"}: ${placeLoc} · #1 ${top1.name} (${top1.distance_km} km, ${top1.popularity.popularity_pct}% Popular)`
        : `Location: ${placeLoc}`;
    } catch (_) {
      statusEl.textContent = `${o.name} · View AI Top 5 Near You`;
    }
  }

  async function renderNearbyDashboard() {
    const o = window.BharatNav.origin;
    const scope = document.getElementById("dashScopeSelect")?.value || "smart";
    const mode = document.getElementById("dashModeSelect")?.value || "driving";
    const grid = document.getElementById("liveTop5Grid");
    if (!grid) return;

    const watchBtn = document.getElementById("dashWatchBtn");
    if (watchBtn) {
      const watching = window.BharatNav.watchId !== null;
      watchBtn.classList.toggle("active", watching);
      watchBtn.textContent = watching ? "Live Tracking ON ●" : "Watch Movement";
    }

    grid.innerHTML = `<div class="feature-card">Running AI location ranking for ${o.lat.toFixed(4)}, ${o.lng.toFixed(4)}...</div>`;
    const reqSeq = ++discoveryFetchSeq;
    try {
      const res = await fetch(`/api/discover/nearby-top5?lat=${o.lat}&lng=${o.lng}&scope=${scope}&travel_mode=${mode}`);
      const data = await res.json();
      if (reqSeq !== discoveryFetchSeq) return;
      lastDiscoveryPayload = data;

      const loc = data.location || {};
      const stInfo = data.detected_state || {};
      const accTxt = o.accuracyM ? ` · Accuracy ±${Math.round(o.accuracyM)}m` : "";
      const distLabel = loc.district && loc.district.toLowerCase() !== (loc.city || "").toLowerCase()
        ? ` (${/district/i.test(loc.district) ? loc.district : loc.district + " Dist."})`
        : "";
      document.getElementById("liveDashHeading").textContent =
        `${loc.city || o.name}${distLabel}, ${loc.state || stInfo.name}`;
      document.getElementById("liveDashSubline").textContent =
        `${o.isLiveGps ? "Live GPS Active" : "City Hub"} · WGS-84 (${o.lat.toFixed(4)}, ${o.lng.toFixed(4)})${accTxt} · ${stInfo.name} Annual Tourism: ${stInfo.footfall_million}M/yr`;

      const recs = data.recommendations || [];
      if (!recs.length) {
        grid.innerHTML = `<div class="feature-card">No destinations found for this filter.</div>`;
        return;
      }

      if (!selectedNearbyId || !recs.some((r) => r.id === selectedNearbyId)) {
        selectedNearbyId = recs[0].id;
      }

      grid.innerHTML = "";
      recs.forEach((item, idx) => {
        const card = document.createElement("article");
        card.className = `live-dest-card${item.id === selectedNearbyId ? " selected" : ""}`;
        card.style.animationDelay = `${idx * 75}ms`;

        const activeRoute = item.route[mode] || item.route.selected;
        const pop = item.popularity;

        card.innerHTML = `
          <div class="live-card-media">
            <img src="${item.image_url}" alt="${item.name}" loading="lazy" />
            <span class="live-rank-badge">#${item.rank} AI Pick</span>
            <span class="live-state-chip">${item.state_name}</span>
          </div>
          <div class="live-card-body">
            <div>
              <div class="live-card-title">${item.name}</div>
              <div class="live-card-loc">${item.city}, ${item.state_name} · ${item.category}</div>
            </div>

            <div class="live-metrics-row">
              <div class="live-metric-box">
                <span>Distance</span>
                <strong>${item.distance_km} km</strong>
              </div>
              <div class="live-metric-box">
                <span>Est. ${activeRoute.label}</span>
                <strong style="color:var(--accent-teal)">${activeRoute.eta_text}</strong>
              </div>
            </div>

            <div class="pop-meter-wrap" title="${pop.formula_label}">
              <div class="pop-meter-head">
                <span>Calculated AI Popularity</span>
                <strong>${pop.popularity_pct}%</strong>
              </div>
              <div class="pop-bar-track">
                <div class="pop-bar-fill" data-target-pct="${pop.popularity_pct}"></div>
              </div>
              <div class="live-visitors-note">
                <strong>Annual State Visitors:</strong> ${pop.annual_visitors.display_text}
              </div>
            </div>

            <div class="live-card-actions">
              <button type="button" class="mini-btn" data-view-id="${item.id}">View Details</button>
              <button type="button" class="btn-primary-sm" style="padding:7px 10px;font-size:0.78rem;" data-dir-id="${item.id}">Get Directions →</button>
            </div>
          </div>
        `;

        card.querySelector(`[data-view-id="${item.id}"]`).addEventListener("click", () => {
          selectedNearbyId = item.id;
          grid.querySelectorAll(".live-dest-card").forEach((c) => c.classList.remove("selected"));
          card.classList.add("selected");
          updateLiveMapPanel(item, data.location, mode);
          document.getElementById("liveDiscoveryMapPanel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });

        card.querySelector(`[data-dir-id="${item.id}"]`).addEventListener("click", () => {
          selectedNearbyId = item.id;
          window.BharatNav.activeMode = mode;
          document.querySelectorAll(".mode-btn").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
          window.BharatNav.openPlace(item, item.state_name);
        });

        grid.appendChild(card);
      });

      // Trigger smooth width animation for popularity progress bars
      requestAnimationFrame(() => {
        grid.querySelectorAll(".pop-bar-fill").forEach((bar) => {
          bar.style.width = `${bar.dataset.targetPct}%`;
        });
      });

      const activeItem = recs.find((r) => r.id === selectedNearbyId) || recs[0];
      updateLiveMapPanel(activeItem, data.location, mode);
    } catch (_) {
      grid.innerHTML = `<div class="feature-card">Unable to load live location recommendations right now.</div>`;
    }
  }

  function updateLiveMapPanel(item, location, mode) {
    if (!item || !lastDiscoveryPayload) return;
    const o = window.BharatNav.origin;
    const r = item.route[mode] || item.route.selected;
    document.getElementById("liveMapTitle").textContent =
      `#${item.rank} ${item.name} · ${item.distance_km} km (${r.eta_text} via ${r.label})`;
    document.getElementById("liveMapSubtitle").textContent =
      `${item.address} · Entry: ${item.entry_fee_inr === 0 ? "Free" : "₹" + item.entry_fee_inr} · ${item.timings} · AI Popularity: ${item.popularity.popularity_pct}%`;

    const dirBtn = document.getElementById("liveMapDirectionsBtn");
    if (dirBtn) dirBtn.href = r.gmaps_url;

    const frame = document.getElementById("liveDiscoveryIframe");
    if (frame && !frame.classList.contains("hidden")) {
      frame.src = `https://maps.google.com/maps?saddr=${o.lat},${o.lng}&daddr=${item.lat},${item.lng}&output=embed`;
    }

    drawLiveDiscoveryMap(lastDiscoveryPayload.recommendations || [], item, location);
  }

  function drawLiveDiscoveryMap(recs, selectedItem, location) {
    const canvas = document.getElementById("liveDiscoveryCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const o = window.BharatNav.origin;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#081224";
    ctx.fillRect(0, 0, w, h);

    // Subtle radar grid
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1;
    for (let x = 40; x < w; x += 44) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 30; y < h; y += 44) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

    const allPts = [{ lat: o.lat, lng: o.lng }, ...recs.map((r) => ({ lat: r.lat, lng: r.lng }))];
    const minLat = Math.min(...allPts.map((p) => p.lat));
    const maxLat = Math.max(...allPts.map((p) => p.lat));
    const minLng = Math.min(...allPts.map((p) => p.lng));
    const maxLng = Math.max(...allPts.map((p) => p.lng));
    const spanLat = Math.max(0.25, maxLat - minLat);
    const spanLng = Math.max(0.25, maxLng - minLng);

    const padX = 110;
    const padY = 44;
    const project = (lat, lng) => ({
      x: padX + ((lng - minLng) / spanLng) * (w - padX * 2),
      y: h - padY - ((lat - minLat) / spanLat) * (h - padY * 2),
    });

    const oPt = project(o.lat, o.lng);

    // Draw connecting dashed route lines for all 5, highlight selected
    recs.forEach((r) => {
      const pPt = project(r.lat, r.lng);
      const isSel = selectedItem && r.id === selectedItem.id;
      ctx.save();
      ctx.strokeStyle = isSel ? "#2dd4bf" : "rgba(255,255,255,0.18)";
      ctx.lineWidth = isSel ? 3.2 : 1.2;
      ctx.setLineDash(isSel ? [8, 5] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(oPt.x, oPt.y);
      const cx = (oPt.x + pPt.x) / 2;
      const cy = (oPt.y + pPt.y) / 2 - (isSel ? 26 : 10);
      ctx.quadraticCurveTo(cx, cy, pPt.x, pPt.y);
      ctx.stroke();
      ctx.restore();
    });

    // Draw 5 destination nodes
    recs.forEach((r) => {
      const pPt = project(r.lat, r.lng);
      const isSel = selectedItem && r.id === selectedItem.id;
      ctx.fillStyle = isSel ? "#2dd4bf" : "#fbbf24";
      ctx.beginPath();
      ctx.arc(pPt.x, pPt.y, isSel ? 8.5 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isSel ? "#ffffff" : "rgba(255,255,255,0.82)";
      ctx.font = `${isSel ? "700" : "600"} 11px Plus Jakarta Sans, sans-serif`;
      ctx.fillText(`#${r.rank} ${r.name.slice(0, 20)}`, Math.min(w - 155, Math.max(10, pPt.x + 10)), Math.max(18, pPt.y + 4));
    });

    // Draw user live origin dot
    ctx.fillStyle = "rgba(255, 153, 51, 0.25)";
    ctx.beginPath(); ctx.arc(oPt.x, oPt.y, 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ff9933";
    ctx.beginPath(); ctx.arc(oPt.x, oPt.y, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 12px Plus Jakarta Sans, sans-serif";
    ctx.fillText(`YOU (${location?.city || o.name})`, Math.max(12, oPt.x - 40), Math.min(h - 12, oPt.y + 24));
  }

  // =========================================================================
  // Live Location & Nearby Attractions Modal
  // =========================================================================
  async function refreshLiveModal() {
    const modal = document.getElementById("liveLocationModal");
    if (!modal || modal.classList.contains("hidden")) return;
    const o = window.BharatNav.origin;
    const accTxt = o.accuracyM ? ` · Accuracy ±${Math.round(o.accuracyM)}m` : "";
    document.getElementById("liveModalTitle").textContent = o.isLiveGps
      ? `Live GPS: ${o.name}`
      : `Origin Hub: ${o.name}`;
    document.getElementById("liveModalAddress").textContent = o.address || o.name;
    document.getElementById("liveModalCoords").textContent =
      `WGS-84: ${o.lat.toFixed(5)}, ${o.lng.toFixed(5)}${accTxt}`;

    const list = document.getElementById("nearbyPlacesList");
    list.innerHTML = `<div class="top5-meta" style="padding:10px;">Finding closest destinations...</div>`;
    try {
      const res = await fetch(`/api/navigate/nearby?lat=${o.lat}&lng=${o.lng}&limit=8`);
      const data = await res.json();
      list.innerHTML = "";
      (data.places || []).forEach((p) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "search-item";
        btn.innerHTML = `
          <div>
            <strong>${p.name}</strong>
            <div class="top5-meta">${p.city}, ${p.state_name} · ${p.category}</div>
          </div>
          <span class="mini-place-city">${p.distance_km} km →</span>
        `;
        btn.addEventListener("click", () => {
          closeLiveModal();
          window.BharatNav.openPlace(p, p.state_name);
        });
        list.appendChild(btn);
      });
    } catch (_) {
      list.innerHTML = `<div class="top5-meta" style="padding:10px;">Unable to load nearby places.</div>`;
    }
  }

  function openLiveModal() {
    document.getElementById("liveLocationModal").classList.remove("hidden");
    refreshLiveModal();
  }

  function closeLiveModal() {
    document.getElementById("liveLocationModal")?.classList.add("hidden");
  }

  // =========================================================================
  // Event Wiring & Bootstrap
  // =========================================================================
  document.addEventListener("DOMContentLoaded", () => {
    window.BharatNav.init(() => {
      refreshLiveModal();
      updateHeroLiveSummary();
      if (activeSection === "nearby") renderNearbyDashboard();
      if (activeSection === "features" && (activeFeatureTab === "itinerary" || activeFeatureTab === "budget")) {
        renderFeatureTab(activeFeatureTab);
      }
    });

    renderHero();
    loadBookmarks();
    updateHeroLiveSummary();

    // Top Navigation Links
    document.querySelectorAll(".nav-link").forEach((btn) => {
      btn.addEventListener("click", () => switchSection(btn.dataset.section));
    });
    document.querySelector(".brand-logo")?.addEventListener("click", (e) => {
      e.preventDefault();
      switchSection("home");
    });

    // Hero Controls
    document.getElementById("prevSlideBtn")?.addEventListener("click", () => goToSlide(activeIdx - 1));
    document.getElementById("nextSlideBtn")?.addEventListener("click", () => goToSlide(activeIdx + 1));
    document.getElementById("exploreStateBtn")?.addEventListener("click", () => switchSection("features"));
    document.getElementById("navigateFocalBtn")?.addEventListener("click", () => {
      const st = STATES[activeIdx];
      if (st?.places?.[0]) window.BharatNav.openPlace(st.places[0], st.display_name);
    });

    // Hero Live Discovery Pill & Dashboard Controls
    document.getElementById("heroLiveDiscoveryPill")?.addEventListener("click", () => switchSection("nearby"));
    document.getElementById("dashDetectGpsBtn")?.addEventListener("click", () => window.BharatNav.detectLiveGps(false));
    document.getElementById("dashWatchBtn")?.addEventListener("click", () => {
      window.BharatNav.toggleLiveWatch();
      renderNearbyDashboard();
    });
    document.getElementById("dashScopeSelect")?.addEventListener("change", renderNearbyDashboard);
    document.getElementById("dashModeSelect")?.addEventListener("change", renderNearbyDashboard);
    document.getElementById("dashLocationTester")?.addEventListener("change", (e) => {
      if (e.target.value === "live") {
        window.BharatNav.detectLiveGps(false);
        return;
      }
      const [latStr, lngStr] = e.target.value.split(",");
      const txt = e.target.options[e.target.selectedIndex].text;
      window.BharatNav.stopLiveWatch();
      window.BharatNav.setOrigin(parseFloat(latStr), parseFloat(lngStr), txt.split("(")[0].trim(), false, null, txt);
      window.BharatNav.resolveOriginLabel(parseFloat(latStr), parseFloat(lngStr), false);
    });
    document.getElementById("liveMapTabRadar")?.addEventListener("click", () => {
      document.getElementById("liveMapTabRadar").classList.add("active");
      document.getElementById("liveMapTabGoogle").classList.remove("active");
      document.getElementById("liveDiscoveryCanvas").classList.remove("hidden");
      document.getElementById("liveDiscoveryIframe").classList.add("hidden");
    });
    document.getElementById("liveMapTabGoogle")?.addEventListener("click", () => {
      document.getElementById("liveMapTabGoogle").classList.add("active");
      document.getElementById("liveMapTabRadar").classList.remove("active");
      document.getElementById("liveDiscoveryCanvas").classList.add("hidden");
      const frame = document.getElementById("liveDiscoveryIframe");
      frame.classList.remove("hidden");
      const recs = lastDiscoveryPayload?.recommendations || [];
      const item = recs.find((r) => r.id === selectedNearbyId) || recs[0];
      if (item) {
        const o = window.BharatNav.origin;
        frame.src = `https://maps.google.com/maps?saddr=${o.lat},${o.lng}&daddr=${item.lat},${item.lng}&output=embed`;
      }
    });

    // Origin pill opens Live Location & Nearby Attractions modal + triggers fresh GPS detect
    document.getElementById("originPillBtn")?.addEventListener("click", () => {
      openLiveModal();
      window.BharatNav.detectLiveGps(true);
    });
    document.getElementById("closeLiveModalBtn")?.addEventListener("click", closeLiveModal);
    document.getElementById("modalDetectGpsBtn")?.addEventListener("click", () => window.BharatNav.detectLiveGps(false));
    document.getElementById("liveModalHubFallback")?.addEventListener("change", (e) => {
      const [latStr, lngStr] = e.target.value.split(",");
      const txt = e.target.options[e.target.selectedIndex].text;
      window.BharatNav.stopLiveWatch();
      window.BharatNav.setOrigin(parseFloat(latStr), parseFloat(lngStr), txt.split("(")[0].trim(), false, null, txt);
    });
    document.getElementById("liveLocationModal")?.addEventListener("click", (e) => {
      if (e.target.id === "liveLocationModal") closeLiveModal();
    });

    // Drawer Bookmark Toggle
    document.getElementById("drawerBookmarkBtn")?.addEventListener("click", () => {
      if (window.BharatNav.activePlace) toggleBookmark(window.BharatNav.activePlace);
    });

    // Directory Filters
    document.getElementById("regionFilterSelect")?.addEventListener("change", renderDirectory);
    document.getElementById("dirSearchInput")?.addEventListener("input", renderDirectory);

    // Workspace State Switcher & 7 Smart Feature Tabs
    document.getElementById("wsStateSelect")?.addEventListener("change", (e) => {
      activeIdx = parseInt(e.target.value, 10) || 0;
      renderHero();
      renderFeaturesWorkspace();
    });
    document.querySelectorAll(".feature-tab").forEach((btn) => {
      btn.addEventListener("click", () => renderFeatureTab(btn.dataset.ftab));
    });

    // Search Modal
    document.getElementById("openSearchBtn")?.addEventListener("click", openSearchModal);
    document.getElementById("closeSearchBtn")?.addEventListener("click", closeSearchModal);
    document.getElementById("searchModal")?.addEventListener("click", (e) => {
      if (e.target.id === "searchModal") closeSearchModal();
    });
    document.getElementById("globalSearchInput")?.addEventListener("input", (e) => {
      renderSearchResults(e.target.value);
    });

    // Keyboard & Wheel Slide Navigation on Hero
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearchModal();
        return;
      }
      if (e.key === "Escape") {
        closeSearchModal();
        closeLiveModal();
        return;
      }
      if (activeSection === "home" && document.getElementById("searchModal").classList.contains("hidden")) {
        if (e.key === "ArrowRight" || e.key === "ArrowDown") goToSlide(activeIdx + 1);
        if (e.key === "ArrowLeft" || e.key === "ArrowUp") goToSlide(activeIdx - 1);
      }
    });

    let wheelLock = false;
    document.getElementById("homeSection")?.addEventListener(
      "wheel",
      (e) => {
        if (wheelLock || activeSection !== "home") return;
        if (Math.abs(e.deltaY) < 22 && Math.abs(e.deltaX) < 22) return;
        wheelLock = true;
        if (e.deltaY > 0 || e.deltaX > 0) goToSlide(activeIdx + 1);
        else goToSlide(activeIdx - 1);
        setTimeout(() => { wheelLock = false; }, 420);
      },
      { passive: true }
    );
  });
})();
