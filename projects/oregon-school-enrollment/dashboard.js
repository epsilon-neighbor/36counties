/* Serverless 4-View Oregon School Enrollment Explorer for 36counties.org
   Reads window.ODE_DATA (from enrollment_bundle.js) and CSS tokens from styles/theme.scss. */
(function () {
  "use strict";

  const DATA = window.ODE_DATA;
  if (!DATA) return;

  const YEARS = DATA.years;
  const CURR_IDX = YEARS.length - 1; // 2025-26
  const GRADE_LABELS = ["K", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"];
  const RACE_LABELS = DATA.raceLabels;
  // Non-partisan muted 7-color palette for demographic composition bars (from styles/theme.scss)
  const RACE_COLORS = [
    cssVar("--c-cat-1", "#1E293B"),
    cssVar("--c-cat-2", "#C05621"),
    cssVar("--c-cat-3", "#1B5E3F"),
    cssVar("--c-cat-4", "#3D6B7E"),
    cssVar("--c-cat-5", "#C9923B"),
    cssVar("--c-cat-6", "#7C4D6B"),
    cssVar("--c-cat-7", "#6B7294")
  ];

  function cssVar(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  function theme() {
    return {
      ink:        cssVar("--c-ink", "#18181B"),
      muted:      cssVar("--c-ink-muted", "#52525B"),
      border:     cssVar("--c-border", "#D4D4D8"),
      slate:      cssVar("--c-slate", "#475569"),
      slateBar:   cssVar("--c-slate-bar", "#94A3B8"),
      apricot:    cssVar("--c-apricot", "#C05621"),
      apricotBar: cssVar("--c-apricot-bar", "#E2875E"),
      context:    cssVar("--c-context", "#D4D4D8"),
      alpha:      parseFloat(cssVar("--bar-alpha", "0.9")) || 0.9
    };
  }

  // Formatting helpers
  const fmtInt = (n) => (n == null || isNaN(n)) ? "N/A" : Math.round(n).toLocaleString("en-US");
  const fmtSignedInt = (n) => (n == null || isNaN(n)) ? "N/A" : (n > 0 ? "+" : "") + Math.round(n).toLocaleString("en-US");
  const fmtPct = (p, d = 1) => (p == null || isNaN(p)) ? "N/A" : (p * 100).toFixed(d) + "%";
  const fmtSignedPct = (p, d = 1) => (p == null || isNaN(p)) ? "N/A" : (p > 0 ? "+" : "") + (p * 100).toFixed(d) + "%";
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const trunc = (s, n) => (s && s.length > n) ? s.slice(0, n - 1) + "…" : (s || "");

  // State
  const defaultDist = DATA.districts.find(d => d.id === "2142")?.id
    || DATA.districts.find(d => d.id === "2180")?.id
    || DATA.districts[0].id;

  const state = {
    districtId: defaultDist,
    distSearch: "",
    baselineYr: "2019-20",
    incCharter: false,
    incVirtual: false,
    incPrograms: false,
    activeTab: "v1",
    trendMode: "indexed",
    waveScope: "STATEWIDE",
    stairMode: "headcount",
    selectedSchools: [],
    schoolSearch: "",
    showCombined: true,
    stateMinSize: 500,
    v4Subtab: "districts",
    sort: {
      distSchools: { col: "pct", dir: 1 },
      stateDists:  { col: "pct", dir: 1 },
      closures:    { col: "yr",  dir: -1 }
    },
    search: { distSchools: "", stateDists: "", closures: "" }
  };

  // Floating tooltip
  const tip = document.createElement("div");
  tip.className = "ode-tooltip";
  document.body.appendChild(tip);

  function bindTooltips(container) {
    container.querySelectorAll("[data-tip]").forEach(el => {
      el.addEventListener("mouseenter", (e) => {
        tip.innerHTML = el.getAttribute("data-tip");
        tip.style.opacity = "1";
        moveTip(e);
      });
      el.addEventListener("mousemove", moveTip);
      el.addEventListener("mouseleave", () => { tip.style.opacity = "0"; });
    });
  }

  function moveTip(e) {
    const pad = 12;
    let x = e.clientX + pad;
    let y = e.clientY + pad;
    const rect = tip.getBoundingClientRect();
    if (x + rect.width > window.innerWidth - 8) x = e.clientX - rect.width - pad;
    if (y + rect.height > window.innerHeight - 8) y = e.clientY - rect.height - pad;
    tip.style.left = Math.max(8, x) + "px";
    tip.style.top = Math.max(8, y) + "px";
  }

  // Data access helpers
  function baseIdx() { return state.baselineYr === "2016-17" ? 0 : 3; }
  function baseGKey() { return state.baselineYr === "2016-17" ? "g16" : "g19"; }

  function scopedSchools(districtId = null) {
    return DATA.schools.filter(s => {
      if (districtId && s.d !== districtId) return false;
      if (!state.incVirtual && s.vi) return false;
      if (!state.incCharter && s.ch) return false;
      if (!state.incPrograms && s.pr) return false;
      return true;
    });
  }

  function getYrRow(school, yIdx) {
    for (let i = 0; i < school.yr.length; i++) {
      if (school.yr[i][0] === yIdx) return school.yr[i];
    }
    return null;
  }

  function currentDistrictObj() {
    return DATA.districts.find(d => d.id === state.districtId) || DATA.districts[0];
  }

  function ensureDefaultSelectedSchools() {
    const sc = scopedSchools(state.districtId).filter(s => getYrRow(s, CURR_IDX)?.[1] > 0);
    const valid = state.selectedSchools.filter(id => sc.some(s => s.s === id));
    if (valid.length > 0) {
      state.selectedSchools = valid;
      return;
    }
    const elems = sc.filter(s => s.lvs === "Elementary")
      .sort((a, b) => (getYrRow(b, CURR_IDX)?.[1] || 0) - (getYrRow(a, CURR_IDX)?.[1] || 0));
    const pool = elems.length >= 2 ? elems : sc.sort((a, b) => (getYrRow(b, CURR_IDX)?.[1] || 0) - (getYrRow(a, CURR_IDX)?.[1] || 0));
    state.selectedSchools = pool.slice(0, Math.min(2, pool.length)).map(s => s.s);
  }

  function downloadCSV(filename, headers, rows) {
    const csvCell = (v) => {
      const s = v == null ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.map(csvCell).join(",")].concat(rows.map(r => r.map(csvCell).join(",")));
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // =========================================================================
  // SVG Chart Builders (clean, responsive, theme-synced)
  // =========================================================================

  function renderMultiLineSVG(el, series, xLabels, opts = {}) {
    const T = theme();
    const W = opts.width || 620, H = opts.height || 310;
    const m = { t: 18, r: 20, b: 42, l: opts.left || 58 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;

    const allVals = [];
    series.forEach(s => s.values.forEach(v => { if (v != null && !isNaN(v)) allVals.push(v); }));
    if (allVals.length === 0) {
      el.innerHTML = `<p style="color:${T.muted};font-size:0.86rem;padding:1rem 0;">No data matches the current filters.</p>`;
      return;
    }
    let yMin = Math.min(...allVals), yMax = Math.max(...allVals);
    if (opts.includeZero) { yMin = Math.min(0, yMin); yMax = Math.max(0, yMax); }
    const pad = (yMax - yMin) * 0.1 || 1;
    yMin -= pad; yMax += pad;
    if (opts.nonNeg && yMin < 0) yMin = 0;

    const xScale = (i) => m.l + (xLabels.length === 1 ? pw / 2 : (i / (xLabels.length - 1)) * pw);
    const yScale = (v) => m.t + ph - ((v - yMin) / (yMax - yMin)) * ph;

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
    // Y gridlines (5 ticks)
    for (let t = 0; t <= 4; t++) {
      const val = yMin + (t / 4) * (yMax - yMin);
      const y = yScale(val);
      const lbl = opts.isPct ? (val >= 0 ? "+" : "") + val.toFixed(0) + "%" : fmtInt(val);
      svg += `<line x1="${m.l}" y1="${y}" x2="${W - m.r}" y2="${y}" stroke="#ECECEE" stroke-width="1"/>`;
      svg += `<text x="${m.l - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${T.muted}">${lbl}</text>`;
    }
    if (opts.zeroLine && yMin < 0 && yMax > 0) {
      const y0 = yScale(0);
      svg += `<line x1="${m.l}" y1="${y0}" x2="${W - m.r}" y2="${y0}" stroke="${T.slate}" stroke-width="1.3" stroke-dasharray="4,3"/>`;
    }
    // Optional shaded area between series 0 and series 1 (Replacement Gap)
    if (opts.fillBetween && series.length >= 2) {
      const ptsTop = [], ptsBot = [];
      for (let i = 0; i < xLabels.length; i++) {
        const v0 = series[0].values[i], v1 = series[1].values[i];
        if (v0 != null && v1 != null) {
          ptsTop.push(`${xScale(i).toFixed(1)},${yScale(v0).toFixed(1)}`);
          ptsBot.unshift(`${xScale(i).toFixed(1)},${yScale(v1).toFixed(1)}`);
        }
      }
      if (ptsTop.length > 1) {
        svg += `<polygon points="${ptsTop.concat(ptsBot).join(" ")}" fill="${T.apricotBar}" fill-opacity="0.14"/>`;
      }
    }
    // X axis labels
    xLabels.forEach((lbl, i) => {
      if (xLabels.length > 8 && i % 2 === 1 && i !== xLabels.length - 1) return;
      svg += `<text x="${xScale(i)}" y="${H - 12}" text-anchor="middle" font-size="11" fill="${T.muted}">${lbl}</text>`;
    });
    // Lines + points
    series.forEach(s => {
      let d = "";
      s.values.forEach((v, i) => {
        if (v == null || isNaN(v)) return;
        d += (d ? " L " : "M ") + `${xScale(i).toFixed(1)} ${yScale(v).toFixed(1)}`;
      });
      if (d) {
        svg += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2.6}" stroke-opacity="${s.opacity || T.alpha}" ${s.dashed ? 'stroke-dasharray="6,4"' : ""}/>`;
      }
      s.values.forEach((v, i) => {
        if (v == null || isNaN(v)) return;
        const tipTxt = s.tips ? s.tips[i] : `<b>${esc(s.name)} (${xLabels[i]})</b><br>${opts.isPct ? fmtSignedPct(v / 100) : fmtInt(v)}`;
        const cx = xScale(i).toFixed(1), cy = yScale(v).toFixed(1);
        svg += `<circle cx="${cx}" cy="${cy}" r="4.2" fill="${s.color}" fill-opacity="${s.opacity || T.alpha}" stroke="#fff" stroke-width="1.2" pointer-events="none"/>`;
        svg += `<circle cx="${cx}" cy="${cy}" r="12" fill="transparent" data-tip="${esc(tipTxt)}" style="cursor:pointer"/>`;
      });
    });
    svg += `</svg>`;
    el.innerHTML = svg;
    bindTooltips(el);
  }

  function renderDivergingBarsSVG(el, rows, opts = {}) {
    const T = theme();
    if (!rows.length) {
      el.innerHTML = `<p style="color:${T.muted};font-size:0.86rem;padding:1rem 0;">No schools with baseline comparison data.</p>`;
      return;
    }
    const rowH = rows.length <= 4 ? 30 : 22, W = 620, m = { t: 14, r: 44, b: 32, l: 195 };
    const H = m.t + m.b + rows.length * rowH;
    const pw = W - m.l - m.r;

    let xMin = Math.min(0, ...rows.map(r => r.val));
    let xMax = Math.max(0, ...rows.map(r => r.val));
    const span = (xMax - xMin) || 10;
    xMin -= span * 0.08; xMax += span * 0.12;
    const xScale = (v) => m.l + ((v - xMin) / (xMax - xMin)) * pw;
    const x0 = xScale(0);

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
    for (let t = 0; t <= 4; t++) {
      const v = xMin + (t / 4) * (xMax - xMin);
      const x = xScale(v);
      svg += `<line x1="${x}" y1="${m.t}" x2="${x}" y2="${H - m.b}" stroke="#ECECEE" stroke-width="1"/>`;
      svg += `<text x="${x}" y="${H - 10}" text-anchor="middle" font-size="11" fill="${T.muted}">${v >= 0 ? "+" : ""}${v.toFixed(0)}%</text>`;
    }
    svg += `<line x1="${x0}" y1="${m.t}" x2="${x0}" y2="${H - m.b}" stroke="${T.slate}" stroke-width="1.4"/>`;

    rows.forEach((r, i) => {
      const y = m.t + i * rowH;
      const xVal = xScale(r.val);
      const bx = Math.min(x0, xVal), bw = Math.max(2, Math.abs(xVal - x0));
      const fill = r.val < 0 ? T.apricotBar : T.slateBar;
      const barH = Math.min(18, rowH - 6);
      const barY = y + (rowH - barH) / 2;
      svg += `<text x="${m.l - 8}" y="${(y + rowH / 2 + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${T.ink}" pointer-events="none">${esc(trunc(r.label, 30))}</text>`;
      svg += `<rect x="${bx.toFixed(1)}" y="${barY.toFixed(1)}" width="${bw.toFixed(1)}" height="${barH}" rx="2" fill="${fill}" fill-opacity="${T.alpha}" pointer-events="none"/>`;
      svg += `<rect class="ode-hit-row" x="0" y="${y}" width="${W}" height="${rowH}" data-tip="${esc(r.tip)}"/>`;
    });
    svg += `</svg>`;
    el.innerHTML = svg;
    bindTooltips(el);
  }

  // =========================================================================
  // VIEW 1: MY DISTRICT
  // =========================================================================
  function renderView1() {
    const T = theme();
    const dist = currentDistrictObj();
    const sc = scopedSchools(state.districtId);
    const bIdx = baseIdx();

    let enrBase = 0, enrCurr = 0, k5Base = 0, k5Curr = 0, kCurr = 0, g12Curr = 0, activeSch = 0;
    const yrTotals = YEARS.map(() => ({ k5: 0, m68: 0, h912: 0 }));

    sc.forEach(s => {
      const rb = getYrRow(s, bIdx);
      const rc = getYrRow(s, CURR_IDX);
      if (rb) { enrBase += rb[1]; k5Base += rb[2]; }
      if (rc) {
        enrCurr += rc[1]; k5Curr += rc[2]; kCurr += rc[5]; g12Curr += rc[6];
        if (rc[1] > 0) activeSch++;
      }
      s.yr.forEach(r => {
        yrTotals[r[0]].k5   += r[2];
        yrTotals[r[0]].m68  += r[3];
        yrTotals[r[0]].h912 += r[4];
      });
    });

    const diff = enrCurr - enrBase;
    const pct = enrBase > 0 ? diff / enrBase : null;
    const k5Diff = k5Curr - k5Base;
    const k5Pct = k5Base > 0 ? k5Diff / k5Base : null;
    const kgGap = kCurr - g12Curr;

    // Plain-English story banner
    const verb = diff < 0 ? `shrunk by <strong class="hl">${fmtInt(Math.abs(diff))} students (${fmtSignedPct(pct)})</strong>`
      : diff > 0 ? `grew by <strong class="sl">${fmtInt(diff)} students (${fmtSignedPct(pct)})</strong>`
      : `remained flat`;
    document.getElementById("v1-story").innerHTML =
      `<strong>${esc(dist.name)} (${esc(dist.county)} County):</strong> Across ${activeSch} active schools in your selected scope, enrollment ${verb} between ${state.baselineYr} and 2025–26. ` +
      (kgGap < 0
        ? `Incoming Kindergarteners (${fmtInt(kCurr)}) currently trail graduating 12th graders (${fmtInt(g12Curr)}) by <strong>${fmtInt(Math.abs(kgGap))} students</strong>—meaning total enrollment will face downward pressure as larger senior classes graduate.`
        : `Incoming Kindergarteners (${fmtInt(kCurr)}) are keeping pace with or exceeding graduating 12th graders (${fmtInt(g12Curr)}).`);

    // 4 KPIs
    document.getElementById("v1-kpis").innerHTML = `
      <div class="ode-kpi">
        <div class="ode-kpi-lbl">2025–26 Enrollment</div>
        <div class="ode-kpi-val">${fmtInt(enrCurr)}</div>
        <div class="ode-kpi-sub">${activeSch} active schools counted</div>
      </div>
      <div class="ode-kpi ${diff < 0 ? "accent" : ""}">
        <div class="ode-kpi-lbl">Change vs. ${state.baselineYr}</div>
        <div class="ode-kpi-val ${diff < 0 ? "neg" : "pos"}">${fmtSignedPct(pct)}</div>
        <div class="ode-kpi-sub">${fmtSignedInt(diff)} students (from ${fmtInt(enrBase)})</div>
      </div>
      <div class="ode-kpi ${k5Diff < 0 ? "accent" : ""}">
        <div class="ode-kpi-lbl">Elementary (K–5) Change</div>
        <div class="ode-kpi-val ${k5Diff < 0 ? "neg" : "pos"}">${fmtSignedPct(k5Pct)}</div>
        <div class="ode-kpi-sub">${fmtSignedInt(k5Diff)} K–5 students (${fmtInt(k5Curr)} now)</div>
      </div>
      <div class="ode-kpi ${kgGap < 0 ? "accent" : ""}">
        <div class="ode-kpi-lbl">Kindergarten vs. Grade 12</div>
        <div class="ode-kpi-val ${kgGap < 0 ? "neg" : "pos"}">${fmtSignedInt(kgGap)}</div>
        <div class="ode-kpi-sub">K: ${fmtInt(kCurr)} · Grade 12: ${fmtInt(g12Curr)}</div>
      </div>`;

    // Chart 1A: 10-Year Enrollment by Grade Band
    const bands = [
      { key: "k5",   name: "Elementary (K–5)", color: T.apricotBar },
      { key: "m68",  name: "Middle (6–8)",     color: T.slateBar },
      { key: "h912", name: "High (9–12)",      color: "#3F3F46" }
    ];
    document.getElementById("v1-trend-legend").innerHTML = bands.map(b =>
      `<span class="ode-leg-item"><span class="ode-swatch" style="background:${b.color};opacity:${T.alpha}"></span>${b.name}</span>`
    ).join("");

    const series = bands.map(b => {
      const baseVal = yrTotals[bIdx][b.key];
      const vals = yrTotals.map(y => {
        if (y[b.key] <= 0) return null;
        return state.trendMode === "indexed"
          ? (baseVal > 0 ? ((y[b.key] - baseVal) / baseVal) * 100 : null)
          : y[b.key];
      });
      const tips = yrTotals.map((y, i) => {
        const v = y[b.key];
        const ch = baseVal > 0 ? ` (${fmtSignedPct((v - baseVal) / baseVal)} vs. ${state.baselineYr})` : "";
        return `<b>${b.name} (${YEARS[i]})</b><br>Students: ${fmtInt(v)}${ch}`;
      });
      return { name: b.name, color: b.color, values: vals, tips };
    });

    renderMultiLineSVG(document.getElementById("v1-chart-trend"), series, YEARS, {
      isPct: state.trendMode === "indexed",
      zeroLine: state.trendMode === "indexed",
      nonNeg: state.trendMode !== "indexed"
    });

    // School comparison rows (used for both Chart 1B and Table 1C)
    const schRows = [];
    sc.forEach(s => {
      const rb = getYrRow(s, bIdx);
      const rc = getYrRow(s, CURR_IDX);
      const baseE = rb ? rb[1] : null;
      const currE = rc ? rc[1] : null;
      if (baseE == null && currE == null) return;
      const ch = (baseE != null && currE != null) ? currE - baseE
        : (baseE != null && currE == null) ? -baseE : null;
      const p = (baseE != null && baseE > 0 && ch != null) ? ch / baseE : null;
      const nGrd = s.g25 ? s.g25.filter(v => v > 0).length : 0;
      const avgPerGrd = (currE > 0 && nGrd > 0) ? +(currE / nGrd).toFixed(1) : null;
      const status = (currE != null && currE > 0) ? "Open (2025-26)"
        : (s.note25 && s.note25 !== "Reported") ? s.note25
        : (currE == null && baseE != null) ? "Closed / Not Listed" : "Inactive";
      schRows.push({
        id: s.s, name: s.n, level: s.lv, simple: s.lvs, span: s.sp,
        base: baseE, curr: currE, diff: ch, pct: p, avgGrd: avgPerGrd, status
      });
    });

    // Chart 1B: School-by-school diverging bar chart (top 25 declines + 10 gains if > 35)
    let plotSch = schRows.filter(r => r.pct != null).sort((a, b) => a.pct - b.pct);
    if (plotSch.length > 35) {
      const heads = plotSch.slice(0, 25);
      const tails = plotSch.slice(-10);
      const seen = new Set();
      plotSch = heads.concat(tails).filter(r => !seen.has(r.id) && seen.add(r.id)).sort((a, b) => a.pct - b.pct);
    }
    document.getElementById("v1-bar-title").textContent =
      `School-by-School Change (${state.baselineYr} to 2025–26)` + (schRows.filter(r => r.pct != null).length > 35 ? " — Steepest Declines & Largest Gains" : "");

    renderDivergingBarsSVG(document.getElementById("v1-chart-schools"), plotSch.map(r => ({
      label: r.name,
      val: r.pct * 100,
      tip: `<b>${esc(r.name)}</b> (${esc(r.level)}, Grades ${esc(r.span)})<br>${state.baselineYr}: ${fmtInt(r.base)} · 2025–26: ${r.curr == null ? "0 (Closed)" : fmtInt(r.curr)}<br>Change: <b>${fmtSignedInt(r.diff)} (${fmtSignedPct(r.pct)})</b><br>Avg/Grade: ${r.avgGrd ?? "N/A"} · ${esc(r.status)}`
    })));

    // Table 1C
    renderSortableTable("v1-table", schRows, [
      { key: "name",   label: "School" },
      { key: "level",  label: "Level" },
      { key: "span",   label: "Grades" },
      { key: "base",   label: state.baselineYr, num: true, fmt: fmtInt },
      { key: "curr",   label: "2025–26", num: true, fmt: v => v == null ? "0" : fmtInt(v) },
      { key: "diff",   label: "Change", num: true, fmt: fmtSignedInt },
      { key: "pct",    label: "% Change", num: true, fmt: fmtSignedPct, colorFn: v => v < 0 ? T.apricot : T.slate },
      { key: "avgGrd", label: "Avg / Grade", num: true, fmt: v => v == null ? "—" : v.toFixed(1) },
      { key: "status", label: "Status" }
    ], "distSchools", () => {
      downloadCSV(
        `${dist.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_schools_2025_26.csv`,
        ["School", "Level", "Grades", state.baselineYr, "2025-26", "Change", "Pct_Change", "Avg_Per_Grade", "Status"],
        schRows.map(r => [r.name, r.level, r.span, r.base ?? "", r.curr ?? 0, r.diff ?? "", r.pct != null ? (r.pct * 100).toFixed(1) + "%" : "", r.avgGrd ?? "", r.status])
      );
    });
  }

  // =========================================================================
  // VIEW 2: COHORT WAVE
  // =========================================================================
  function renderView2() {
    const T = theme();
    const dist = currentDistrictObj();
    const isState = state.waveScope === "STATEWIDE";
    const sc = scopedSchools(isState ? null : state.districtId);
    const scopeLabel = isState ? "Entire State of Oregon" : `${dist.name} (${dist.county} County)`;

    const yrK = YEARS.map(() => 0), yr12 = YEARS.map(() => 0);
    const gBase = new Array(13).fill(0), gCurr = new Array(13).fill(0);
    const bKey = baseGKey();

    sc.forEach(s => {
      s.yr.forEach(r => { yrK[r[0]] += r[5]; yr12[r[0]] += r[6]; });
      if (s[bKey]) for (let g = 0; g < 13; g++) gBase[g] += s[bKey][g];
      if (s.g25)   for (let g = 0; g < 13; g++) gCurr[g] += s.g25[g];
    });

    const gapNow = yrK[CURR_IDX] - yr12[CURR_IDX];
    document.getElementById("v2-story").innerHTML =
      `<strong>Demographic Pipeline (${esc(scopeLabel)}):</strong> In Fall 2025–26, there are <strong>${fmtInt(yrK[CURR_IDX])}</strong> incoming Kindergarteners compared to <strong>${fmtInt(yr12[CURR_IDX])}</strong> graduating 12th graders — a replacement gap of <strong class="${gapNow < 0 ? "hl" : "sl"}">${fmtSignedInt(gapNow)} students per year</strong>.`;

    document.getElementById("v2-gap-legend").innerHTML = `
      <span class="ode-leg-item"><span class="ode-swatch" style="background:${T.slateBar};opacity:${T.alpha}"></span>Graduating Seniors (Grade 12)</span>
      <span class="ode-leg-item"><span class="ode-swatch" style="background:${T.apricotBar};opacity:${T.alpha}"></span>Incoming Kindergartners (Grade K)</span>`;

    renderMultiLineSVG(document.getElementById("v2-chart-gap"), [
      {
        name: "Grade 12", color: T.slateBar, values: yr12,
        tips: YEARS.map((y, i) => `<b>Grade 12 (${y})</b><br>${fmtInt(yr12[i])} students`)
      },
      {
        name: "Kindergarten", color: T.apricotBar, values: yrK,
        tips: YEARS.map((y, i) => `<b>Kindergarten (${y})</b><br>${fmtInt(yrK[i])} students<br>Gap (K − 12): <b>${fmtSignedInt(yrK[i] - yr12[i])}</b>`)
      }
    ], YEARS, { nonNeg: true, fillBetween: true });

    // Grade Staircase (K at top down to Grade 12)
    const elStair = document.getElementById("v2-chart-stair");
    if (state.stairMode === "pct") {
      document.getElementById("v2-stair-legend").innerHTML = `
        <span class="ode-leg-item"><span class="ode-swatch" style="background:${T.apricotBar};opacity:${T.alpha}"></span>Fewer students than ${state.baselineYr}</span>
        <span class="ode-leg-item"><span class="ode-swatch" style="background:${T.slateBar};opacity:${T.alpha}"></span>More students than ${state.baselineYr}</span>`;
      const rows = GRADE_LABELS.map((gl, g) => {
        const p = gBase[g] > 0 ? ((gCurr[g] - gBase[g]) / gBase[g]) * 100 : 0;
        return {
          label: "Grade " + gl,
          val: p,
          tip: `<b>Grade ${gl}</b><br>${state.baselineYr}: ${fmtInt(gBase[g])}<br>2025–26: ${fmtInt(gCurr[g])}<br>Change: <b>${fmtSignedInt(gCurr[g] - gBase[g])} (${fmtSignedPct(p / 100)})</b>`
        };
      });
      renderDivergingBarsSVG(elStair, rows);
    } else {
      document.getElementById("v2-stair-legend").innerHTML = `
        <span class="ode-leg-item"><span class="ode-swatch" style="background:${T.context}"></span>${state.baselineYr} Baseline</span>
        <span class="ode-leg-item"><span class="ode-swatch" style="background:${T.apricotBar};opacity:${T.alpha}"></span>2025–26 Elementary (K–5)</span>
        <span class="ode-leg-item"><span class="ode-swatch" style="background:${T.slateBar};opacity:${T.alpha}"></span>2025–26 Middle &amp; High (6–12)</span>`;
      const W = 680, rowH = 28, m = { t: 10, r: 65, b: 28, l: 74 };
      const H = m.t + m.b + 13 * rowH, pw = W - m.l - m.r;
      const xMax = Math.max(1, ...gBase, ...gCurr) * 1.08;
      const xS = (v) => m.l + (v / xMax) * pw;
      let svg = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
      for (let t = 0; t <= 4; t++) {
        const v = (t / 4) * xMax, x = xS(v);
        svg += `<line x1="${x}" y1="${m.t}" x2="${x}" y2="${H - m.b}" stroke="#ECECEE" stroke-width="1"/>`;
        svg += `<text x="${x}" y="${H - 8}" text-anchor="middle" font-size="11" fill="${T.muted}">${fmtInt(v)}</text>`;
      }
      GRADE_LABELS.forEach((gl, g) => {
        const y = m.t + g * rowH;
        const fill = g <= 5 ? T.apricotBar : T.slateBar;
        const tipTxt = `<b>Grade ${gl}</b><br>${state.baselineYr}: ${fmtInt(gBase[g])}<br>2025–26: ${fmtInt(gCurr[g])}<br>Change: <b>${fmtSignedInt(gCurr[g] - gBase[g])}</b>`;
        svg += `<text x="${m.l - 8}" y="${y + 17}" text-anchor="end" font-size="11.5" font-weight="600" fill="${T.ink}" pointer-events="none">Grade ${gl}</text>`;
        svg += `<rect x="${m.l}" y="${y + 3}" width="${Math.max(0, xS(gBase[g]) - m.l).toFixed(1)}" height="10" rx="2" fill="${T.context}" pointer-events="none"/>`;
        svg += `<rect x="${m.l}" y="${y + 13}" width="${Math.max(0, xS(gCurr[g]) - m.l).toFixed(1)}" height="11" rx="2" fill="${fill}" fill-opacity="${T.alpha}" pointer-events="none"/>`;
        svg += `<text x="${(xS(gCurr[g]) + 6).toFixed(1)}" y="${y + 22}" font-size="10.5" fill="${T.muted}" pointer-events="none">${fmtInt(gCurr[g])}</text>`;
        svg += `<rect class="ode-hit-row" x="0" y="${y}" width="${W}" height="${rowH}" data-tip="${esc(tipTxt)}"/>`;
      });
      svg += `</svg>`;
      elStair.innerHTML = svg;
      bindTooltips(elStair);
    }
  }

  // =========================================================================
  // VIEW 3: SCHOOL & MERGER CHECK
  // =========================================================================
  function renderView3() {
    const T = theme();
    ensureDefaultSelectedSchools();
    const dist = currentDistrictObj();
    const sc = scopedSchools(state.districtId).filter(s => getYrRow(s, CURR_IDX)?.[1] > 0)
      .sort((a, b) => a.n.localeCompare(b.n));

    // Render school chips
    const q = state.schoolSearch.toLowerCase();
    const picker = document.getElementById("v3-picker");
    picker.innerHTML = sc.filter(s => !q || s.n.toLowerCase().includes(q)).map(s => {
      const sel = state.selectedSchools.includes(s.s);
      const enr = getYrRow(s, CURR_IDX)?.[1] || 0;
      return `<button type="button" class="ode-chip ${sel ? "selected" : ""}" data-sid="${esc(s.s)}">${esc(s.n)} (${fmtInt(enr)})</button>`;
    }).join("") || `<span style="font-size:0.84rem;color:${T.muted};">No matching active schools in this district.</span>`;

    picker.querySelectorAll(".ode-chip").forEach(btn => {
      btn.addEventListener("click", () => {
        const sid = btn.getAttribute("data-sid");
        if (state.selectedSchools.includes(sid)) {
          if (state.selectedSchools.length > 1) {
            state.selectedSchools = state.selectedSchools.filter(x => x !== sid);
          }
        } else {
          if (state.selectedSchools.length >= 3) state.selectedSchools.shift();
          state.selectedSchools.push(sid);
        }
        renderView3();
      });
    });

    const chosen = sc.filter(s => state.selectedSchools.includes(s.s));
    const showComb = state.showCombined && chosen.length >= 2;
    const lineColors = [T.apricotBar, T.slateBar, "#6B8E78"];

    // Viability Banner
    if (!chosen.length) {
      document.getElementById("v3-story").innerHTML = "Select 1 to 3 schools above to inspect grade sizes and demographics.";
      return;
    }
    const combG = new Array(13).fill(0);
    chosen.forEach(s => { if (s.g25) for (let g = 0; g < 13; g++) combG[g] += s.g25[g]; });
    const combActiveGrades = combG.filter(v => v > 0).length || 1;
    const combTotal = combG.reduce((a, b) => a + b, 0);
    const combAvg = combTotal / combActiveGrades;

    const parts = chosen.map(s => {
      const tot = getYrRow(s, CURR_IDX)?.[1] || 0;
      const ng = s.g25 ? s.g25.filter(v => v > 0).length : 1;
      const avg = tot / (ng || 1);
      return `<strong>${esc(s.n)}</strong> (${fmtInt(tot)} students, ~${avg.toFixed(0)}/grade)`;
    });
    document.getElementById("v3-story").innerHTML =
      `Inspecting ${parts.join(" + ")}.` +
      (showComb ? ` <strong>If consolidated:</strong> combined enrollment would be <strong>${fmtInt(combTotal)} students</strong> averaging <strong>~${combAvg.toFixed(0)} students/grade</strong> (compared to the ~45 students/grade two-classroom benchmark).` : "");

    // Chart 3A: 10-Year Enrollment History
    const histSeries = chosen.map((s, idx) => {
      const vals = YEARS.map((_, yi) => getYrRow(s, yi)?.[1] ?? null);
      return { name: s.n, color: lineColors[idx % 3], values: vals };
    });
    if (showComb) {
      const cVals = YEARS.map((_, yi) => {
        let sum = 0, any = false;
        chosen.forEach(s => { const r = getYrRow(s, yi); if (r) { sum += r[1]; any = true; } });
        return any ? sum : null;
      });
      histSeries.push({ name: "Combined Scenario", color: T.ink, values: cVals, dashed: true, width: 2.2, opacity: 0.9 });
    }
    document.getElementById("v3-hist-legend").innerHTML = histSeries.map(s =>
      `<span class="ode-leg-item"><span class="ode-swatch" style="background:${s.color};opacity:${s.opacity || T.alpha}"></span>${esc(s.name)}</span>`
    ).join("");
    renderMultiLineSVG(document.getElementById("v3-chart-hist"), histSeries, YEARS, { nonNeg: true });

    // Chart 3B: 2025-26 Students per Grade with 45-student benchmark line
    const activeGradeIdxs = [];
    for (let g = 0; g < 13; g++) {
      if (chosen.some(s => (s.g25?.[g] || 0) > 0)) activeGradeIdxs.push(g);
    }
    const elGrd = document.getElementById("v3-chart-grades");
    if (!activeGradeIdxs.length) {
      elGrd.innerHTML = `<p style="color:${T.muted};font-size:0.86rem;">No 2025–26 grade data available.</p>`;
    } else {
      const W = 620, H = 310, m = { t: 22, r: 20, b: 36, l: 46 };
      const pw = W - m.l - m.r, ph = H - m.t - m.b;
      let yMax = 55;
      activeGradeIdxs.forEach(g => {
        if (showComb) yMax = Math.max(yMax, combG[g]);
        chosen.forEach(s => { yMax = Math.max(yMax, s.g25?.[g] || 0); });
      });
      yMax *= 1.12;
      const yS = (v) => m.t + ph - (v / yMax) * ph;
      const slotW = pw / activeGradeIdxs.length;

      let svg = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
      for (let t = 0; t <= 4; t++) {
        const v = (t / 4) * yMax, y = yS(v);
        svg += `<line x1="${m.l}" y1="${y}" x2="${W - m.r}" y2="${y}" stroke="#ECECEE"/>`;
        svg += `<text x="${m.l - 6}" y="${y + 4}" text-anchor="end" font-size="11" fill="${T.muted}">${fmtInt(v)}</text>`;
      }
      // 45-student dotted benchmark
      const y45 = yS(45);
      svg += `<line x1="${m.l}" y1="${y45}" x2="${W - m.r}" y2="${y45}" stroke="${T.ink}" stroke-width="1.3" stroke-dasharray="4,3"/>`;
      svg += `<text x="${W - m.r}" y="${y45 - 5}" text-anchor="end" font-size="10.5" font-weight="600" fill="${T.ink}">~45 / grade (2 classrooms)</text>`;

      activeGradeIdxs.forEach((g, idx) => {
        const x0 = m.l + idx * slotW;
        svg += `<text x="${(x0 + slotW / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="11" fill="${T.muted}">Gr ${GRADE_LABELS[g]}</text>`;
        if (showComb) {
          // Stacked bars showing how the combined grade reaches total
          const bw = Math.min(34, slotW * 0.62);
          const bx = x0 + (slotW - bw) / 2;
          let acc = 0;
          chosen.forEach((s, si) => {
            const v = s.g25?.[g] || 0;
            if (v <= 0) return;
            const yTop = yS(acc + v), yBot = yS(acc);
            const tipTxt = `<b>Grade ${GRADE_LABELS[g]} — ${esc(s.n)}</b><br>School: ${fmtInt(v)} students<br>Combined total: <b>${fmtInt(combG[g])}</b>`;
            svg += `<rect x="${bx.toFixed(1)}" y="${yTop.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, yBot - yTop).toFixed(1)}" fill="${lineColors[si % 3]}" fill-opacity="${T.alpha}" stroke="#fff" stroke-width="0.8" data-tip="${esc(tipTxt)}" style="cursor:pointer"/>`;
            acc += v;
          });
        } else {
          // Grouped side-by-side bars
          const bw = Math.min(24, (slotW * 0.76) / chosen.length);
          const startX = x0 + (slotW - bw * chosen.length) / 2;
          chosen.forEach((s, si) => {
            const v = s.g25?.[g] || 0;
            const yTop = yS(v), yBot = yS(0);
            const tipTxt = `<b>Grade ${GRADE_LABELS[g]} — ${esc(s.n)}</b><br>${fmtInt(v)} students`;
            svg += `<rect x="${(startX + si * bw).toFixed(1)}" y="${yTop.toFixed(1)}" width="${Math.max(2, bw - 2).toFixed(1)}" height="${Math.max(0, yBot - yTop).toFixed(1)}" rx="2" fill="${lineColors[si % 3]}" fill-opacity="${T.alpha}" data-tip="${esc(tipTxt)}" style="cursor:pointer"/>`;
          });
        }
      });
      svg += `</svg>`;
      elGrd.innerHTML = svg;
      bindTooltips(elGrd);
    }

    // Chart 3C: Demographics 100% stacked horizontal bars
    const distRace = new Array(7).fill(0);
    sc.forEach(s => { if (s.r25) for (let i = 0; i < 7; i++) distRace[i] += s.r25[i]; });
    const demoRows = chosen.map(s => ({ label: s.n, counts: s.r25 || new Array(7).fill(0) }));
    if (showComb) {
      const combR = new Array(7).fill(0);
      chosen.forEach(s => { if (s.r25) for (let i = 0; i < 7; i++) combR[i] += s.r25[i]; });
      demoRows.push({ label: "Combined Scenario", counts: combR, bold: true });
    }
    demoRows.push({ label: dist.name + " (Overall)", counts: distRace, bold: true });

    document.getElementById("v3-demo-legend").innerHTML = RACE_LABELS.map((rl, i) =>
      `<span class="ode-leg-item"><span class="ode-swatch" style="background:${RACE_COLORS[i]};opacity:${T.alpha}"></span>${rl}</span>`
    ).join("");

    const W = 720, rowH = 34, m = { t: 8, r: 18, b: 26, l: 210 };
    const H = m.t + m.b + demoRows.length * rowH, pw = W - m.l - m.r;
    let dsvg = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
    [0, 25, 50, 75, 100].forEach(p => {
      const x = m.l + (p / 100) * pw;
      dsvg += `<text x="${x}" y="${H - 6}" text-anchor="middle" font-size="11" fill="${T.muted}">${p}%</text>`;
    });
    demoRows.forEach((r, ri) => {
      const y = m.t + ri * rowH;
      const tot = r.counts.reduce((a, b) => a + b, 0) || 1;
      dsvg += `<text x="${m.l - 10}" y="${y + 20}" text-anchor="end" font-size="11.5" font-weight="${r.bold ? 700 : 500}" fill="${T.ink}">${esc(trunc(r.label, 30))}</text>`;
      let xAcc = m.l;
      r.counts.forEach((cnt, ci) => {
        const frac = cnt / tot;
        const w = frac * pw;
        if (w > 0.4) {
          const tipTxt = `<b>${esc(r.label)}</b><br>${RACE_LABELS[ci]}: <b>${fmtPct(frac)}</b> (${fmtInt(cnt)} students)`;
          dsvg += `<rect x="${xAcc.toFixed(1)}" y="${y + 5}" width="${w.toFixed(1)}" height="${rowH - 12}" fill="${RACE_COLORS[ci]}" fill-opacity="${T.alpha}" stroke="#fff" stroke-width="0.8" data-tip="${esc(tipTxt)}" style="cursor:pointer"/>`;
        }
        xAcc += w;
      });
    });
    dsvg += `</svg>`;
    const elDemo = document.getElementById("v3-chart-demo");
    elDemo.innerHTML = dsvg;
    bindTooltips(elDemo);
  }

  // =========================================================================
  // VIEW 4: STATEWIDE & CLOSURES
  // =========================================================================
  function renderView4() {
    const T = theme();
    const sc = scopedSchools(null);
    const bIdx = baseIdx();
    const distMeta = new Map(DATA.districts.map(d => [d.id, d]));

    const agg = new Map();
    sc.forEach(s => {
      const dm = distMeta.get(s.d);
      if (!dm || dm.type !== "School District") return;
      if (!agg.has(s.d)) {
        agg.set(s.d, {
          id: s.d, name: dm.name, county: dm.county,
          base: 0, curr: 0, baseK5: 0, currK5: 0, schools: 0, gk: 0, g12: 0
        });
      }
      const a = agg.get(s.d);
      const rb = getYrRow(s, bIdx);
      const rc = getYrRow(s, CURR_IDX);
      if (rb) { a.base += rb[1]; a.baseK5 += rb[2]; }
      if (rc) {
        a.curr += rc[1]; a.currK5 += rc[2]; a.gk += rc[5]; a.g12 += rc[6];
        if (rc[1] > 0) a.schools++;
      }
    });

    const minSize = Math.max(10, state.stateMinSize);
    const allJoined = Array.from(agg.values()).filter(a => a.base > 0 && a.curr > 0);
    const nCensored = allJoined.filter(a => a.base < 10).length;
    const dists = allJoined.filter(a => a.base >= minSize).map(a => ({
      ...a,
      diff: a.curr - a.base,
      pct: (a.curr - a.base) / a.base,
      k5Pct: a.baseK5 > 0 ? (a.currK5 - a.baseK5) / a.baseK5 : null,
      kGap: a.gk - a.g12
    }));

    const nDecl = dists.filter(d => d.pct < 0).length;
    const sortedPcts = dists.map(d => d.pct).sort((a, b) => a - b);
    const medPct = sortedPcts.length ? sortedPcts[Math.floor(sortedPcts.length / 2)] : null;

    document.getElementById("v4-kpis").innerHTML = `
      <div class="ode-kpi accent">
        <div class="ode-kpi-lbl">Districts Declining</div>
        <div class="ode-kpi-val neg">${nDecl} of ${dists.length}</div>
        <div class="ode-kpi-sub">${dists.length ? fmtPct(nDecl / dists.length, 0) : "—"} lost students since ${state.baselineYr}</div>
      </div>
      <div class="ode-kpi ${medPct < 0 ? "accent" : ""}">
        <div class="ode-kpi-lbl">Median District Change</div>
        <div class="ode-kpi-val ${medPct < 0 ? "neg" : "pos"}">${fmtSignedPct(medPct)}</div>
        <div class="ode-kpi-sub">Among districts with ${fmtInt(minSize)}+ baseline students</div>
      </div>
      <div class="ode-kpi">
        <div class="ode-kpi-lbl">Official Closures &amp; Mergers</div>
        <div class="ode-kpi-val">${DATA.closures.length}</div>
        <div class="ode-kpi-sub">ODE status notes recorded (2016–17 to 2025–26)</div>
      </div>`;

    document.getElementById("v4-scatter-note").textContent =
      `Each dot is an Oregon school district (${nCensored} districts with <10 students in ${state.baselineYr} censored). Your selected district is outlined in black.`;

    // Scatter SVG (log10 x-axis vs % change y-axis)
    const elScat = document.getElementById("v4-chart-scatter");
    if (!dists.length) {
      elScat.innerHTML = `<p style="color:${T.muted};">No districts match this size filter.</p>`;
    } else {
      const W = 740, H = 350, m = { t: 18, r: 22, b: 44, l: 58 };
      const pw = W - m.l - m.r, ph = H - m.t - m.b;
      const lxVals = dists.map(d => Math.log10(Math.max(10, d.curr)));
      const xMin = Math.floor(Math.min(...lxVals) * 2) / 2;
      const xMax = Math.ceil(Math.max(...lxVals) * 2) / 2;
      let yMin = Math.min(-10, ...dists.map(d => d.pct * 100));
      let yMax = Math.max(10, ...dists.map(d => d.pct * 100));
      const yPad = (yMax - yMin) * 0.08;
      yMin -= yPad; yMax += yPad;

      const xS = (v) => m.l + ((Math.log10(Math.max(10, v)) - xMin) / (xMax - xMin || 1)) * pw;
      const yS = (v) => m.t + ph - ((v - yMin) / (yMax - yMin || 1)) * ph;

      let svg = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
      for (let t = 0; t <= 4; t++) {
        const v = yMin + (t / 4) * (yMax - yMin), y = yS(v);
        svg += `<line x1="${m.l}" y1="${y}" x2="${W - m.r}" y2="${y}" stroke="#ECECEE"/>`;
        svg += `<text x="${m.l - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${T.muted}">${v >= 0 ? "+" : ""}${v.toFixed(0)}%</text>`;
      }
      [10, 50, 100, 500, 1000, 5000, 10000, 50000].forEach(tk => {
        const lx = Math.log10(tk);
        if (lx < xMin || lx > xMax) return;
        const x = xS(tk);
        svg += `<line x1="${x}" y1="${m.t}" x2="${x}" y2="${H - m.b}" stroke="#F4F4F5"/>`;
        svg += `<text x="${x}" y="${H - 22}" text-anchor="middle" font-size="11" fill="${T.muted}">${fmtInt(tk)}</text>`;
      });
      svg += `<text x="${m.l + pw / 2}" y="${H - 4}" text-anchor="middle" font-size="11" fill="${T.muted}">2025–26 District Enrollment (Log Scale)</text>`;
      const y0 = yS(0);
      svg += `<line x1="${m.l}" y1="${y0}" x2="${W - m.r}" y2="${y0}" stroke="${T.slate}" stroke-width="1.3" stroke-dasharray="4,3"/>`;

      // Draw unselected dots first, then selected district on top
      const ordered = dists.slice().sort((a, b) => (a.id === state.districtId ? 1 : 0) - (b.id === state.districtId ? 1 : 0));
      ordered.forEach(d => {
        const isSel = d.id === state.districtId;
        const fill = d.pct < 0 ? T.apricotBar : T.slateBar;
        const tipTxt = `<b>${esc(d.name)}</b> (${esc(d.county)} County)<br>${state.baselineYr}: ${fmtInt(d.base)} · 2025–26: ${fmtInt(d.curr)}<br>Overall: <b>${fmtSignedInt(d.diff)} (${fmtSignedPct(d.pct)})</b><br>K–5 Change: ${fmtSignedPct(d.k5Pct)} · Active Schools: ${d.schools}`;
        const cx = xS(d.curr).toFixed(1), cy = yS(d.pct * 100).toFixed(1);
        svg += `<circle cx="${cx}" cy="${cy}" r="${isSel ? 7.5 : 5}" fill="${fill}" fill-opacity="${isSel ? 1 : T.alpha}" stroke="${isSel ? T.ink : "#fff"}" stroke-width="${isSel ? 2.2 : 1}" pointer-events="none"/>`;
        svg += `<circle cx="${cx}" cy="${cy}" r="11" fill="transparent" data-tip="${esc(tipTxt)}" style="cursor:pointer"/>`;
      });
      svg += `</svg>`;
      elScat.innerHTML = svg;
      bindTooltips(elScat);
    }

    // Sub-tab tables
    document.getElementById("v4-panel-districts").style.display = state.v4Subtab === "districts" ? "block" : "none";
    document.getElementById("v4-panel-closures").style.display = state.v4Subtab === "closures" ? "block" : "none";

    renderSortableTable("v4-table-districts", dists, [
      { key: "name",    label: "District" },
      { key: "county",  label: "County" },
      { key: "base",    label: state.baselineYr, num: true, fmt: fmtInt },
      { key: "curr",    label: "2025–26", num: true, fmt: fmtInt },
      { key: "diff",    label: "Change", num: true, fmt: fmtSignedInt },
      { key: "pct",     label: "% Change", num: true, fmt: fmtSignedPct, colorFn: v => v < 0 ? T.apricot : T.slate },
      { key: "k5Pct",   label: "K–5 %", num: true, fmt: fmtSignedPct, colorFn: v => v < 0 ? T.apricot : T.slate },
      { key: "kGap",    label: "K − 12 Gap", num: true, fmt: fmtSignedInt },
      { key: "schools", label: "Schools", num: true, fmt: fmtInt }
    ], "stateDists", () => {
      downloadCSV(
        "oregon_all_districts_enrollment_2025_26.csv",
        ["District", "County", state.baselineYr, "2025-26", "Change", "Pct_Change", "K5_Pct_Change", "K_Minus_12", "Active_Schools"],
        dists.map(d => [d.name, d.county, d.base, d.curr, d.diff, (d.pct * 100).toFixed(1) + "%", d.k5Pct != null ? (d.k5Pct * 100).toFixed(1) + "%" : "", d.kGap, d.schools])
      );
    });

    renderSortableTable("v4-table-closures", DATA.closures, [
      { key: "yr",     label: "School Year" },
      { key: "county", label: "County" },
      { key: "dist",   label: "District" },
      { key: "school", label: "School" },
      { key: "level",  label: "Level" },
      { key: "prior",  label: "Prior-Yr Enr", num: true, fmt: v => v == null ? "—" : fmtInt(v) },
      { key: "note",   label: "Official ODE Status Note" }
    ], "closures", () => {
      downloadCSV(
        "oregon_ode_closures_mergers_2016_2026.csv",
        ["School_Year", "County", "District", "School", "Level", "Prior_Year_Enrollment", "ODE_Status_Note"],
        DATA.closures.map(c => [c.yr, c.county, c.dist, c.school, c.level, c.prior ?? "", c.note])
      );
    });
  }

  // =========================================================================
  // Reusable Searchable & Sortable Table
  // =========================================================================
  function renderSortableTable(containerId, rows, cols, stateKey, onDownload) {
    const host = document.getElementById(containerId);
    const q = (state.search[stateKey] || "").toLowerCase();
    const s = state.sort[stateKey];

    const filtered = rows.filter(r => !q || cols.some(c => String(r[c.key] ?? "").toLowerCase().includes(q)));
    const sorted = filtered.slice().sort((a, b) => {
      const va = a[s.col], vb = b[s.col];
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      return (typeof va === "number" && typeof vb === "number")
        ? (va - vb) * s.dir
        : String(va).localeCompare(String(vb)) * s.dir;
    });

    // Preserve search box focus if already mounted
    let tblBody = host.querySelector("tbody");
    if (!tblBody) {
      host.innerHTML = `
        <div class="ode-table-tools">
          <input type="text" class="ode-table-search" placeholder="Search table…" value="${esc(state.search[stateKey])}"/>
          <button type="button" class="ode-btn ode-dl-btn">⬇ Download CSV</button>
        </div>
        <div class="ode-table-scroll">
          <table class="ode-table">
            <thead><tr></tr></thead>
            <tbody></tbody>
          </table>
        </div>`;
      host.querySelector(".ode-table-search").addEventListener("input", (e) => {
        state.search[stateKey] = e.target.value;
        renderSortableTable(containerId, rows, cols, stateKey, onDownload);
      });
    }
    const dlBtn = host.querySelector(".ode-dl-btn");
    dlBtn.onclick = onDownload;

    const trHead = host.querySelector("thead tr");
    trHead.innerHTML = cols.map(c => {
      const arrow = s.col === c.key ? (s.dir === 1 ? " ▲" : " ▼") : "";
      return `<th class="${c.num ? "num" : ""}" data-col="${c.key}">${esc(c.label)}${arrow}</th>`;
    }).join("");
    trHead.querySelectorAll("th").forEach(th => {
      th.addEventListener("click", () => {
        const col = th.getAttribute("data-col");
        if (s.col === col) s.dir *= -1; else { s.col = col; s.dir = 1; }
        renderSortableTable(containerId, rows, cols, stateKey, onDownload);
      });
    });

    host.querySelector("tbody").innerHTML = sorted.map(r => `<tr>${cols.map(c => {
      const raw = r[c.key];
      const txt = c.fmt ? c.fmt(raw) : (raw ?? "—");
      const sty = (c.colorFn && raw != null) ? `style="color:${c.colorFn(raw)};font-weight:600;"` : "";
      return `<td class="${c.num ? "num" : ""}" ${sty}>${esc(txt)}</td>`;
    }).join("")}</tr>`).join("") || `<tr><td colspan="${cols.length}" style="text-align:center;padding:1rem;color:#71717A;">No matching rows.</td></tr>`;
  }

  // =========================================================================
  // Master Render & Event Wiring
  // =========================================================================
  function populateDistrictSelect() {
    const sel = document.getElementById("ode-district-select");
    const q = state.distSearch.toLowerCase();
    const list = DATA.districts.filter(d =>
      !q || d.name.toLowerCase().includes(q) || d.county.toLowerCase().includes(q) || d.id === state.districtId
    );
    sel.innerHTML = list.map(d =>
      `<option value="${esc(d.id)}" ${d.id === state.districtId ? "selected" : ""}>${esc(d.name)} (${esc(d.county)} County)</option>`
    ).join("");
  }

  function renderActive() {
    tip.style.opacity = "0";
    if (state.activeTab === "v1") renderView1();
    if (state.activeTab === "v2") renderView2();
    if (state.activeTab === "v3") renderView3();
    if (state.activeTab === "v4") renderView4();
  }

  function init() {
    populateDistrictSelect();

    document.getElementById("ode-district-search").addEventListener("input", (e) => {
      state.distSearch = e.target.value;
      populateDistrictSelect();
    });
    document.getElementById("ode-district-select").addEventListener("change", (e) => {
      state.districtId = e.target.value;
      state.selectedSchools = [];
      renderActive();
    });
    document.querySelectorAll('input[name="ode-baseline"]').forEach(r => {
      r.addEventListener("change", (e) => { state.baselineYr = e.target.value; renderActive(); });
    });
    document.getElementById("ode-inc-charter").addEventListener("change", (e) => { state.incCharter = e.target.checked; renderActive(); });
    document.getElementById("ode-inc-virtual").addEventListener("change", (e) => { state.incVirtual = e.target.checked; renderActive(); });
    document.getElementById("ode-inc-programs").addEventListener("change", (e) => { state.incPrograms = e.target.checked; renderActive(); });

    function switchTab(tabId, scrollUp = false) {
      state.activeTab = tabId;
      document.querySelectorAll(".ode-tab-btn").forEach(b => b.classList.toggle("active", b.getAttribute("data-tab") === tabId));
      document.querySelectorAll(".ode-panel").forEach(p => p.classList.toggle("active", p.id === "panel-" + tabId));
      renderActive();
      if (scrollUp) {
        document.getElementById("ode-top")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }

    document.querySelectorAll(".ode-tab-btn").forEach(btn => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab"), false));
    });
    document.querySelectorAll(".ode-next-btn").forEach(btn => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-goto"), true));
    });

    document.querySelectorAll('input[name="v1-trend-mode"]').forEach(r => {
      r.addEventListener("change", (e) => { state.trendMode = e.target.value; renderView1(); });
    });
    document.querySelectorAll('input[name="v2-scope"]').forEach(r => {
      r.addEventListener("change", (e) => { state.waveScope = e.target.value; renderView2(); });
    });
    document.querySelectorAll('input[name="v2-stair-mode"]').forEach(r => {
      r.addEventListener("change", (e) => { state.stairMode = e.target.value; renderView2(); });
    });
    document.getElementById("v3-school-search").addEventListener("input", (e) => {
      state.schoolSearch = e.target.value;
      renderView3();
    });
    document.getElementById("v3-show-combined").addEventListener("change", (e) => {
      state.showCombined = e.target.checked;
      renderView3();
    });
    document.getElementById("v4-min-size").addEventListener("change", (e) => {
      state.stateMinSize = parseInt(e.target.value, 10) || 10;
      renderView4();
    });
    document.querySelectorAll(".ode-subtab-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        state.v4Subtab = btn.getAttribute("data-sub");
        document.querySelectorAll(".ode-subtab-btn").forEach(b => b.classList.toggle("active", b === btn));
        renderView4();
      });
    });

    renderActive();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
