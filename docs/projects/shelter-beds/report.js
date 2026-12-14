/* Oregon 8-CoC Shelter Beds Data Brief — Tabbed Report + Interactive SVG Hovertext
   Reads window.AHA_DATA from homelessness_bundle.js.
   Colors come from CSS variables defined in styles/theme.scss. */

(function () {
  "use strict";

  const DATA = window.AHA_DATA;
  if (!DATA) return;

  const cs = getComputedStyle(document.documentElement);
  const C = {
    ink:        cs.getPropertyValue("--c-p2-anchor").trim() || "#1F3A3D",
    muted:      cs.getPropertyValue("--c-ink-muted").trim() || "#52525B",
    border:     cs.getPropertyValue("--c-border").trim() || "#E4E1DA",
    slate:      cs.getPropertyValue("--c-p2-compare").trim() || "#52796F",
    slateBar:   cs.getPropertyValue("--c-p2-compare-bar").trim() || "#749C91",
    apricot:    cs.getPropertyValue("--c-p2-focal").trim() || "#9A651A",
    apricotBar: cs.getPropertyValue("--c-p2-focal-bar").trim() || "#D49B4B",
    context:    cs.getPropertyValue("--c-context").trim() || "#D4D4D8",
    alpha:      parseFloat(cs.getPropertyValue("--bar-alpha")) || 0.9
  };

  const fmtInt = (v) => (v == null || isNaN(v)) ? "—" : Math.round(v).toLocaleString("en-US");
  const fmtSigned = (v) => (v == null || isNaN(v)) ? "—" : (v > 0 ? "+" : "") + Math.round(v).toLocaleString("en-US");
  const fmtDec = (v, d = 1) => (v == null || isNaN(v)) ? "—" : Number(v).toFixed(d);
  const esc = (s) => String(s).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));

  // Tab switching
  const tabBtns = document.querySelectorAll(".aha-tab-btn");
  const panels = document.querySelectorAll(".aha-panel");
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-tab");
      tabBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", active ? "true" : "false");
      });
      panels.forEach((p) => {
        p.classList.toggle("active", p.id === `panel-${target}`);
      });
    });
  });

  // Floating tooltip singleton
  let tipEl = document.getElementById("aha-tooltip");
  if (!tipEl) {
    tipEl = document.createElement("div");
    tipEl.id = "aha-tooltip";
    tipEl.className = "aha-tooltip";
    document.body.appendChild(tipEl);
  }

  function moveTip(e) {
    const pad = 14;
    let x = e.clientX + pad;
    let y = e.clientY + pad;
    const rect = tipEl.getBoundingClientRect();
    if (x + rect.width > window.innerWidth - 8) x = e.clientX - rect.width - pad;
    if (y + rect.height > window.innerHeight - 8) y = e.clientY - rect.height - pad;
    tipEl.style.left = Math.max(8, x) + "px";
    tipEl.style.top = Math.max(8, y) + "px";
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

  // 1. 36-County Oregon CoC Tile Map -----------------------------------------
  // 8 distinct colors from styles/theme.scss (one per CoC; Grey = Balance of State)
  function renderMap() {
    const el = document.getElementById("aha-chart-map");
    if (!el) return;

    const getVar = (name, fb) => cs.getPropertyValue(name).trim() || fb;
    const cocStyles = {
      "OR-501": { fill: getVar("--c-p2-anchor", "#1F3A3D"),    text: "#FFFFFF", sub: "#E2ECEC" },
      "OR-506": { fill: getVar("--c-p2-focal-bar", "#D49B4B"), text: "#18181B", sub: "#3F3F46" },
      "OR-507": { fill: getVar("--c-apricot", "#C05621"),      text: "#FFFFFF", sub: "#FCEEE6" },
      "OR-504": { fill: getVar("--c-p2-compare", "#52796F"),   text: "#FFFFFF", sub: "#E6F0ED" },
      "OR-500": { fill: getVar("--c-p3-compare", "#3D6B7E"),   text: "#FFFFFF", sub: "#E2EFF4" },
      "OR-503": { fill: getVar("--c-p3-focal", "#7C4D6B"),     text: "#FFFFFF", sub: "#F3E8EF" },
      "OR-502": { fill: getVar("--c-cat-indigo", "#6B7294"),   text: "#FFFFFF", sub: "#EBEEF5" },
      "OR-505": { fill: getVar("--c-context", "#D4D4D8"),      text: "#18181B", sub: "#52525B" }
    };

    const tileW = 68, tileH = 54, gap = 5;
    const padX = 16, padY = 12;
    const cols = 8, rows = 6;
    const W = padX * 2 + cols * tileW + (cols - 1) * gap;
    const H = padY * 2 + rows * tileH + (rows - 1) * gap;

    const rects = DATA.tiles.map((t) => {
      const gx = padX + (t.x - 1) * (tileW + gap);
      const gy = padY + (6 - t.y) * (tileH + gap);
      const st = cocStyles[t.coc] || cocStyles["OR-505"];
      const tip = `<strong>${esc(t.county)} County</strong><br>` +
        `CoC: <strong>${esc(t.coc_label)}</strong><br>` +
        `County pop. (2023): ${fmtInt(t.pop_23)}<br>` +
        `CoC 2023 PIT: ${fmtInt(t.coc_total)} (${fmtDec(t.coc_rate)} per 10k, ${fmtDec(t.coc_pct_unsh)}% unsheltered)<br>` +
        `CoC 2024 shelter beds: ${fmtInt(t.coc_shelter_beds)} (${fmtDec(t.coc_util_yr)}% utilized)`;
      return `
        <g data-tip="${esc(tip)}">
          <rect x="${gx}" y="${gy}" width="${tileW}" height="${tileH}" rx="5"
                fill="${st.fill}" fill-opacity="0.95" stroke="#FFFFFF" stroke-width="1.5" />
          <text x="${gx + tileW / 2}" y="${gy + 23}" text-anchor="middle"
                font-size="12" font-weight="700" fill="${st.text}">${esc(t.abbr)}</text>
          <text x="${gx + tileW / 2}" y="${gy + 39}" text-anchor="middle"
                font-size="10" fill="${st.sub}">${esc(t.coc)}</text>
        </g>`;
    }).join("");

    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tile map of Oregon's 36 counties color-coded by CoC">${rects}</svg>`;
    bindTooltips(el);
  }

  // 2. Per-Capita Rate (Left, Sorted) vs. Unsorted Count (Right) --------------
  function renderRateVol() {
    const el = document.getElementById("aha-chart-rate-vol");
    if (!el) return;

    const rows = [...DATA.d23].sort((a, b) => b.rate_total - a.rate_total);
    const W = 860, rowH = 34, top = 34, bot = 32;
    const H = top + rows.length * rowH + bot;
    const labelW = 205;
    const p1X = labelW + 8, p1W = 215;
    const p2X = p1X + p1W + 78, p2W = 215;

    const maxRate = Math.max(...rows.map((r) => r.rate_total));
    const maxVol = Math.max(...rows.map((r) => r.total));

    let svg = "";
    svg += `<text x="${p1X}" y="18" font-size="12" font-weight="700" fill="${C.ink}">Rate per 10,000 Residents (Sorted)</text>`;
    svg += `<text x="${p2X}" y="18" font-size="12" font-weight="700" fill="${C.ink}">Total Headcount (Unsorted)</text>`;

    [0, 20, 40, 60, 80].forEach((v) => {
      const gx = p1X + (v / maxRate) * p1W;
      svg += `<line x1="${gx}" y1="${top}" x2="${gx}" y2="${H - bot}" stroke="#ECECEE" stroke-width="1" />`;
      svg += `<text x="${gx}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="${C.muted}">${v}</text>`;
    });
    [0, 2000, 4000, 6000].forEach((v) => {
      const gx = p2X + (v / maxVol) * p2W;
      svg += `<line x1="${gx}" y1="${top}" x2="${gx}" y2="${H - bot}" stroke="#ECECEE" stroke-width="1" />`;
      svg += `<text x="${gx}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="${C.muted}">${fmtInt(v)}</text>`;
    });

    rows.forEach((r, i) => {
      const cy = top + i * rowH;
      const bh = 20;
      const by = cy + (rowH - bh) / 2;

      const wUnshRate = (r.rate_unsheltered / maxRate) * p1W;
      const wShRate = (r.rate_sheltered / maxRate) * p1W;

      const wUnshVol = (r.unsheltered / maxVol) * p2W;
      const wShVol = (r.sheltered / maxVol) * p2W;

      const tip = `<strong>${esc(r.label)}</strong><br>` +
        `2023 Population: ${fmtInt(r.pop)}<br>` +
        `Total PIT: <strong>${fmtInt(r.total)}</strong> (${fmtDec(r.rate_total)} per 10k)<br>` +
        `Unsheltered: ${fmtInt(r.unsheltered)} (${fmtDec(r.rate_unsheltered)} per 10k · ${fmtDec(r.pct_unsh)}%)<br>` +
        `Sheltered: ${fmtInt(r.sheltered)} (${fmtDec(r.rate_sheltered)} per 10k)`;

      svg += `<text x="${labelW}" y="${by + 14}" text-anchor="end" font-size="11.5" font-weight="600" fill="${C.ink}">${esc(r.short)}</text>`;

      svg += `<g data-tip="${esc(tip)}">`;
      svg += `<rect x="${p1X}" y="${by}" width="${wUnshRate}" height="${bh}" fill="${C.apricotBar}" fill-opacity="${C.alpha}" />`;
      svg += `<rect x="${p1X + wUnshRate}" y="${by}" width="${wShRate}" height="${bh}" fill="${C.slateBar}" fill-opacity="${C.alpha}" />`;
      svg += `<text x="${p1X + wUnshRate + wShRate + 5}" y="${by + 14}" font-size="11" fill="${C.ink}">${fmtDec(r.rate_total)}</text>`;

      svg += `<rect x="${p2X}" y="${by}" width="${wUnshVol}" height="${bh}" fill="${C.apricotBar}" fill-opacity="${C.alpha}" />`;
      svg += `<rect x="${p2X + wUnshVol}" y="${by}" width="${wShVol}" height="${bh}" fill="${C.slateBar}" fill-opacity="${C.alpha}" />`;
      svg += `<text x="${p2X + wUnshVol + wShVol + 5}" y="${by + 14}" font-size="11" fill="${C.ink}">${fmtInt(r.total)} (${Math.round(r.pct_unsh)}% unsh.)</text>`;
      svg += `</g>`;
    });

    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="2023 homelessness per-capita rates sorted on left and unsorted headcounts on right">${svg}</svg>`;
    bindTooltips(el);
  }

  // 3. 2024 Shelter Bed Utilization (Overall % + ES vs TH Split) ----------------
  function renderUtilization() {
    const el = document.getElementById("aha-chart-util");
    if (!el) return;

    const rows = [...DATA.util24].sort((a, b) => b.util_yr_pct - a.util_yr_pct);
    const W = 860, rowH = 34, top = 34, bot = 32;
    const H = top + rows.length * rowH + bot;
    const labelW = 205;
    const p1X = labelW + 8, p1W = 220;
    const p2X = p1X + p1W + 78, p2W = 210;

    let svg = "";
    svg += `<text x="${p1X}" y="18" font-size="12" font-weight="700" fill="${C.ink}">2024 Year-Round Shelter Utilization (%)</text>`;
    svg += `<text x="${p2X}" y="18" font-size="12" font-weight="700" fill="${C.ink}">Emergency Shelter (ES) vs. Transitional (TH)</text>`;

    [0, 25, 50, 75, 100].forEach((v) => {
      const gx1 = p1X + (v / 100) * p1W;
      svg += `<line x1="${gx1}" y1="${top}" x2="${gx1}" y2="${H - bot}" stroke="#ECECEE" stroke-width="1" />`;
      svg += `<text x="${gx1}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="${C.muted}">${v}%</text>`;

      const gx2 = p2X + (v / 100) * p2W;
      svg += `<line x1="${gx2}" y1="${top}" x2="${gx2}" y2="${H - bot}" stroke="#ECECEE" stroke-width="1" />`;
      svg += `<text x="${gx2}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="${C.muted}">${v}%</text>`;
    });

    rows.forEach((r, i) => {
      const cy = top + i * rowH + rowH / 2;
      const bh = 18;
      const by = cy - bh / 2;

      const wOcc = (Math.min(r.util_yr_pct, 100) / 100) * p1W;
      const xTotMark = p1X + (Math.min(r.util_total_pct, 100) / 100) * p1W;
      const hasExtra = (r.seasonal_beds + r.overflow_beds) > 0;

      const tip1 = `<strong>${esc(r.label)} (2024 HIC)</strong><br>` +
        `Sheltered on PIT night: <strong>${fmtInt(r.pit_count)}</strong><br>` +
        `Year-round beds (ES+TH+SH): <strong>${fmtInt(r.yr_beds)}</strong> (${fmtDec(r.util_yr_pct)}% full)<br>` +
        (hasExtra
          ? `Seasonal + overflow beds: ${fmtInt(r.seasonal_beds + r.overflow_beds)} (Total beds: ${fmtInt(r.total_beds)}, ${fmtDec(r.util_total_pct)}% full)<br>`
          : "") +
        `Unoccupied total beds: ${fmtInt(r.unused_total_beds)}`;

      svg += `<text x="${labelW}" y="${cy + 4}" text-anchor="end" font-size="11.5" font-weight="600" fill="${C.ink}">${esc(r.short)}</text>`;

      svg += `<g data-tip="${esc(tip1)}">`;
      svg += `<rect x="${p1X}" y="${by}" width="${p1W}" height="${bh}" rx="3" fill="${C.border}" fill-opacity="0.65" />`;
      svg += `<rect x="${p1X}" y="${by}" width="${wOcc}" height="${bh}" rx="3" fill="${C.apricotBar}" fill-opacity="${C.alpha}" />`;
      if (hasExtra) {
        svg += `<polygon points="${xTotMark},${cy - 5} ${xTotMark + 4},${cy} ${xTotMark},${cy + 5} ${xTotMark - 4},${cy}" fill="${C.ink}" />`;
      }
      svg += `<text x="${p1X + p1W + 6}" y="${cy + 4}" font-size="11" fill="${C.ink}">${fmtDec(r.util_yr_pct)}%</text>`;
      svg += `</g>`;

      const xEs = p2X + (Math.min(r.es_util_yr_pct, 100) / 100) * p2W;
      const xTh = p2X + (Math.min(r.th_util_yr_pct, 100) / 100) * p2W;

      const tip2 = `<strong>${esc(r.label)} · Shelter Type Split</strong><br>` +
        `Emergency Shelter (ES): <strong>${fmtDec(r.es_util_yr_pct)}%</strong> (${fmtInt(r.es_pit)} / ${fmtInt(r.es_yr_beds)} yr-round beds)<br>` +
        `Transitional Housing (TH): <strong>${fmtDec(r.th_util_yr_pct)}%</strong> (${fmtInt(r.th_pit)} / ${fmtInt(r.th_yr_beds)} yr-round beds)`;

      svg += `<g data-tip="${esc(tip2)}">`;
      svg += `<line x1="${Math.min(xEs, xTh)}" y1="${cy}" x2="${Math.max(xEs, xTh)}" y2="${cy}" stroke="${C.border}" stroke-width="3" />`;
      svg += `<circle cx="${xTh}" cy="${cy}" r="5" fill="${C.slate}" />`;
      svg += `<circle cx="${xEs}" cy="${cy}" r="5" fill="${C.apricot}" />`;
      svg += `<text x="${Math.max(xEs, xTh) + 8}" y="${cy + 4}" font-size="10.5" fill="${C.muted}">ES ${Math.round(r.es_util_yr_pct)}% · TH ${Math.round(r.th_util_yr_pct)}%</text>`;
      svg += `</g>`;
    });

    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="2024 shelter bed utilization by Oregon CoC and shelter type">${svg}</svg>`;
    bindTooltips(el);
  }

  // 4. Household-Type Bed Mismatch (Adult-Only vs Family/Youth Beds vs PIT) ---
  function renderHouseholdMismatch() {
    const el = document.getElementById("aha-chart-hh");
    if (!el) return;

    const rows = [...DATA.util24].sort((a, b) => b.pct_beds_fam_youth - a.pct_beds_fam_youth);
    const W = 860, rowH = 34, top = 34, bot = 32;
    const H = top + rows.length * rowH + bot;
    const labelW = 205;
    const pX = labelW + 8, pW = 435;

    let svg = "";
    svg += `<text x="${pX}" y="18" font-size="12" font-weight="700" fill="${C.ink}">Share of Year-Round Shelter Beds: Adult-Only vs. Family &amp; Youth (2024)</text>`;

    [0, 25, 50, 75, 100].forEach((v) => {
      const gx = pX + (v / 100) * pW;
      svg += `<line x1="${gx}" y1="${top}" x2="${gx}" y2="${H - bot}" stroke="#ECECEE" stroke-width="1" />`;
      svg += `<text x="${gx}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="${C.muted}">${v}%</text>`;
    });

    rows.forEach((r, i) => {
      const cy = top + i * rowH + rowH / 2;
      const bh = 18;
      const by = cy - bh / 2;

      const famYouthPct = r.pct_beds_fam_youth;
      const adultPct = r.pct_beds_adult;
      const wFam = (famYouthPct / 100) * pW;
      const wAdult = (adultPct / 100) * pW;
      const xPitFam = pX + (r.pct_pit_fam / 100) * pW;

      const tip = `<strong>${esc(r.label)} (2024)</strong><br>` +
        `Adult-only shelter beds: <strong>${fmtInt(r.beds_adult)}</strong> (${fmtDec(adultPct)}%)<br>` +
        `Family &amp; youth beds: <strong>${fmtInt(r.beds_fam + r.beds_youth)}</strong> (${fmtDec(famYouthPct)}%)<br>` +
        `2024 PIT share in families: <strong>${fmtDec(r.pct_pit_fam)}%</strong> (${fmtInt(r.people_in_families)} of ${fmtInt(r.individuals + r.people_in_families)})`;

      svg += `<text x="${labelW}" y="${cy + 4}" text-anchor="end" font-size="11.5" font-weight="600" fill="${C.ink}">${esc(r.short)}</text>`;

      svg += `<g data-tip="${esc(tip)}">`;
      svg += `<rect x="${pX}" y="${by}" width="${wFam}" height="${bh}" fill="${C.slateBar}" fill-opacity="${C.alpha}" />`;
      svg += `<rect x="${pX + wFam}" y="${by}" width="${wAdult}" height="${bh}" fill="${C.apricotBar}" fill-opacity="${C.alpha}" />`;
      svg += `<circle cx="${xPitFam}" cy="${cy}" r="5" fill="${C.ink}" stroke="#FFFFFF" stroke-width="1.5" />`;
      svg += `<text x="${pX + pW + 8}" y="${cy + 4}" font-size="10.5" fill="${C.ink}">${Math.round(famYouthPct)}% fam./youth beds · ${Math.round(r.pct_pit_fam)}% fam. PIT</text>`;
      svg += `</g>`;
    });

    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="2024 adult-only versus family and youth shelter bed shares">${svg}</svg>`;
    bindTooltips(el);
  }

  // 5. 2024 Shelter Bed Capacity vs. Need Gap (Shelter Beds Only) -------------
  function renderShelterGap() {
    const el = document.getElementById("aha-chart-gap");
    if (!el) return;

    const rows = [...DATA.d24].sort((a, b) => b.shelter_gap - a.shelter_gap);
    const W = 820, rowH = 34, top = 34, bot = 32;
    const H = top + rows.length * rowH + bot;
    const labelW = 205;
    const p1X = labelW + 8, p1W = 250;
    const p2X = p1X + p1W + 78, p2W = 205;

    const max1 = Math.max(...rows.map((r) => Math.max(r.total, r.shelter_beds)));
    const max2 = 110;

    let svg = "";
    svg += `<text x="${p1X}" y="18" font-size="12" font-weight="700" fill="${C.ink}">Shelter Beds vs. Total PIT Count (2024)</text>`;
    svg += `<text x="${p2X}" y="18" font-size="12" font-weight="700" fill="${C.ink}">Shelter Beds per 100 Homeless People</text>`;

    [0, 2000, 4000, 6000].forEach((v) => {
      const gx = p1X + (v / max1) * p1W;
      svg += `<line x1="${gx}" y1="${top}" x2="${gx}" y2="${H - bot}" stroke="#ECECEE" stroke-width="1" />`;
      svg += `<text x="${gx}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="${C.muted}">${fmtInt(v)}</text>`;
    });
    [0, 25, 50, 75, 100].forEach((v) => {
      const gx = p2X + (v / max2) * p2W;
      const is100 = v === 100;
      svg += `<line x1="${gx}" y1="${top}" x2="${gx}" y2="${H - bot}" stroke="${is100 ? C.slate : "#ECECEE"}" ${is100 ? 'stroke-dasharray="3,3"' : ""} stroke-width="1" />`;
      svg += `<text x="${gx}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="${C.muted}">${v}</text>`;
    });

    rows.forEach((r, i) => {
      const cy = top + i * rowH + rowH / 2;
      const xBed = p1X + (r.shelter_beds / max1) * p1W;
      const xPit = p1X + (r.total / max1) * p1W;

      const tip1 = `<strong>${esc(r.label)} (2024)</strong><br>` +
        `Count type: ${esc(r.count_type)}<br>` +
        `Total PIT Count (Need): <strong>${fmtInt(r.total)}</strong><br>` +
        `Year-Round Shelter Beds (ES+TH+SH): <strong>${fmtInt(r.shelter_beds)}</strong><br>` +
        `Net Shortfall: <strong>-${fmtInt(r.shelter_gap)} beds</strong>`;

      svg += `<text x="${labelW}" y="${cy + 4}" text-anchor="end" font-size="11.5" font-weight="600" fill="${C.ink}">${esc(r.short)}</text>`;

      svg += `<g data-tip="${esc(tip1)}">`;
      svg += `<line x1="${xBed}" y1="${cy}" x2="${xPit}" y2="${cy}" stroke="${C.apricotBar}" stroke-opacity="0.55" stroke-width="5" />`;
      svg += `<circle cx="${xBed}" cy="${cy}" r="5" fill="${C.slate}" />`;
      svg += `<circle cx="${xPit}" cy="${cy}" r="5" fill="${C.apricot}" />`;
      svg += `<text x="${xPit + 7}" y="${cy + 4}" font-size="10.5" fill="${C.ink}">-${fmtInt(r.shelter_gap)}</text>`;
      svg += `</g>`;

      const wCov = (r.beds_per_100 / max2) * p2W;
      const bh = 18;
      const tip2 = `<strong>${esc(r.label)}</strong><br>` +
        `Year-round shelter beds per 100 counted homeless residents: <strong>${fmtDec(r.beds_per_100)}</strong><br>` +
        `(${fmtInt(r.shelter_beds)} beds for ${fmtInt(r.total)} people)`;

      svg += `<g data-tip="${esc(tip2)}">`;
      svg += `<rect x="${p2X}" y="${cy - bh / 2}" width="${wCov}" height="${bh}" rx="3" fill="${C.slateBar}" fill-opacity="${C.alpha}" />`;
      svg += `<text x="${p2X + wCov + 6}" y="${cy + 4}" font-size="11" fill="${C.ink}">${fmtDec(r.beds_per_100)}</text>`;
      svg += `</g>`;
    });

    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="2024 shelter bed capacity versus total homeless need gap">${svg}</svg>`;
    bindTooltips(el);
  }

  // 6. 2019–2024 Shelter Beds Added vs. Unsheltered Change -------------------
  function renderBedImpact() {
    const el = document.getElementById("aha-chart-impact");
    if (!el) return;

    const rows = [...DATA.bed_impact].filter((r) => r.coc !== "OR-504" && r.coc !== "OR-505");
    const W = 820, rowH = 38, top = 34, bot = 32;
    const H = top + rows.length * rowH + bot;
    const labelW = 205;
    const pX = labelW + 16, pW = 500;

    const minV = Math.min(-300, ...rows.map((r) => Math.min(r.bed_chg, r.unsh_chg)));
    const maxV = Math.max(...rows.map((r) => Math.max(r.bed_chg, r.unsh_chg))) * 1.15;
    const xPos = (v) => pX + ((v - minV) / (maxV - minV)) * pW;
    const x0 = xPos(0);

    let svg = "";
    svg += `<text x="${pX}" y="18" font-size="12" font-weight="700" fill="${C.ink}">Change in Shelter Beds vs. Change in Unsheltered Count (2019–2024)</text>`;

    [0, 500, 1000, 1500, 2000].forEach((v) => {
      if (v > maxV) return;
      const gx = xPos(v);
      svg += `<line x1="${gx}" y1="${top}" x2="${gx}" y2="${H - bot}" stroke="${v === 0 ? C.ink : "#ECECEE"}" stroke-width="${v === 0 ? 1.5 : 1}" />`;
      svg += `<text x="${gx}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="${C.muted}">${fmtSigned(v)}</text>`;
    });

    rows.forEach((r, i) => {
      const cy = top + i * rowH + rowH / 2;
      const bh = 11;

      const tip = `<strong>${esc(r.label)} (${r.base_year}→2024)</strong><br>` +
        `Year-round shelter beds: ${fmtInt(r.beds_base)} → ${fmtInt(r.beds_24)} (<strong>${fmtSigned(r.bed_chg)}</strong>)<br>` +
        `Sheltered count change: <strong>${fmtSigned(r.sh_chg)}</strong><br>` +
        `Unsheltered count change: <strong>${fmtSigned(r.unsh_chg)}</strong>` +
        (r.is_full_24 ? "" : "<br><em>Note: 2024 unsheltered carried forward from 2023</em>");

      svg += `<text x="${labelW}" y="${cy + 4}" text-anchor="end" font-size="11.5" font-weight="600" fill="${C.ink}">${esc(r.short)}</text>`;
      svg += `<g data-tip="${esc(tip)}">`;

      // Shelter bed change bar
      const xb1 = Math.min(x0, xPos(r.bed_chg)), wb1 = Math.abs(xPos(r.bed_chg) - x0);
      svg += `<rect x="${xb1}" y="${cy - bh - 1}" width="${Math.max(2, wb1)}" height="${bh}" fill="${C.slateBar}" fill-opacity="${C.alpha}" />`;
      svg += `<text x="${xPos(r.bed_chg) + (r.bed_chg >= 0 ? 5 : -5)}" y="${cy - 2}" text-anchor="${r.bed_chg >= 0 ? "start" : "end"}" font-size="10" fill="${C.slate}">${fmtSigned(r.bed_chg)} beds</text>`;

      // Unsheltered change bar
      const xb2 = Math.min(x0, xPos(r.unsh_chg)), wb2 = Math.abs(xPos(r.unsh_chg) - x0);
      svg += `<rect x="${xb2}" y="${cy + 1}" width="${Math.max(2, wb2)}" height="${bh}" fill="${C.apricotBar}" fill-opacity="${C.alpha}" />`;
      svg += `<text x="${xPos(r.unsh_chg) + (r.unsh_chg >= 0 ? 5 : -5)}" y="${cy + 10}" text-anchor="${r.unsh_chg >= 0 ? "start" : "end"}" font-size="10" fill="${C.apricot}">${fmtSigned(r.unsh_chg)} unsh.</text>`;

      svg += `</g>`;
    });

    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Five-year change in year-round shelter beds versus unsheltered count">${svg}</svg>`;
    bindTooltips(el);
  }

  // 7. Sub-CoC County-Level Shelter Distribution (OR-505, OR-503, OR-504) ----
  function renderSubcocBeds() {
    const el = document.getElementById("aha-chart-subcoc");
    if (!el) return;

    const bosRows = DATA.subcoc_beds.filter((d) => d.coc === "OR-505");
    const multiRows = DATA.subcoc_beds.filter((d) => d.coc !== "OR-505");

    const W = 840, rowH = 21, top = 34, bot = 28;
    const maxRows = Math.max(bosRows.length, multiRows.length + 4);
    const H = top + maxRows * rowH + bot;

    const p1LabelW = 115, p1X = p1LabelW + 8, p1W = 240;
    const p2LabelW = 140, p2X = p1X + p1W + 65 + p2LabelW, p2W = 210;

    const maxBos = Math.max(...bosRows.map((r) => r.yr_beds));
    const maxMulti = Math.max(...multiRows.map((r) => r.yr_beds));

    let svg = "";
    svg += `<text x="${p1X}" y="18" font-size="12" font-weight="700" fill="${C.ink}">Balance of State (OR-505 · 26 Counties)</text>`;
    svg += `<text x="${p2X}" y="18" font-size="12" font-weight="700" fill="${C.ink}">Central Oregon &amp; Marion/Polk</text>`;

    [0, 250, 500].forEach((v) => {
      if (v > maxBos) return;
      const gx = p1X + (v / maxBos) * p1W;
      svg += `<line x1="${gx}" y1="${top}" x2="${gx}" y2="${H - bot}" stroke="#ECECEE" stroke-width="1" />`;
      svg += `<text x="${gx}" y="${H - 10}" text-anchor="middle" font-size="10" fill="${C.muted}">${fmtInt(v)}</text>`;
    });
    [0, 500, 1000].forEach((v) => {
      if (v > maxMulti) return;
      const gx = p2X + (v / maxMulti) * p2W;
      svg += `<line x1="${gx}" y1="${top}" x2="${gx}" y2="${H - bot}" stroke="#ECECEE" stroke-width="1" />`;
      svg += `<text x="${gx}" y="${H - 10}" text-anchor="middle" font-size="10" fill="${C.muted}">${fmtInt(v)}</text>`;
    });

    bosRows.forEach((r, i) => {
      const cy = top + i * rowH + rowH / 2;
      const bw = (r.yr_beds / maxBos) * p1W;
      const tip = `<strong>${esc(r.county)} County (OR-505)</strong><br>` +
        `2024 Population: ${fmtInt(r.pop_24)}<br>` +
        `Year-round shelter beds: <strong>${fmtInt(r.yr_beds)}</strong> (${fmtDec(r.beds_per_10k_pop)} per 10k residents)<br>` +
        `2024 Sheltered PIT: ${fmtInt(r.pit_count)}`;

      svg += `<text x="${p1LabelW}" y="${cy + 3.5}" text-anchor="end" font-size="10.5" font-weight="${r.yr_beds === 0 ? 400 : 600}" fill="${r.yr_beds === 0 ? C.muted : C.ink}">${esc(r.county)}</text>`;
      svg += `<g data-tip="${esc(tip)}">`;
      if (r.yr_beds > 0) {
        svg += `<rect x="${p1X}" y="${cy - 7}" width="${bw}" height="14" rx="2" fill="${C.slateBar}" fill-opacity="${C.alpha}" />`;
        svg += `<text x="${p1X + bw + 5}" y="${cy + 3.5}" font-size="10" fill="${C.ink}">${fmtInt(r.yr_beds)}</text>`;
      } else {
        svg += `<text x="${p1X + 4}" y="${cy + 3.5}" font-size="10" fill="${C.apricot}">0 beds</text>`;
      }
      svg += `</g>`;
    });

    // Right panel: OR-503 & OR-504
    const groups = [
      { title: "Central Oregon (OR-503)", rows: multiRows.filter((d) => d.coc === "OR-503") },
      { title: "Marion & Polk (OR-504)", rows: multiRows.filter((d) => d.coc === "OR-504") }
    ];
    let curY = top;
    groups.forEach((g) => {
      svg += `<text x="${p2X}" y="${curY + 12}" font-size="11" font-weight="700" fill="${C.slate}">${esc(g.title)}</text>`;
      curY += 22;
      g.rows.forEach((r) => {
        const cy = curY + rowH / 2;
        const bw = (r.yr_beds / maxMulti) * p2W;
        const tip = `<strong>${esc(r.county)} County (${esc(r.coc)})</strong><br>` +
          `2024 Population: ${fmtInt(r.pop_24)}<br>` +
          `Year-round shelter beds: <strong>${fmtInt(r.yr_beds)}</strong> (${fmtDec(r.beds_per_10k_pop)} per 10k residents)<br>` +
          `2024 Sheltered PIT: ${fmtInt(r.pit_count)}`;

        svg += `<text x="${p2X - 8}" y="${cy + 3.5}" text-anchor="end" font-size="10.5" font-weight="600" fill="${C.ink}">${esc(r.county)}</text>`;
        svg += `<g data-tip="${esc(tip)}">`;
        svg += `<rect x="${p2X}" y="${cy - 7}" width="${Math.max(2, bw)}" height="14" rx="2" fill="${C.apricotBar}" fill-opacity="${C.alpha}" />`;
        svg += `<text x="${p2X + bw + 5}" y="${cy + 3.5}" font-size="10" fill="${C.ink}">${fmtInt(r.yr_beds)}</text>`;
        svg += `</g>`;
        curY += rowH;
      });
      curY += 16;
    });

    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="2024 county-level shelter bed distribution inside Oregon's multi-county CoCs">${svg}</svg>`;
    bindTooltips(el);
  }

  renderMap();
  renderRateVol();
  renderUtilization();
  renderHouseholdMismatch();
  renderShelterGap();
  renderBedImpact();
  renderSubcocBeds();
})();
