/* Oregon Juvenile Referrals (2023-2025) — Serverless Interactive Dashboard
   Reads window.JJIS_DATA from referrals_bundle.js.
   Colors come exclusively from CSS variables defined in styles/theme.scss. */

(function () {
  "use strict";

  const DATA = window.JJIS_DATA;
  if (!DATA) return;

  // Read live palette tokens from styles/theme.scss CSS custom properties
  const cs = getComputedStyle(document.documentElement);
  const C = {
    ink:        cs.getPropertyValue("--c-ink").trim() || "#18181B",
    muted:      cs.getPropertyValue("--c-ink-muted").trim() || "#52525B",
    border:     cs.getPropertyValue("--c-border").trim() || "#D4D4D8",
    slate:      cs.getPropertyValue("--c-slate").trim() || "#475569",
    slateBar:   cs.getPropertyValue("--c-slate-bar").trim() || "#7A8B9E",
    apricot:    cs.getPropertyValue("--c-apricot").trim() || "#C05621",
    apricotBar: cs.getPropertyValue("--c-apricot-bar").trim() || "#E2875E",
    context:    cs.getPropertyValue("--c-context").trim() || "#D4D4D8",
    alpha:      parseFloat(cs.getPropertyValue("--bar-alpha")) || 0.9
  };

  // Non-partisan severity palette derived from theme tokens
  const SEV_COLORS = {
    Felony:            C.apricot,
    Misdemeanor:       C.apricotBar,
    Violation:         C.slate,
    "Dependency Status": C.slateBar
  };

  // App state
  const state = {
    geo: "Statewide",
    year: "2025",
    scope: "all",       // "all" | "criminal"
    tab: "v1",          // "v1" | "v2" | "v3"
    trendMode: "rate",  // "rate" | "severity"
    raceScope: "match", // "match" | "felony" | "dependency"
    scatterFilter: "ge5", // "ge5" | "all"
    tableSort: { col: "rate", dir: "desc" },
    tableQuery: "",
    countyChartSort: "rate" // "rate" | "alpha"
  };

  // Formatting helpers
  const fmtInt  = (v) => (v == null || isNaN(v)) ? "—" : Math.round(v).toLocaleString("en-US");
  const fmtDec  = (v, d = 1) => (v == null || isNaN(v)) ? "—" : Number(v).toFixed(d);
  const fmtPct  = (v) => (v == null || isNaN(v)) ? "—" : (v * 100).toFixed(1) + "%";
  const fmtSign = (v) => (v == null || isNaN(v)) ? "—" : (v > 0 ? "+" : "") + Math.round(v).toLocaleString("en-US");
  const fmtSPct = (v) => (v == null || isNaN(v)) ? "—" : (v > 0 ? "+" : "") + (v * 100).toFixed(1) + "%";
  const esc     = (s) => String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

  function getCount(yrObj, scope) {
    return scope === "criminal" ? yrObj.crim : yrObj.all;
  }

  function getRate(yrObj, scope) {
    if (!yrObj || !yrObj.pop) return null;
    return (getCount(yrObj, scope) / yrObj.pop) * 1000;
  }

  function geoLabel(g) {
    return g === "Statewide" ? "Statewide (All 36 Counties)" : g + " County";
  }

  // Tooltip singleton
  let tipEl = document.getElementById("jjis-tooltip");
  if (!tipEl) {
    tipEl = document.createElement("div");
    tipEl.id = "jjis-tooltip";
    tipEl.className = "jjis-tooltip";
    document.body.appendChild(tipEl);
  }

  function bindTooltips(container) {
    container.querySelectorAll("[data-tip]").forEach((el) => {
      el.addEventListener("mouseenter", (e) => {
        tipEl.innerHTML = el.getAttribute("data-tip");
        tipEl.classList.add("visible");
        moveTip(e);
      });
      el.addEventListener("mousemove", moveTip);
      el.addEventListener("mouseleave", () => tipEl.classList.remove("visible"));
    });
  }

  function moveTip(e) {
    const pad = 14;
    let x = e.clientX + pad;
    let y = e.clientY + pad;
    const rect = tipEl.getBoundingClientRect();
    if (x + rect.width > window.innerWidth - 8) x = e.clientX - rect.width - pad;
    if (y + rect.height > window.innerHeight - 8) y = e.clientY - rect.height - pad;
    tipEl.style.left = Math.max(8, x) + "px";
    tipEl.style.top  = Math.max(8, y) + "px";
  }

  // Populate County Selector
  const searchEl = document.getElementById("jjis-county-search");
  const selectEl = document.getElementById("jjis-county-select");

  function populateSelect(filterText) {
    const q = (filterText || "").trim().toLowerCase();
    const list = DATA.geos.filter((g) => !q || g.toLowerCase().includes(q));
    selectEl.innerHTML = list.map((g) =>
      `<option value="${esc(g)}"${g === state.geo ? " selected" : ""}>${esc(geoLabel(g))}</option>`
    ).join("");
    if (list.length > 0 && !list.includes(state.geo)) {
      state.geo = list[0];
      selectEl.value = state.geo;
      selectEl.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  searchEl.addEventListener("input", () => {
    populateSelect(searchEl.value);
    renderAll();
  });

  selectEl.addEventListener("change", () => {
    state.geo = selectEl.value;
    renderAll();
  });

  document.querySelectorAll('input[name="jjis-year"]').forEach((r) => {
    r.addEventListener("change", () => {
      if (r.checked) { state.year = r.value; renderAll(); }
    });
  });

  document.querySelectorAll('input[name="jjis-scope"]').forEach((r) => {
    r.addEventListener("change", () => {
      if (r.checked) { state.scope = r.value; renderAll(); }
    });
  });

  function switchTab(tabId, scrollToTop) {
    state.tab = tabId;
    document.querySelectorAll(".jjis-tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
    document.querySelectorAll(".jjis-panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + tabId));
    renderAll();
    if (scrollToTop) {
      const topEl = document.getElementById("jjis-top") || document.querySelector(".jjis-app");
      if (topEl) topEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  document.querySelectorAll(".jjis-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab, false));
  });

  document.querySelectorAll(".jjis-next-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.goto, true));
  });

  document.querySelectorAll('input[name="v1-race-scope"]').forEach((r) => {
    r.addEventListener("change", () => {
      if (r.checked) { state.raceScope = r.value; renderV1(); }
    });
  });

  document.querySelectorAll('input[name="v1-scatter-filter"]').forEach((r) => {
    r.addEventListener("change", () => {
      if (r.checked) { state.scatterFilter = r.value; renderV1(); }
    });
  });

  document.querySelectorAll('input[name="v2-trend-mode"]').forEach((r) => {
    r.addEventListener("change", () => {
      if (r.checked) { state.trendMode = r.value; renderV2(); }
    });
  });

  document.querySelectorAll('input[name="v2-chart-sort"]').forEach((r) => {
    r.addEventListener("change", () => {
      if (r.checked) { state.countyChartSort = r.value; renderV2(); }
    });
  });

  const v2Search = document.getElementById("v2-table-search");
  if (v2Search) {
    v2Search.addEventListener("input", () => {
      state.tableQuery = v2Search.value.trim().toLowerCase();
      renderV2CountiesTable();
    });
  }

  // =========================================================================
  // VIEW 2: COUNTY PROFILE & ALL 36 COUNTIES
  // =========================================================================
  function renderV2() {
    const g = state.geo;
    const yr = state.year;
    const sc = state.scope;
    const scLabel = sc === "criminal" ? "criminal referrals (Felony + Misdemeanor)" : "total referrals";

    const dCur = DATA.data[g][yr];
    const d23  = DATA.data[g]["2023"];
    const d25  = DATA.data[g]["2025"];
    const swCur = DATA.data["Statewide"][yr];

    const nCur = getCount(dCur, sc);
    const n23  = getCount(d23, sc);
    const n25  = getCount(d25, sc);
    const diff23_25 = n25 - n23;
    const pct23_25  = n23 > 0 ? diff23_25 / n23 : null;

    const rateCur = getRate(dCur, sc);
    const swRate  = getRate(swCur, sc);
    const swN     = getCount(swCur, sc);
    const shareSw = swN > 0 ? nCur / swN : 0;

    // Neutral, factual summary strip
    const summaryEl = document.getElementById("v2-summary");
    if (nCur === 0) {
      summaryEl.innerHTML = `<strong>${esc(geoLabel(g))}</strong> recorded <strong>0</strong> ${scLabel} in <strong>${yr}</strong> (youth population ages 10–17: ${fmtInt(dCur.pop)}).`;
    } else {
      const chgTxt = pct23_25 == null
        ? `changed by ${fmtSign(diff23_25)} from 2023 to 2025`
        : `${diff23_25 === 0 ? "remained unchanged" : (diff23_25 > 0 ? "increased" : "decreased") + " by " + fmtInt(Math.abs(diff23_25)) + " (" + fmtSPct(pct23_25) + ")"} between 2023 and 2025`;
      summaryEl.innerHTML =
        `In <strong>${yr}</strong>, <strong>${esc(geoLabel(g))}</strong> recorded <strong>${fmtInt(nCur)}</strong> ${scLabel} ` +
        `— a rate of <strong>${fmtDec(rateCur)} per 1,000 youth ages 10–17</strong> (statewide: ${fmtDec(swRate)} per 1,000). ` +
        `From 2023 to 2025, ${sc === "criminal" ? "criminal referrals" : "referrals"} ${chgTxt}.`;
    }

    // KPI Cards
    const crimShare = dCur.all > 0 ? dCur.crim / dCur.all : null;
    const depShare  = dCur.all > 0 ? dCur.dep / dCur.all : null;
    document.getElementById("v2-kpis").innerHTML = `
      <div class="jjis-kpi">
        <div class="jjis-kpi-label">${yr} ${sc === "criminal" ? "Criminal Referrals" : "Total Referrals"}</div>
        <div class="jjis-kpi-val">${fmtInt(nCur)}</div>
        <div class="jjis-kpi-sub">${g === "Statewide" ? "Across all 36 counties" : fmtPct(shareSw) + " of Oregon total (" + fmtInt(swN) + ")"}</div>
      </div>
      <div class="jjis-kpi accent">
        <div class="jjis-kpi-label">Rate per 1,000 Youth (10–17)</div>
        <div class="jjis-kpi-val accent">${fmtDec(rateCur)}</div>
        <div class="jjis-kpi-sub">Statewide ${yr}: ${fmtDec(swRate)} per 1,000</div>
      </div>
      <div class="jjis-kpi">
        <div class="jjis-kpi-label">2-Year Change (2023 → 2025)</div>
        <div class="jjis-kpi-val">${pct23_25 == null ? fmtSign(diff23_25) : fmtSPct(pct23_25)}</div>
        <div class="jjis-kpi-sub">${fmtInt(n23)} → ${fmtInt(n25)} (${fmtSign(diff23_25)})</div>
      </div>
      <div class="jjis-kpi">
        <div class="jjis-kpi-label">${yr} Youth Pop (10–17) &amp; Mix</div>
        <div class="jjis-kpi-val">${fmtInt(dCur.pop)}</div>
        <div class="jjis-kpi-sub">${dCur.all > 0 ? "Criminal " + fmtPct(crimShare) + " · Dependency " + fmtPct(depShare) : "0 referrals in " + yr}</div>
      </div>
    `;

    renderV2Trend();
    renderV2Offenses();
    renderV2CountiesChart();
    renderV2CountiesTable();
  }

  function renderV2Trend() {
    const g = state.geo;
    const sc = state.scope;
    const legendEl = document.getElementById("v2-trend-legend");
    const chartEl  = document.getElementById("v2-chart-trend");
    const yrs = DATA.years.map(String);

    const W = 520, H = 260;
    const m = { t: 20, r: 24, b: 36, l: 48 };
    const pw = W - m.l - m.r;
    const ph = H - m.t - m.b;

    if (state.trendMode === "rate") {
      const geoRates = yrs.map((y) => getRate(DATA.data[g][y], sc) || 0);
      const swRates  = yrs.map((y) => getRate(DATA.data["Statewide"][y], sc) || 0);
      const maxVal   = Math.max(10, ...geoRates, ...swRates) * 1.18;

      legendEl.innerHTML = g === "Statewide"
        ? `<span class="jjis-legend-item"><span class="jjis-swatch" style="background:${C.apricot}"></span>Statewide rate per 1,000 youth (10–17)</span>`
        : `<span class="jjis-legend-item"><span class="jjis-swatch" style="background:${C.apricot}"></span>${esc(g)} County</span>
           <span class="jjis-legend-item"><span class="jjis-swatch" style="background:${C.slateBar}"></span>Statewide benchmark</span>`;

      const xPos = (i) => m.l + (pw * (i + 0.35)) / (yrs.length - 0.3);
      const yPos = (v) => m.t + ph - (v / maxVal) * ph;

      let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="3-year referral rate trend">`;
      // Grid lines
      for (let k = 0; k <= 4; k++) {
        const val = (maxVal * k) / 4;
        const y = yPos(val);
        svg += `<line x1="${m.l}" y1="${y}" x2="${W - m.r}" y2="${y}" stroke="${C.border}" stroke-dasharray="${k === 0 ? "" : "3,3"}" />`;
        svg += `<text x="${m.l - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${C.muted}">${val.toFixed(0)}</text>`;
      }

      // Statewide line (if county selected)
      if (g !== "Statewide") {
        const swPts = yrs.map((_, i) => `${xPos(i)},${yPos(swRates[i])}`).join(" ");
        svg += `<polyline fill="none" stroke="${C.slateBar}" stroke-width="2.5" stroke-dasharray="5,4" points="${swPts}" />`;
        yrs.forEach((y, i) => {
          const tip = `<strong>Statewide (${y})</strong><br/>Rate: ${fmtDec(swRates[i])} per 1,000<br/>Referrals: ${fmtInt(getCount(DATA.data["Statewide"][y], sc))}`;
          svg += `<circle cx="${xPos(i)}" cy="${yPos(swRates[i])}" r="4.5" fill="${C.slateBar}" data-tip="${esc(tip)}" />`;
        });
      }

      // Selected geo line
      const gPts = yrs.map((_, i) => `${xPos(i)},${yPos(geoRates[i])}`).join(" ");
      svg += `<polyline fill="none" stroke="${C.apricot}" stroke-width="3" points="${gPts}" />`;
      yrs.forEach((y, i) => {
        const d = DATA.data[g][y];
        const tip = `<strong>${esc(geoLabel(g))} (${y})</strong><br/>Rate: ${fmtDec(geoRates[i])} per 1,000<br/>Referrals: ${fmtInt(getCount(d, sc))}<br/>Youth Pop (10–17): ${fmtInt(d.pop)}`;
        svg += `<circle cx="${xPos(i)}" cy="${yPos(geoRates[i])}" r="5.5" fill="${C.apricot}" stroke="#fff" stroke-width="1.5" data-tip="${esc(tip)}" />`;
        svg += `<text x="${xPos(i)}" y="${yPos(geoRates[i]) - 10}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${C.ink}">${fmtDec(geoRates[i])}</text>`;
        svg += `<text x="${xPos(i)}" y="${H - 12}" text-anchor="middle" font-size="12" font-weight="${y === state.year ? "700" : "400"}" fill="${C.ink}">${y}</text>`;
      });

      svg += `</svg>`;
      chartEl.innerHTML = svg;
    } else {
      // Stacked bars by severity
      const keys = sc === "criminal"
        ? [["fel", "Felony"], ["misd", "Misdemeanor"]]
        : [["fel", "Felony"], ["misd", "Misdemeanor"], ["vio", "Violation"], ["dep", "Dependency Status"]];

      legendEl.innerHTML = keys.map(([, label]) =>
        `<span class="jjis-legend-item"><span class="jjis-swatch" style="background:${SEV_COLORS[label]};opacity:${C.alpha}"></span>${label}</span>`
      ).join("");

      const totals = yrs.map((y) => keys.reduce((acc, [k]) => acc + (DATA.data[g][y][k] || 0), 0));
      const maxVal = Math.max(5, ...totals) * 1.18;
      const yPos = (v) => m.t + ph - (v / maxVal) * ph;
      const barW = Math.min(72, pw / (yrs.length * 1.9));

      let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="3-year referrals by severity">`;
      for (let k = 0; k <= 4; k++) {
        const val = (maxVal * k) / 4;
        const y = yPos(val);
        svg += `<line x1="${m.l}" y1="${y}" x2="${W - m.r}" y2="${y}" stroke="${C.border}" stroke-dasharray="${k === 0 ? "" : "3,3"}" />`;
        svg += `<text x="${m.l - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${C.muted}">${Math.round(val).toLocaleString()}</text>`;
      }

      yrs.forEach((y, i) => {
        const cx = m.l + (pw * (i + 0.5)) / yrs.length;
        const x = cx - barW / 2;
        let cum = 0;
        const d = DATA.data[g][y];
        keys.forEach(([k, label]) => {
          const v = d[k] || 0;
          if (v > 0) {
            const yTop = yPos(cum + v);
            const yBot = yPos(cum);
            const h = Math.max(1, yBot - yTop);
            const tip = `<strong>${esc(geoLabel(g))} (${y})</strong><br/>${label}: ${fmtInt(v)} (${totals[i] ? fmtPct(v / totals[i]) : "—"})`;
            svg += `<rect x="${x}" y="${yTop}" width="${barW}" height="${h}" fill="${SEV_COLORS[label]}" fill-opacity="${C.alpha}" data-tip="${esc(tip)}" />`;
            cum += v;
          }
        });
        svg += `<text x="${cx}" y="${yPos(totals[i]) - 6}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${C.ink}">${fmtInt(totals[i])}</text>`;
        svg += `<text x="${cx}" y="${H - 12}" text-anchor="middle" font-size="12" font-weight="${y === state.year ? "700" : "400"}" fill="${C.ink}">${y}</text>`;
      });

      svg += `</svg>`;
      chartEl.innerHTML = svg;
    }

    bindTooltips(chartEl);
  }

  function renderV2Offenses() {
    const g = state.geo;
    const yr = state.year;
    const sc = state.scope;
    const d = DATA.data[g][yr];
    const chartEl = document.getElementById("v2-chart-offenses");

    let items = (d.off || []).slice();
    if (sc === "criminal") items = items.filter((o) => o.og === "Criminal");
    items.sort((a, b) => b.n - a.n);
    const top = items.slice(0, 10);
    const denom = getCount(d, sc);

    if (top.length === 0) {
      chartEl.innerHTML = `<p class="jjis-note-small">No ${sc === "criminal" ? "criminal " : ""}referrals recorded for ${esc(geoLabel(g))} in ${yr}.</p>`;
      return;
    }

    const rowH = 26;
    const m = { t: 8, r: 64, b: 14, l: 185 };
    const W = 520;
    const H = m.t + m.b + top.length * rowH;
    const pw = W - m.l - m.r;
    const maxN = Math.max(1, top[0].n);

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Top allegation categories">`;
    top.forEach((o, i) => {
      const y = m.t + i * rowH;
      const bw = Math.max(2, (o.n / maxN) * pw);
      const label = (o.sc === "Felony" || o.sc === "Misdemeanor") ? `${o.of} (${o.sc.slice(0, 4)})` : o.of;
      const fill = SEV_COLORS[o.sc] || C.slateBar;
      const tip = `<strong>${esc(o.of)}</strong><br/>Severity: ${esc(o.sc)} (${esc(o.cc)})<br/>Referrals: ${fmtInt(o.n)} (${denom ? fmtPct(o.n / denom) : "—"})`;

      svg += `<text x="${m.l - 8}" y="${y + 16}" text-anchor="end" font-size="11.5" fill="${C.ink}">${esc(label.length > 27 ? label.slice(0, 26) + "…" : label)}</text>`;
      svg += `<rect x="${m.l}" y="${y + 4}" width="${bw}" height="17" rx="2" fill="${fill}" fill-opacity="${C.alpha}" data-tip="${esc(tip)}" />`;
      svg += `<text x="${m.l + bw + 6}" y="${y + 16}" font-size="11" font-weight="600" fill="${C.muted}">${fmtInt(o.n)} (${denom ? fmtPct(o.n / denom) : ""})</text>`;
    });
    svg += `</svg>`;

    chartEl.innerHTML = svg;
    bindTooltips(chartEl);
  }

  // =========================================================================
  // VIEW 1: RACIAL DISPARITIES
  // =========================================================================
  function renderV1() {
    const g = state.geo;
    const yr = state.year;
    const d = DATA.data[g][yr];

    const rScope = state.raceScope === "match" ? state.scope : state.raceScope;
    const rScopeLabel = {
      all: "All Referrals",
      criminal: "Criminal Referrals",
      felony: "Felony Referrals",
      dependency: "Dependency Status (Runaway) Referrals"
    }[rScope];

    const raceRows = (d.race && d.race[rScope]) ? d.race[rScope] : [];
    const totalN = raceRows.reduce((s, r) => s + r.n, 0);
    const whiteRow = raceRows.find((r) => r.g === "White");
    const whiteRate = (whiteRow && whiteRow.p > 0) ? (whiteRow.n / whiteRow.p) * 1000 : null;

    // Enrich rows with rate & RRI
    const enriched = raceRows.map((r) => {
      const rate = (r.p && r.p > 0) ? (r.n / r.p) * 1000 : null;
      const rri  = (rate != null && whiteRate && whiteRate > 0) ? rate / whiteRate : null;
      const smallPop = (r.p != null && r.p < 50) || r.n < 10;
      return { ...r, rate, rri, smallPop };
    });

    // Factual summary strip
    const sumEl = document.getElementById("v1-summary");
    if (totalN === 0) {
      sumEl.innerHTML = `<strong>${esc(geoLabel(g))}</strong> recorded <strong>0</strong> ${rScopeLabel.toLowerCase()} in <strong>${yr}</strong>.`;
    } else {
      const bRow = enriched.find((r) => r.g === "African American");
      const aRow = enriched.find((r) => r.g === "Native American");
      const otherRow = enriched.find((r) => r.g === "Other/Unknown");
      const otherShare = otherRow ? otherRow.n / totalN : 0;
      const bTxt = bRow && bRow.rri != null ? `Black RRI: <strong>${bRow.rri.toFixed(2)}×</strong>${bRow.smallPop ? "*" : ""}` : "Black RRI: —";
      const aTxt = aRow && aRow.rri != null ? `AIAN RRI: <strong>${aRow.rri.toFixed(2)}×</strong>${aRow.smallPop ? "*" : ""}` : "AIAN RRI: —";
      sumEl.innerHTML =
        `Showing <strong>${rScopeLabel}</strong> in <strong>${esc(geoLabel(g))} (${yr})</strong> (n = ${fmtInt(totalN)}). ` +
        `White baseline rate: <strong>${fmtDec(whiteRate)} per 1,000</strong> · ${bTxt} · ${aTxt}. ` +
        (otherShare >= 0.05 ? `<strong>${fmtPct(otherShare)}</strong> of referrals are coded <em>Other/Unknown</em>.` : "");
    }

    // Horizontal bar chart for Race/Ethnicity rates (x-axis with tick marks, no bar data labels, RRI-first bold tooltip)
    const plotRows = enriched.filter((r) => r.g !== "Other/Unknown").sort((a, b) => (b.rate || 0) - (a.rate || 0));
    const chartEl = document.getElementById("v1-chart-race");
    const maxRate = Math.max(10, ...plotRows.map((r) => r.rate || 0)) * 1.12;

    const rowH = 34;
    const m = { t: 18, r: 24, b: 48, l: 138 };
    const W = 560;
    const H = m.t + m.b + plotRows.length * rowH;
    const pw = W - m.l - m.r;
    const xPos = (v) => m.l + (v / maxRate) * pw;

    function rateTicks(maxV) {
      const rough = maxV / 5;
      const mag = Math.pow(10, Math.floor(Math.log10(rough)));
      const norm = rough / mag;
      const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
      const ticks = [];
      for (let v = 0; v <= maxV; v += step) ticks.push(v);
      return ticks;
    }

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Referral rates by race and ethnicity">`;

    // X-axis gridlines & tick marks
    const ticks = rateTicks(maxRate);
    ticks.forEach((v) => {
      const tx = xPos(v);
      svg += `<line x1="${tx}" y1="${m.t}" x2="${tx}" y2="${H - m.b}" stroke="${C.border}" stroke-opacity="0.55" stroke-width="1" />`;
      svg += `<line x1="${tx}" y1="${H - m.b}" x2="${tx}" y2="${H - m.b + 5}" stroke="${C.ink}" stroke-opacity="0.45" stroke-width="1" />`;
      svg += `<text x="${tx}" y="${H - m.b + 17}" text-anchor="middle" font-size="10.5" fill="${C.muted}">${Math.round(v)}</text>`;
    });
    svg += `<line x1="${m.l}" y1="${H - m.b}" x2="${W - m.r}" y2="${H - m.b}" stroke="${C.ink}" stroke-opacity="0.45" stroke-width="1" />`;
    svg += `<text x="${m.l + pw / 2}" y="${H - 8}" text-anchor="middle" font-size="11" font-weight="600" fill="${C.ink}">Referrals per 1,000 youth (ages 10–17)</text>`;

    // Vertical reference line at White baseline rate
    if (whiteRate != null && whiteRate > 0) {
      const wx = xPos(whiteRate);
      svg += `<line x1="${wx}" y1="${m.t}" x2="${wx}" y2="${H - m.b}" stroke="${C.slate}" stroke-width="1.5" stroke-dasharray="4,3" />`;
      svg += `<text x="${wx}" y="${m.t - 4}" text-anchor="middle" font-size="10" font-weight="600" fill="${C.slate}">White baseline (${fmtDec(whiteRate)}/1k)</text>`;
    }

    plotRows.forEach((r, i) => {
      const y = m.t + i * rowH;
      const bw = r.rate != null ? Math.max(1, (r.rate / maxRate) * pw) : 0;
      const isBaseline = r.g === "White";
      const fill = isBaseline ? C.slateBar : (r.rri != null && r.rri >= 1.5 ? C.apricotBar : C.slate);
      const rriTxt = r.rri == null ? "—" : (isBaseline ? "1.00× (White baseline)" : r.rri.toFixed(2) + "×" + (r.smallPop ? "*" : ""));
      const tip = `<strong>RRI vs. White: ${rriTxt}</strong><br/>` +
                  `<strong>${esc(r.g)}</strong><br/>` +
                  `Rate: ${fmtDec(r.rate)} per 1,000<br/>` +
                  `Referrals: ${fmtInt(r.n)} · Youth Pop (10–17): ${fmtInt(r.p)}` +
                  (r.smallPop && !isBaseline ? `<br/><em>*Small count (&lt;50 youth or &lt;10 referrals)</em>` : "");

      svg += `<text x="${m.l - 10}" y="${y + 20}" text-anchor="end" font-size="12" font-weight="${isBaseline ? "700" : "500"}" fill="${C.ink}">${esc(r.g)}</text>`;
      svg += `<rect x="${m.l}" y="${y + 6}" width="${bw}" height="20" rx="3" fill="${fill}" fill-opacity="${C.alpha}" data-tip="${esc(tip)}" />`;
    });
    svg += `</svg>`;
    chartEl.innerHTML = svg;
    bindTooltips(chartEl);

    // Race Detail Table
    const totalPop = d.pop || 0;
    const tblEl = document.getElementById("v1-table-race");
    tblEl.innerHTML = `
      <div class="jjis-table-wrap">
        <table class="jjis-table">
          <thead>
            <tr>
              <th>Race / Ethnicity</th>
              <th class="num">Referrals</th>
              <th class="num">% of Ref.</th>
              <th class="num">Youth Pop (10–17)</th>
              <th class="num">% of Pop</th>
              <th class="num">Rate / 1k</th>
              <th class="num">RRI vs. White</th>
            </tr>
          </thead>
          <tbody>
            ${enriched.map((r) => {
              const badgeCls = r.rri == null ? "jjis-badge-low" : (r.rri >= 1.5 ? "jjis-badge-high" : (r.rri >= 0.9 ? "jjis-badge-mid" : "jjis-badge-low"));
              const rriCell = r.rri == null
                ? `<span class="jjis-badge jjis-badge-low">—</span>`
                : `<span class="jjis-badge ${badgeCls}">${r.rri.toFixed(2)}×${r.smallPop && r.g !== "White" ? "*" : ""}</span>`;
              return `<tr>
                <td>${esc(r.g)}</td>
                <td class="num">${fmtInt(r.n)}</td>
                <td class="num">${totalN ? fmtPct(r.n / totalN) : "—"}</td>
                <td class="num">${r.p != null ? fmtInt(r.p) : "—"}</td>
                <td class="num">${r.p != null && totalPop ? fmtPct(r.p / totalPop) : "—"}</td>
                <td class="num">${fmtDec(r.rate)}</td>
                <td class="num">${rriCell}</td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>
      <div class="jjis-note-small">*Asterisk flags small subgroup size (&lt;50 youth ages 10–17 or &lt;10 referrals), where rates and RRIs fluctuate widely from a few cases.</div>
    `;

    renderV1RriTrend(rScope, rScopeLabel);
    renderV1Scatter(yr, rScope, rScopeLabel);

    // Combined Gender & Age at Referral Table (Referrals & Share only, nested categories)
    const genRows = (d.gen && d.gen[state.scope]) ? d.gen[state.scope] : [];
    const genTot  = genRows.reduce((s, r) => s + r.n, 0);
    const ageRows = (d.age && d.age[state.scope]) ? d.age[state.scope] : [];
    const ageTot  = ageRows.reduce((s, r) => s + r.n, 0);
    const unkAge  = Math.max(0, genTot - ageTot);

    document.getElementById("v1-demog-table").innerHTML = `
      <div class="jjis-table-wrap">
        <table class="jjis-table">
          <thead>
            <tr>
              <th>Demographic Group</th>
              <th class="num">Referrals</th>
              <th class="num">Share</th>
            </tr>
          </thead>
          <tbody>
            <tr class="jjis-row-group">
              <td>Gender</td>
              <td class="num">${fmtInt(genTot)}</td>
              <td class="num">${genTot ? "100.0%" : "—"}</td>
            </tr>
            ${genRows.map((r) => `
              <tr class="jjis-row-child">
                <td>${esc(r.g)}</td>
                <td class="num">${fmtInt(r.n)}</td>
                <td class="num">${genTot ? fmtPct(r.n / genTot) : "—"}</td>
              </tr>
            `).join("")}
            <tr class="jjis-row-group">
              <td>Age at Referral</td>
              <td class="num">${fmtInt(ageTot)}</td>
              <td class="num">${genTot ? fmtPct(ageTot / genTot) : "—"}</td>
            </tr>
            ${ageRows.map((r) => `
              <tr class="jjis-row-child">
                <td>${esc(r.g)}</td>
                <td class="num">${fmtInt(r.n)}</td>
                <td class="num">${ageTot ? fmtPct(r.n / ageTot) : "—"}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
      ${unkAge > 0 ? `<div class="jjis-note-small">${fmtInt(unkAge)} referral${unkAge === 1 ? "" : "s"} had unknown age at referral and ${unkAge === 1 ? "is" : "are"} not shown in JJIS age columns (Age shares are % of known age).</div>` : ""}
    `;
  }

  function renderV1RriTrend(rScope, rScopeLabel) {
    const g = state.geo;
    const legendEl = document.getElementById("v1-rri-trend-legend");
    const chartEl  = document.getElementById("v1-chart-rri-trend");
    if (!legendEl || !chartEl) return;

    const yrs = DATA.years.map(String);
    const bGeo = yrs.map((y) => getGroupRri(g, y, rScope, "African American"));
    const aGeo = yrs.map((y) => getGroupRri(g, y, rScope, "Native American"));
    const bSw  = yrs.map((y) => getGroupRri("Statewide", y, rScope, "African American"));
    const aSw  = yrs.map((y) => getGroupRri("Statewide", y, rScope, "Native American"));

    const vals = [
      ...bGeo.map((x) => x.rri || 0),
      ...aGeo.map((x) => x.rri || 0),
      ...bSw.map((x) => x.rri || 0),
      ...aSw.map((x) => x.rri || 0)
    ];
    const maxVal = Math.max(3, ...vals) * 1.15;

    legendEl.innerHTML =
      `<span class="jjis-legend-item"><span class="jjis-swatch" style="background:${C.apricot}"></span>${esc(g === "Statewide" ? "Statewide" : g + " County")} Black RRI</span>` +
      `<span class="jjis-legend-item"><span class="jjis-swatch" style="background:${C.slate}"></span>${esc(g === "Statewide" ? "Statewide" : g + " County")} AIAN RRI</span>` +
      (g !== "Statewide" ? `<span class="jjis-legend-item"><span class="jjis-swatch" style="background:${C.apricotBar};opacity:0.65"></span>Dashed = Statewide benchmarks</span>` : "");

    const W = 740, H = 240;
    const m = { t: 20, r: 36, b: 36, l: 52 };
    const pw = W - m.l - m.r;
    const ph = H - m.t - m.b;
    const xPos = (i) => m.l + (pw * (i + 0.35)) / (yrs.length - 0.3);
    const yPos = (v) => m.t + ph - (v / maxVal) * ph;

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="3-year Black and AIAN RRI trend">`;
    for (let k = 0; k <= 4; k++) {
      const val = (maxVal * k) / 4;
      const y = yPos(val);
      svg += `<line x1="${m.l}" y1="${y}" x2="${W - m.r}" y2="${y}" stroke="${C.border}" stroke-dasharray="${k === 0 ? "" : "3,3"}" />`;
      svg += `<text x="${m.l - 8}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="${C.muted}">${val.toFixed(1)}×</text>`;
    }

    if (1 <= maxVal) {
      const y1 = yPos(1);
      svg += `<line x1="${m.l}" y1="${y1}" x2="${W - m.r}" y2="${y1}" stroke="${C.muted}" stroke-width="1" stroke-dasharray="2,3" />`;
      svg += `<text x="${W - m.r - 4}" y="${y1 - 4}" text-anchor="end" font-size="10" fill="${C.muted}">1.00× parity</text>`;
    }

    function drawSeries(arr, color, dashed, label) {
      const pts = arr.map((item, i) => item.rri != null ? `${xPos(i)},${yPos(item.rri)}` : null).filter(Boolean);
      if (pts.length >= 2) {
        svg += `<polyline fill="none" stroke="${color}" stroke-width="${dashed ? 2 : 2.8}" ${dashed ? 'stroke-dasharray="5,4" stroke-opacity="0.7"' : ""} points="${pts.join(" ")}" />`;
      }
      arr.forEach((item, i) => {
        if (item.rri == null) return;
        const y = yrs[i];
        const tip = `<strong>${esc(label)} (${y} · ${esc(rScopeLabel)})</strong><br/>RRI: <strong>${item.rri.toFixed(2)}×</strong><br/>Referrals: ${fmtInt(item.n)} · Pop: ${fmtInt(item.p)}`;
        svg += `<circle cx="${xPos(i)}" cy="${yPos(item.rri)}" r="${dashed ? 4 : 5.2}" fill="${color}" stroke="#fff" stroke-width="1.3" data-tip="${esc(tip)}" />`;
        if (!dashed) {
          svg += `<text x="${xPos(i)}" y="${yPos(item.rri) - 9}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${color}">${item.rri.toFixed(2)}×</text>`;
        }
      });
    }

    if (g !== "Statewide") {
      drawSeries(bSw, C.apricotBar, true, "Statewide Black");
      drawSeries(aSw, C.slateBar, true, "Statewide AIAN");
    }
    drawSeries(bGeo, C.apricot, false, (g === "Statewide" ? "Statewide" : g + " County") + " Black");
    drawSeries(aGeo, C.slate, false, (g === "Statewide" ? "Statewide" : g + " County") + " AIAN");

    yrs.forEach((y, i) => {
      svg += `<text x="${xPos(i)}" y="${H - 10}" text-anchor="middle" font-size="12" font-weight="${y === state.year ? "700" : "400"}" fill="${C.ink}">${y}</text>`;
    });

    svg += `</svg>`;
    chartEl.innerHTML = svg;
    bindTooltips(chartEl);
  }

  function getGroupRri(geo, yr, rScope, groupName) {
    const d = DATA.data[geo] && DATA.data[geo][yr];
    const rows = (d && d.race && d.race[rScope]) ? d.race[rScope] : [];
    const w = rows.find((r) => r.g === "White");
    const g = rows.find((r) => r.g === groupName);
    const wRate = (w && w.p > 0) ? (w.n / w.p) * 1000 : null;
    const gRate = (g && g.p > 0) ? (g.n / g.p) * 1000 : null;
    const rri = (gRate != null && wRate != null && wRate > 0) ? gRate / wRate : null;
    return { n: g ? g.n : 0, p: g ? g.p : 0, rate: gRate, rri };
  }

  function renderV1Scatter(yr, rScope, rScopeLabel) {
    const sumEl = document.getElementById("v1-scatter-summary");
    const chartEl = document.getElementById("v1-chart-scatter");
    if (!sumEl || !chartEl) return;

    const stB = getGroupRri("Statewide", yr, rScope, "African American");
    const stA = getGroupRri("Statewide", yr, rScope, "Native American");

    const allPoints = DATA.counties.map((c) => {
      const b = getGroupRri(c, yr, rScope, "African American");
      const a = getGroupRri(c, yr, rScope, "Native American");
      return { geo: c, b, a };
    }).filter((pt) => pt.b.rri != null && pt.a.rri != null);

    const bGe2 = allPoints.filter((pt) => pt.b.rri >= 2).length;
    const aGe2 = allPoints.filter((pt) => pt.a.rri >= 2).length;
    const bGtSt = stB.rri != null ? allPoints.filter((pt) => pt.b.rri > stB.rri).length : 0;
    const aGtSt = stA.rri != null ? allPoints.filter((pt) => pt.a.rri > stA.rri).length : 0;

    const pts = state.scatterFilter === "ge5"
      ? allPoints.filter((pt) => pt.b.n >= 5 && pt.a.n >= 5)
      : allPoints;

    sumEl.innerHTML =
      `<span><strong style="color:${C.slate}">◆ Statewide (${yr} ${esc(rScopeLabel)}):</strong> Black RRI = <strong>${stB.rri != null ? stB.rri.toFixed(2) + "×" : "—"}</strong> · AIAN RRI = <strong>${stA.rri != null ? stA.rri.toFixed(2) + "×" : "—"}</strong></span>` +
      `<span><strong>Across 36 counties:</strong> ${bGe2} with Black RRI ≥ 2× (${bGtSt} above statewide) · ${aGe2} with AIAN RRI ≥ 2× (${aGtSt} above statewide)</span>` +
      `<span>Showing <strong>${pts.length}</strong> of 36 counties</span>`;

    if (pts.length === 0) {
      chartEl.innerHTML = `<div class="jjis-note-small">No counties have at least 5 referrals in both groups for ${yr} (${esc(rScopeLabel)}). Switch to <strong>All 36 Counties</strong> to view all counties.</div>`;
      return;
    }

    const maxX = Math.max(4, stB.rri || 0, ...pts.map((p) => p.b.rri)) * 1.12;
    const maxY = Math.max(4, stA.rri || 0, ...pts.map((p) => p.a.rri)) * 1.14;

    const W = 740, H = 410;
    const m = { t: 28, r: 36, b: 48, l: 58 };
    const pw = W - m.l - m.r;
    const ph = H - m.t - m.b;
    const xPos = (v) => m.l + (v / maxX) * pw;
    const yPos = (v) => m.t + ph - (v / maxY) * ph;

    function niceTicks(maxVal) {
      const step = maxVal > 20 ? 5 : (maxVal > 10 ? 2 : 1);
      const out = [];
      for (let v = 0; v <= maxVal; v += step) out.push(v);
      return out;
    }

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Scatterplot of Black vs AIAN Relative Rate Index across Oregon counties">`;

    // Gridlines & ticks
    niceTicks(maxX).forEach((v) => {
      const x = xPos(v);
      svg += `<line x1="${x}" y1="${m.t}" x2="${x}" y2="${H - m.b}" stroke="${C.border}" stroke-opacity="0.45" stroke-width="1" />`;
      svg += `<text x="${x}" y="${H - m.b + 16}" text-anchor="middle" font-size="10.5" fill="${C.muted}">${v}×</text>`;
    });
    niceTicks(maxY).forEach((v) => {
      const y = yPos(v);
      svg += `<line x1="${m.l}" y1="${y}" x2="${W - m.r}" y2="${y}" stroke="${C.border}" stroke-opacity="0.45" stroke-width="1" />`;
      svg += `<text x="${m.l - 8}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="${C.muted}">${v}×</text>`;
    });

    // Axes
    svg += `<line x1="${m.l}" y1="${H - m.b}" x2="${W - m.r}" y2="${H - m.b}" stroke="${C.ink}" stroke-opacity="0.35" stroke-width="1" />`;
    svg += `<line x1="${m.l}" y1="${m.t}" x2="${m.l}" y2="${H - m.b}" stroke="${C.ink}" stroke-opacity="0.35" stroke-width="1" />`;

    // 1.00x Parity lines
    if (1 <= maxX) {
      const x1 = xPos(1);
      svg += `<line x1="${x1}" y1="${m.t}" x2="${x1}" y2="${H - m.b}" stroke="${C.muted}" stroke-width="1" stroke-dasharray="2,3" />`;
    }
    if (1 <= maxY) {
      const y1 = yPos(1);
      svg += `<line x1="${m.l}" y1="${y1}" x2="${W - m.r}" y2="${y1}" stroke="${C.muted}" stroke-width="1" stroke-dasharray="2,3" />`;
      svg += `<text x="${W - m.r - 4}" y="${y1 - 4}" text-anchor="end" font-size="10" fill="${C.muted}">1.00× parity</text>`;
    }

    // Statewide reference crosshairs
    if (stB.rri != null && stA.rri != null) {
      const sx = xPos(stB.rri);
      const sy = yPos(stA.rri);
      svg += `<line x1="${sx}" y1="${m.t}" x2="${sx}" y2="${H - m.b}" stroke="${C.slate}" stroke-width="1.3" stroke-dasharray="5,4" />`;
      svg += `<line x1="${m.l}" y1="${sy}" x2="${W - m.r}" y2="${sy}" stroke="${C.slate}" stroke-width="1.3" stroke-dasharray="5,4" />`;
      svg += `<text x="${sx + 4}" y="${m.t + 11}" font-size="10" font-weight="600" fill="${C.slate}">Statewide Black (${stB.rri.toFixed(2)}×)</text>`;
      svg += `<text x="${W - m.r - 4}" y="${sy - 5}" text-anchor="end" font-size="10" font-weight="600" fill="${C.slate}">Statewide AIAN (${stA.rri.toFixed(2)}×)</text>`;
    }

    // Axis titles
    svg += `<text x="${m.l + pw / 2}" y="${H - 10}" text-anchor="middle" font-size="11.5" font-weight="600" fill="${C.ink}">Black (African American) Youth RRI vs. White</text>`;
    svg += `<text x="16" y="${m.t + ph / 2}" text-anchor="middle" font-size="11.5" font-weight="600" fill="${C.ink}" transform="rotate(-90 16 ${m.t + ph / 2})">AIAN (Native American) Youth RRI vs. White</text>`;

    // County points (draw non-selected first, selected on top)
    const ordered = [...pts].sort((p1, p2) => (p1.geo === state.geo ? 1 : p2.geo === state.geo ? -1 : 0));
    ordered.forEach((pt) => {
      const cx = xPos(pt.b.rri);
      const cy = yPos(pt.a.rri);
      const isSel = pt.geo === state.geo;
      const fill = isSel ? C.apricot : C.slateBar;
      const stroke = isSel ? C.ink : C.slate;
      const rad = isSel ? 7 : 5.2;
      const tip = `<strong>${esc(pt.geo)} County (${yr})</strong><br/>` +
                  `Black RRI: <strong>${pt.b.rri.toFixed(2)}×</strong> (${fmtInt(pt.b.n)} ref / ${fmtInt(pt.b.p)} pop)<br/>` +
                  `AIAN RRI: <strong>${pt.a.rri.toFixed(2)}×</strong> (${fmtInt(pt.a.n)} ref / ${fmtInt(pt.a.p)} pop)<br/>` +
                  `<em>Click point to select ${esc(pt.geo)} County</em>`;

      svg += `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${fill}" fill-opacity="${isSel ? 1 : C.alpha}" stroke="${stroke}" stroke-width="${isSel ? 1.8 : 1.1}" style="cursor:pointer" data-scatter-county="${esc(pt.geo)}" data-tip="${esc(tip)}" />`;

      const showLabel = isSel ||
        (state.scatterFilter === "ge5") ||
        (stB.rri != null && pt.b.rri >= stB.rri && stA.rri != null && pt.a.rri >= stA.rri) ||
        pt.b.rri >= maxX * 0.55 || pt.a.rri >= maxY * 0.55;
      if (showLabel) {
        const anchor = cx > W - m.r - 65 ? "end" : "start";
        const dx = anchor === "end" ? -9 : 8;
        svg += `<text x="${cx + dx}" y="${cy + 3.5}" text-anchor="${anchor}" font-size="${isSel ? "11" : "10"}" font-weight="${isSel ? "700" : "600"}" fill="${isSel ? C.apricot : C.ink}" pointer-events="none">${esc(pt.geo)}</text>`;
      }
    });

    // Statewide diamond marker on top
    if (stB.rri != null && stA.rri != null) {
      const sx = xPos(stB.rri);
      const sy = yPos(stA.rri);
      const sTip = `<strong>Statewide Oregon (${yr})</strong><br/>` +
                   `Black RRI: <strong>${stB.rri.toFixed(2)}×</strong> (${fmtInt(stB.n)} ref / ${fmtInt(stB.p)} pop)<br/>` +
                   `AIAN RRI: <strong>${stA.rri.toFixed(2)}×</strong> (${fmtInt(stA.n)} ref / ${fmtInt(stA.p)} pop)`;
      svg += `<polygon points="${sx},${sy - 7.5} ${sx + 7.5},${sy} ${sx},${sy + 7.5} ${sx - 7.5},${sy}" fill="${C.slate}" stroke="#FFFFFF" stroke-width="1.5" data-tip="${esc(sTip)}" />`;
      svg += `<text x="${sx + 10}" y="${sy + 3.5}" font-size="10.5" font-weight="700" fill="${C.slate}" pointer-events="none">Statewide</text>`;
    }

    svg += `</svg>`;
    chartEl.innerHTML = svg;
    bindTooltips(chartEl);

    chartEl.querySelectorAll("circle[data-scatter-county]").forEach((cEl) => {
      cEl.addEventListener("click", () => {
        const countyName = cEl.getAttribute("data-scatter-county");
        state.geo = countyName;
        searchEl.value = "";
        populateSelect("");
        selectEl.value = countyName;
        selectEl.dispatchEvent(new Event("change", { bubbles: true }));
        renderAll();
      });
    });
  }

  // =========================================================================
  // VIEW 3: ALL 36 COUNTIES COMPARISON
  // =========================================================================
  function getCountyRows() {
    const yr = state.year;
    const sc = state.scope;
    return DATA.geos.map((g) => {
      const d   = DATA.data[g][yr];
      const d23 = DATA.data[g]["2023"];
      const d25 = DATA.data[g]["2025"];
      const n   = getCount(d, sc);
      const n23 = getCount(d23, sc);
      const n25 = getCount(d25, sc);
      const rate     = getRate(d, sc);
      const crimRate = getRate(d, "criminal");
      const allRate  = getRate(d, "all");
      const diff = n25 - n23;
      const pct  = n23 > 0 ? diff / n23 : null;
      const felSh = d.all > 0 ? d.fel / d.all : 0;
      const depSh = d.all > 0 ? d.dep / d.all : 0;
      const bObj  = getGroupRri(g, yr, sc, "African American");
      const aObj  = getGroupRri(g, yr, sc, "Native American");
      return {
        geo: g,
        pop: d.pop,
        n,
        all: d.all,
        crim: d.crim,
        rate,
        allRate,
        crimRate,
        diff,
        pct,
        felSh,
        depSh,
        blackRri: bObj.rri,
        blackN:   bObj.n,
        aianRri:  aObj.rri,
        aianN:    aObj.n
      };
    });
  }

  function renderV2CountiesChart() {
    const chartEl = document.getElementById("v2-chart-counties");
    if (!chartEl) return;
    const rows = getCountyRows().filter((r) => r.geo !== "Statewide");
    const swRow = getCountyRows().find((r) => r.geo === "Statewide");
    const swRate = swRow ? swRow.rate : 0;

    if (state.countyChartSort === "alpha") {
      rows.sort((a, b) => a.geo.localeCompare(b.geo));
    } else {
      rows.sort((a, b) => (b.rate || 0) - (a.rate || 0));
    }

    const maxRate = Math.max(10, ...rows.map((r) => r.rate || 0)) * 1.12;
    const rowH = 21;
    const m = { t: 24, r: 58, b: 22, l: 108 };
    const W = 760;
    const H = m.t + m.b + rows.length * rowH;
    const pw = W - m.l - m.r;
    const xPos = (v) => m.l + (v / maxRate) * pw;

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Referral rate per 1,000 youth across all 36 Oregon counties">`;

    // Statewide reference line
    const sx = xPos(swRate);
    svg += `<line x1="${sx}" y1="${m.t - 6}" x2="${sx}" y2="${H - m.b}" stroke="${C.slate}" stroke-width="1.5" stroke-dasharray="4,3" />`;
    svg += `<text x="${sx}" y="${m.t - 10}" text-anchor="middle" font-size="11" font-weight="700" fill="${C.slate}">Statewide: ${fmtDec(swRate)}/1k</text>`;

    rows.forEach((r, i) => {
      const y = m.t + i * rowH;
      const bw = r.rate != null ? Math.max(1, (r.rate / maxRate) * pw) : 0;
      const isSel = r.geo === state.geo;
      const fill = isSel ? C.apricot : C.slateBar;
      const tip = `<strong>${esc(r.geo)} County (${state.year})</strong><br/>` +
                  `${state.scope === "criminal" ? "Criminal" : "All"} Referrals: ${fmtInt(r.n)}<br/>` +
                  `Rate: ${fmtDec(r.rate)} per 1,000 youth (10–17)<br/>` +
                  `Youth Pop (10–17): ${fmtInt(r.pop)}<br/>` +
                  `<em>Click bar to inspect ${esc(r.geo)} County</em>`;

      svg += `<text x="${m.l - 8}" y="${y + 14}" text-anchor="end" font-size="11" font-weight="${isSel ? "700" : "400"}" fill="${isSel ? C.apricot : C.ink}">${esc(r.geo)}</text>`;
      svg += `<rect x="${m.l}" y="${y + 3}" width="${bw}" height="14" rx="2" fill="${fill}" fill-opacity="${isSel ? 1 : C.alpha}" style="cursor:pointer" data-county="${esc(r.geo)}" data-tip="${esc(tip)}" />`;
      svg += `<text x="${m.l + bw + 5}" y="${y + 14}" font-size="10.5" font-weight="${isSel ? "700" : "400"}" fill="${C.muted}">${fmtDec(r.rate)}</text>`;
    });

    svg += `</svg>`;
    chartEl.innerHTML = svg;
    bindTooltips(chartEl);

    chartEl.querySelectorAll("rect[data-county]").forEach((rect) => {
      rect.addEventListener("click", () => selectCountyAndJump(rect.getAttribute("data-county")));
    });
  }

  function renderV2CountiesTable() {
    const tblWrap = document.getElementById("v2-table-counties");
    if (!tblWrap) return;
    const allRows = getCountyRows();
    const swRow = allRows.find((r) => r.geo === "Statewide");
    let rows = allRows.filter((r) => r.geo !== "Statewide");

    if (state.tableQuery) {
      rows = rows.filter((r) => r.geo.toLowerCase().includes(state.tableQuery));
    }

    const { col, dir } = state.tableSort;
    const mult = dir === "asc" ? 1 : -1;
    rows.sort((a, b) => {
      if (col === "geo") return mult * a.geo.localeCompare(b.geo);
      const av = a[col] == null ? -Infinity : a[col];
      const bv = b[col] == null ? -Infinity : b[col];
      return mult * (av - bv);
    });

    const cols = [
      { k: "geo",      label: "County",         num: false },
      { k: "pop",      label: "Youth Pop (10–17)", num: true },
      { k: "all",      label: state.year + " All Ref.", num: true },
      { k: "allRate",  label: "All / 1k",       num: true },
      { k: "crim",     label: state.year + " Criminal", num: true },
      { k: "crimRate", label: "Criminal / 1k",  num: true },
      { k: "blackRri", label: "Black RRI",      num: true },
      { k: "aianRri",  label: "AIAN RRI",       num: true },
      { k: "pct",      label: "23→25 Change",   num: true },
      { k: "felSh",    label: "Felony %",       num: true },
      { k: "depSh",    label: "Dependency %",   num: true }
    ];

    const fmtRriCell = (val, n) => val == null ? "—" : `${val.toFixed(2)}×${n < 5 ? "*" : ""}`;

    const renderRow = (r, isSw) => {
      const cls = isSw ? "is-statewide clickable" : (r.geo === state.geo ? "is-selected clickable" : "clickable");
      return `<tr class="${cls}" data-county="${esc(r.geo)}">
        <td>${isSw ? "Statewide (All 36 Counties)" : esc(r.geo)}</td>
        <td class="num">${fmtInt(r.pop)}</td>
        <td class="num">${fmtInt(r.all)}</td>
        <td class="num">${fmtDec(r.allRate)}</td>
        <td class="num">${fmtInt(r.crim)}</td>
        <td class="num">${fmtDec(r.crimRate)}</td>
        <td class="num">${fmtRriCell(r.blackRri, r.blackN)}</td>
        <td class="num">${fmtRriCell(r.aianRri, r.aianN)}</td>
        <td class="num">${r.pct == null ? fmtSign(r.diff) : fmtSPct(r.pct)}</td>
        <td class="num">${r.all > 0 ? fmtPct(r.felSh) : "—"}</td>
        <td class="num">${r.all > 0 ? fmtPct(r.depSh) : "—"}</td>
      </tr>`;
    };

    tblWrap.innerHTML = `
      <div class="jjis-table-wrap">
        <table class="jjis-table">
          <thead>
            <tr>
              ${cols.map((c) => {
                const arrow = col === c.k ? (dir === "asc" ? " ▲" : " ▼") : "";
                return `<th class="sortable${c.num ? " num" : ""}" data-sort="${c.k}">${c.label}${arrow}</th>`;
              }).join("")}
            </tr>
          </thead>
          <tbody>
            ${swRow ? renderRow(swRow, true) : ""}
            ${rows.map((r) => renderRow(r, false)).join("")}
          </tbody>
        </table>
      </div>
      <div class="jjis-note-small">*Asterisk flags &lt;5 referrals in that subgroup under the active scope (${state.scope === "criminal" ? "Criminal Only" : "All Referrals"}).</div>
    `;

    tblWrap.querySelectorAll("th.sortable").forEach((th) => {
      th.addEventListener("click", () => {
        const k = th.getAttribute("data-sort");
        if (state.tableSort.col === k) {
          state.tableSort.dir = state.tableSort.dir === "asc" ? "desc" : "asc";
        } else {
          state.tableSort = { col: k, dir: k === "geo" ? "asc" : "desc" };
        }
        renderV2CountiesTable();
      });
    });

    tblWrap.querySelectorAll("tbody tr[data-county]").forEach((tr) => {
      tr.addEventListener("click", () => selectCountyAndJump(tr.getAttribute("data-county")));
    });
  }

  function selectCountyAndJump(countyName) {
    state.geo = countyName;
    searchEl.value = "";
    populateSelect("");
    selectEl.value = countyName;
    selectEl.dispatchEvent(new Event("change", { bubbles: true }));
    state.tab = "v2";
    document.querySelectorAll(".jjis-tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === "v2"));
    document.querySelectorAll(".jjis-panel").forEach((p) => p.classList.toggle("active", p.id === "panel-v2"));
    renderAll();
    const sumEl = document.getElementById("v2-summary") || document.querySelector(".jjis-app");
    if (sumEl) sumEl.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderAll() {
    renderV1();
    renderV2();
  }

  populateSelect("");
  renderAll();
})();
