/* ==========================================================================
   dashboard.js — Oregon Unemployment & Labor Force Core Tracker
   Pure display layer over R-computed window.UNEMP_DATA (unemp_bundle.js).
   Zero statistical formulas are computed in JavaScript.
   ========================================================================== */
(function () {
  "use strict";

  var D = window.UNEMP_DATA;
  if (!D || !Array.isArray(D.counties)) return;

  // Concrete theme hex colors (safe for SVG-to-PNG serialization)
  var C = {
    ink: "#18181B",
    muted: "#52525B",
    navy: "#1E293B",
    slate: "#475569",
    slateBar: "#94A3B8",
    apricot: "#C05621",
    apricotBar: "#E2875E",
    teal: "#3D6B7E",
    grid: "#EAE7DF",
    white: "#FFFFFF"
  };

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var state = {
    fips: D.counties.find(function (c) { return c.name === "Multnomah"; }) ? "41051" : D.counties[0].fips,
    ctyRange: "1990",
    swU3Range: "1990",
    seasOverlay: "none",
    mapMetric: "rate_12mo",
    tableSort: { key: "rate_12mo", dir: "desc" },
    tierFilter: "all",
    search: "",
    chgSort: { key: "chg_2019_pp", dir: "desc" }
  };

  // Tooltip helper
  var tt = document.createElement("div");
  tt.className = "ue-tooltip";
  document.body.appendChild(tt);

  function showTip(evt, html) {
    tt.innerHTML = html;
    tt.classList.add("visible");
    var pad = 12;
    var x = evt.clientX + pad;
    var y = evt.clientY + pad;
    var r = tt.getBoundingClientRect();
    if (x + r.width > window.innerWidth - 10) x = evt.clientX - r.width - pad;
    if (y + r.height > window.innerHeight - 10) y = evt.clientY - r.height - pad;
    tt.style.left = Math.max(8, x) + "px";
    tt.style.top = Math.max(8, y) + "px";
  }

  function hideTip() {
    tt.classList.remove("visible");
  }

  function fmtPct(v, d) {
    if (v == null || isNaN(v)) return "N/A";
    return Number(v).toFixed(d == null ? 1 : d) + "%";
  }

  function fmtSignedNum(v, d) {
    if (v == null || isNaN(v)) return "N/A";
    var n = Number(v);
    var sign = n > 0 ? "+" : (n < 0 ? "\u2212" : "");
    return sign + Math.abs(n).toFixed(d == null ? 1 : d);
  }

  function fmtSignedPP(v, d) {
    if (v == null || isNaN(v)) return "N/A";
    return fmtSignedNum(v, d) + " pct. pts.";
  }

  function fmtSignedPts(v, d) {
    if (v == null || isNaN(v)) return "N/A";
    return fmtSignedNum(v, d) + " pts";
  }

  function kpiUnit(label) {
    return '<span class="ue-kpi-unit">' + (label || "pct. pts.") + "</span>";
  }

  function fmtSignedPct(v, d) {
    if (v == null || isNaN(v)) return "N/A";
    var n = Number(v);
    var sign = n > 0 ? "+" : (n < 0 ? "\u2212" : "");
    return sign + Math.abs(n).toFixed(d == null ? 1 : d) + "%";
  }

  function fmtInt(v) {
    if (v == null || isNaN(v)) return "N/A";
    return Math.round(v).toLocaleString("en-US");
  }

  function ymLabel(ym) {
    if (!ym) return "";
    var p = ym.split("-");
    return MONTHS[parseInt(p[1], 10) - 1] + " " + p[0];
  }

  function getCounty() {
    return D.counties.find(function (c) { return c.fips === state.fips; }) || D.counties[0];
  }

  function svgEl(tag, attrs, parent) {
    var el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (attrs[k] != null) el.setAttribute(k, attrs[k]);
      });
    }
    if (parent) parent.appendChild(el);
    return el;
  }

  function buildPath(xs, ys) {
    var d = "";
    var open = false;
    for (var i = 0; i < xs.length; i++) {
      if (ys[i] == null || isNaN(ys[i])) {
        open = false;
        continue;
      }
      d += (open ? " L " : " M ") + xs[i].toFixed(1) + " " + ys[i].toFixed(1);
      open = true;
    }
    return d.trim();
  }

  function peerColor(peer) {
    if (peer === "Urban (Metropolitan)") return C.navy;
    if (peer === "Micropolitan") return C.teal;
    return C.apricotBar;
  }

  function swingColor(peer) {
    if (peer === "Rural-Frontier") return C.apricot;
    if (peer === "Micropolitan") return C.slateBar;
    return "#CBD5E1";
  }

  function updateSortHeaders(tableId, sortObj) {
    document.querySelectorAll("#" + tableId + " th.sortable").forEach(function (th) {
      th.classList.remove("sort-asc", "sort-desc");
      if (th.getAttribute("data-sort") === sortObj.key) {
        th.classList.add(sortObj.dir === "asc" ? "sort-asc" : "sort-desc");
      }
    });
  }

  // ---------------------------------------------------------------------------
  // TABS & COUNTY SELECTOR
  // ---------------------------------------------------------------------------
  function switchTab(tabId) {
    document.querySelectorAll(".ue-tab-btn").forEach(function (b) {
      var active = b.getAttribute("data-tab") === tabId;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll(".ue-panel").forEach(function (p) {
      p.classList.toggle("active", p.id === "panel-" + tabId);
    });
  }

  function initTabs() {
    document.querySelectorAll(".ue-tab-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchTab(btn.getAttribute("data-tab"));
      });
    });
  }

  function initCountySelect() {
    var sel = document.getElementById("ue-county-select");
    if (!sel) return;
    sel.innerHTML = "";
    D.counties.forEach(function (c) {
      var opt = document.createElement("option");
      opt.value = c.name;
      opt.textContent = c.name + " County";
      sel.appendChild(opt);
    });
    var cur = getCounty();
    sel.value = cur.name;
    sel.addEventListener("change", function () {
      var match = D.counties.find(function (c) { return c.name === sel.value; });
      if (match) {
        state.fips = match.fips;
        renderCountyView();
        renderTileMap();
      }
    });
  }

  function selectCountyAndJump(fips, jump) {
    var match = D.counties.find(function (c) { return c.fips === fips; });
    if (!match) return;
    state.fips = match.fips;
    var sel = document.getElementById("ue-county-select");
    if (sel) {
      sel.value = match.name;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    renderCountyView();
    renderTileMap();
    if (jump) {
      switchTab("v1");
      var topEl = document.getElementById("ue-top");
      if (topEl) topEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  // ---------------------------------------------------------------------------
  // VIEW 1: MY COUNTY
  // ---------------------------------------------------------------------------
  function renderCountyView() {
    var c = getCounty();
    var tier = D.peer_tiers.find(function (t) { return t.tier === c.peer; }) || D.peer_tiers[0];

    var badge = document.getElementById("ue-peer-badge");
    if (badge) badge.textContent = c.peer + " · " + c.region;
    var metaNote = document.getElementById("ue-county-meta");
    if (metaNote) {
      metaNote.textContent = "Pop (PSU 2026): " + fmtInt(c.pop_2026) +
        (c.small_flag ? " · Small county (<15,000)" : "") +
        " · Latest month: " + D.meta.county_latest_label;
    }

    // KPI Cards
    var kpiEl = document.getElementById("ue-county-kpis");
    if (kpiEl) {
      var gapTxt = fmtSignedPP(c.gap_state_pp, 1) + " vs. OR avg";
      kpiEl.innerHTML =
        '<div class="ue-kpi accent">' +
          '<div class="ue-kpi-label">12-Month Avg Rate</div>' +
          '<div class="ue-kpi-val">' + fmtPct(c.rate_12mo, 1) + '</div>' +
          '<div class="ue-kpi-sub">Rank #' + c.rank_12mo + ' of 36 highest · ' + gapTxt + ' (' + c.n_mo_12mo + '-mo window)</div>' +
        '</div>' +
        '<div class="ue-kpi">' +
          '<div class="ue-kpi-label">Normal Seasonal Swing</div>' +
          '<div class="ue-kpi-val">' + c.swing_pp.toFixed(1) + kpiUnit() + '</div>' +
          '<div class="ue-kpi-sub">Peak ' + MONTHS[c.peak_mo - 1] + ' to trough ' + MONTHS[c.trough_mo - 1] + ' · Tier median: ' + tier.med_swing.toFixed(1) + ' pct. pts.</div>' +
        '</div>' +
        '<div class="ue-kpi">' +
          '<div class="ue-kpi-label">Change Since 2019</div>' +
          '<div class="ue-kpi-val">' + fmtSignedNum(c.chg_2019_pp, 1) + kpiUnit() + '</div>' +
          '<div class="ue-kpi-sub">2019 avg: ' + fmtPct(c.rate_2019, 1) + ' · Tier median shift: ' + fmtSignedPP(tier.med_chg_2019, 1) + '</div>' +
        '</div>' +
        '<div class="ue-kpi">' +
          '<div class="ue-kpi-label">10-Year Labor Force</div>' +
          '<div class="ue-kpi-val">' + fmtSignedPct(c.lf_10yr_pct, 1) + '</div>' +
          '<div class="ue-kpi-sub">2015: ' + fmtInt(c.lf_2015) + ' to 2025: ' + fmtInt(c.lf_2025) + ' workers</div>' +
        '</div>';
    }

    renderCountyHistory(c);
    renderCountySeasonal(c);
    renderCountyCycles(c);
  }

  function renderCountyHistory(c) {
    var wrap = document.getElementById("ue-cty-history");
    if (!wrap) return;
    wrap.innerHTML = "";

    var title = document.getElementById("ue-hist-title");
    var sub = document.getElementById("ue-hist-sub");
    if (title) title.textContent = c.name + " County Unemployment Rate (" + state.ctyRange + "–2026)";
    if (sub) sub.textContent = "Monthly not seasonally adjusted rates and trailing 12-month average compared with Oregon statewide.";

    var startYM = state.ctyRange + "-01";
    var idxs = [];
    for (var i = 0; i < D.dates_cty.length; i++) {
      if (D.dates_cty[i] >= startYM) idxs.push(i);
    }

    var stMap = Object.create(null);
    D.state_monthly.dates.forEach(function (d, k) { stMap[d] = D.state_monthly.or_nsa[k]; });

    var W = 820, H = 310, ml = 46, mr = 20, mt = 18, mb = 32;
    var pw = W - ml - mr, ph = H - mt - mb;

    var maxY = 12;
    idxs.forEach(function (idx) {
      var v1 = c.series[idx];
      var v2 = stMap[D.dates_cty[idx]];
      if (v1 != null && v1 > maxY) maxY = v1;
      if (v2 != null && v2 > maxY) maxY = v2;
    });
    maxY = Math.ceil((maxY + 1) / 3) * 3;

    var xOf = function (k) { return ml + (idxs.length <= 1 ? 0 : (k / (idxs.length - 1)) * pw); };
    var yOf = function (v) { return v == null ? null : (mt + ph - (v / maxY) * ph); };

    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": c.name + " County monthly unemployment chart" }, wrap);
    svgEl("rect", { x: 0, y: 0, width: W, height: H, fill: C.white }, svg);

    // Y gridlines
    for (var gv = 0; gv <= maxY; gv += (maxY > 18 ? 5 : 3)) {
      var gy = yOf(gv);
      svgEl("line", { x1: ml, x2: W - mr, y1: gy, y2: gy, stroke: C.grid, "stroke-width": 1 }, svg);
      var yt = svgEl("text", { x: ml - 8, y: gy + 4, "text-anchor": "end", fill: C.slate, "font-size": 11, "font-family": "IBM Plex Mono, monospace" }, svg);
      yt.textContent = gv + "%";
    }

    // X ticks (years)
    var stepYr = state.ctyRange === "1990" ? 4 : (state.ctyRange === "2007" ? 2 : 1);
    idxs.forEach(function (idx, k) {
      var ym = D.dates_cty[idx];
      if (ym.endsWith("-01")) {
        var yr = parseInt(ym.slice(0, 4), 10);
        if (yr % stepYr === 0 || state.ctyRange === "2019") {
          var tx = xOf(k);
          svgEl("line", { x1: tx, x2: tx, y1: mt + ph, y2: mt + ph + 4, stroke: C.slateBar }, svg);
          var xt = svgEl("text", { x: tx, y: H - 10, "text-anchor": "middle", fill: C.slate, "font-size": 11, "font-family": "IBM Plex Mono, monospace" }, svg);
          xt.textContent = String(yr);
        }
      }
    });

    // Oct 2025 shutdown marker
    var shutK = idxs.findIndex(function (idx) { return D.dates_cty[idx] === D.meta.shutdown_ym; });
    if (shutK >= 0) {
      var sx = xOf(shutK);
      svgEl("line", { x1: sx, x2: sx, y1: mt, y2: mt + ph, stroke: C.slate, "stroke-width": 1, "stroke-dasharray": "4,3" }, svg);
      var stLbl = svgEl("text", { x: sx - 5, y: mt + 13, "text-anchor": "end", fill: C.slate, "font-size": 10, "font-family": "Inter, sans-serif" }, svg);
      stLbl.textContent = "Oct 2025 gap";
    }

    var xs = idxs.map(function (_, k) { return xOf(k); });
    var yState = idxs.map(function (idx) { return yOf(stMap[D.dates_cty[idx]]); });
    var yRaw   = idxs.map(function (idx) { return yOf(c.series[idx]); });
    var yAvg   = idxs.map(function (idx) { return yOf(c.series_12mo[idx]); });

    svgEl("path", { d: buildPath(xs, yState), fill: "none", stroke: C.slateBar, "stroke-width": 1.6 }, svg);
    svgEl("path", { d: buildPath(xs, yRaw), fill: "none", stroke: C.apricotBar, "stroke-width": 1.15, opacity: 0.72 }, svg);
    svgEl("path", { d: buildPath(xs, yAvg), fill: "none", stroke: C.apricot, "stroke-width": 2.4 }, svg);

    // Interactive hover overlay
    var hoverLine = svgEl("line", { y1: mt, y2: mt + ph, stroke: C.navy, "stroke-width": 1, opacity: 0, "stroke-dasharray": "2,2" }, svg);
    var dotC = svgEl("circle", { r: 4, fill: C.apricot, stroke: C.white, "stroke-width": 1.5, opacity: 0 }, svg);
    var overlay = svgEl("rect", { x: ml, y: mt, width: pw, height: ph, fill: "transparent", cursor: "crosshair" }, svg);

    overlay.addEventListener("mousemove", function (evt) {
      var rect = svg.getBoundingClientRect();
      var mx = ((evt.clientX - rect.left) / rect.width) * W;
      var k = Math.round(((mx - ml) / pw) * (idxs.length - 1));
      k = Math.max(0, Math.min(idxs.length - 1, k));
      var idx = idxs[k];
      var ym = D.dates_cty[idx];
      var rv = c.series[idx];
      var av = c.series_12mo[idx];
      var sv = stMap[ym];
      var hx = xOf(k);
      hoverLine.setAttribute("x1", hx); hoverLine.setAttribute("x2", hx); hoverLine.setAttribute("opacity", 0.55);
      if (av != null) {
        dotC.setAttribute("cx", hx); dotC.setAttribute("cy", yOf(av)); dotC.setAttribute("opacity", 1);
      } else {
        dotC.setAttribute("opacity", 0);
      }
      var html = "<strong>" + c.name + " · " + ymLabel(ym) + "</strong><br>";
      if (ym === D.meta.shutdown_ym) {
        html += "No BLS survey data (federal shutdown)";
      } else {
        html += "Monthly NSA: " + fmtPct(rv, 1) + "<br>12-mo avg: " + fmtPct(av, 1) + "<br>Oregon NSA: " + fmtPct(sv, 1);
      }
      showTip(evt, html);
    });
    overlay.addEventListener("mouseleave", function () {
      hoverLine.setAttribute("opacity", 0);
      dotC.setAttribute("opacity", 0);
      hideTip();
    });
  }

  function renderCountySeasonal(c) {
    var wrap = document.getElementById("ue-cty-seasonal");
    if (!wrap) return;
    wrap.innerHTML = "";
    var sub = document.getElementById("ue-seas-sub");
    if (sub) sub.textContent = "Median monthly rate across normal years 2015–2019 and 2022–2024 (" + c.swing_pp.toFixed(1) + " pct. pts. swing).";

    var W = 820, H = 265, ml = 46, mr = 24, mt = 18, mb = 30;
    var pw = W - ml - mr, ph = H - mt - mb;
    var allV = c.seas_curve.concat(D.statewide.seas_curve);
    var minY = Math.max(0, Math.floor(Math.min.apply(null, allV) - 0.8));
    var maxY = Math.ceil(Math.max.apply(null, allV) + 0.8);

    var xOf = function (m) { return ml + (m / 11) * pw; };
    var yOf = function (v) { return mt + ph - ((v - minY) / Math.max(1, maxY - minY)) * ph; };

    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": c.name + " County seasonal profile" }, wrap);
    svgEl("rect", { x: 0, y: 0, width: W, height: H, fill: C.white }, svg);

    for (var gv = minY; gv <= maxY; gv += (maxY - minY > 8 ? 2 : 1)) {
      var gy = yOf(gv);
      svgEl("line", { x1: ml, x2: W - mr, y1: gy, y2: gy, stroke: C.grid, "stroke-width": 1 }, svg);
      var yt = svgEl("text", { x: ml - 6, y: gy + 4, "text-anchor": "end", fill: C.slate, "font-size": 10.5, "font-family": "IBM Plex Mono, monospace" }, svg);
      yt.textContent = gv + "%";
    }

    var xs = MONTHS.map(function (_, m) { return xOf(m); });
    svgEl("path", { d: buildPath(xs, D.statewide.seas_curve.map(yOf)), fill: "none", stroke: C.slateBar, "stroke-width": 1.8, "stroke-dasharray": "4,3" }, svg);
    svgEl("path", { d: buildPath(xs, c.seas_curve.map(yOf)), fill: "none", stroke: C.apricot, "stroke-width": 2.4 }, svg);

    MONTHS.forEach(function (mn, m) {
      var tx = xOf(m);
      var xt = svgEl("text", { x: tx, y: H - 8, "text-anchor": "middle", fill: C.slate, "font-size": 10.5, "font-family": "IBM Plex Mono, monospace" }, svg);
      xt.textContent = mn;
      var dot = svgEl("circle", { cx: tx, cy: yOf(c.seas_curve[m]), r: 3.6, fill: C.apricot, stroke: C.white, "stroke-width": 1.2, cursor: "pointer" }, svg);
      dot.addEventListener("mousemove", function (evt) {
        showTip(evt, "<strong>" + c.name + " · " + mn + "</strong><br>Normal-year median: " + fmtPct(c.seas_curve[m], 1) + "<br>Oregon median: " + fmtPct(D.statewide.seas_curve[m], 1));
      });
      dot.addEventListener("mouseleave", hideTip);
    });
  }

  function renderCountyCycles(c) {
    var wrap = document.getElementById("ue-cty-cycles");
    if (!wrap) return;
    wrap.innerHTML = "";

    var rows = [
      { label: "2008–11 Peak (" + c.gr_peak_ym + ")", val: c.gr_peak, color: C.navy },
      { label: "2020 Peak (" + c.cov_peak_ym + ")", val: c.cov_peak, color: C.slate },
      { label: "2019 Annual Avg", val: c.rate_2019, color: C.slateBar },
      { label: "2021–24 Low (" + c.trough_ym + ")", val: c.trough_rate, color: C.teal },
      { label: "Current 12-Mo Avg", val: c.rate_12mo, color: C.apricot }
    ];

    var W = 820, H = 235, ml = 190, mr = 58, mt = 18, mb = 16;
    var pw = W - ml - mr;
    var maxV = Math.max.apply(null, rows.map(function (r) { return r.val; }).concat([10]));
    var rowH = (H - mt - mb) / rows.length;

    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": c.name + " County historical cycle milestones" }, wrap);
    svgEl("rect", { x: 0, y: 0, width: W, height: H, fill: C.white }, svg);

    rows.forEach(function (r, i) {
      var cy = mt + i * rowH + rowH / 2;
      var bw = Math.max(2, (r.val / maxV) * pw);
      var lbl = svgEl("text", { x: ml - 8, y: cy + 4, "text-anchor": "end", fill: C.ink, "font-size": 10.5, "font-family": "Inter, sans-serif" }, svg);
      lbl.textContent = r.label;
      var rect = svgEl("rect", { x: ml, y: cy - 11, width: bw, height: 22, rx: 3, fill: r.color, opacity: 0.9 }, svg);
      var vl = svgEl("text", { x: ml + bw + 6, y: cy + 4, fill: C.navy, "font-size": 11, "font-weight": 700, "font-family": "IBM Plex Mono, monospace" }, svg);
      vl.textContent = fmtPct(r.val, 1);
      rect.addEventListener("mousemove", function (evt) {
        showTip(evt, "<strong>" + c.name + "</strong><br>" + r.label + ": " + fmtPct(r.val, 1));
      });
      rect.addEventListener("mouseleave", hideTip);
    });
  }

  // ---------------------------------------------------------------------------
  // VIEW 2: STATEWIDE & U-6 SLACK
  // ---------------------------------------------------------------------------
  function renderStateView() {
    var kpiEl = document.getElementById("ue-state-kpis");
    var s = D.statewide;
    var metro = D.peer_tiers[0], frontier = D.peer_tiers[2];
    if (kpiEl) {
      kpiEl.innerHTML =
        '<div class="ue-kpi accent">' +
          '<div class="ue-kpi-label">Oregon SA Rate (' + D.meta.state_latest_label + ')</div>' +
          '<div class="ue-kpi-val">' + fmtPct(s.or_sa_latest, 1) + '</div>' +
          '<div class="ue-kpi-sub">U.S. SA: ' + fmtPct(s.us_sa_latest, 1) + ' · Gap: ' + fmtSignedPP(s.gap_vs_us_latest, 1) + '</div>' +
        '</div>' +
        '<div class="ue-kpi">' +
          '<div class="ue-kpi-label">Expanded U-6 Rate</div>' +
          '<div class="ue-kpi-val">' + fmtPct(s.u6_latest, 1) + '</div>' +
          '<div class="ue-kpi-sub">' + fmtSignedPP(s.u6_gap_latest, 1) + ' above U-3 (' + fmtPct(s.u3_in_u6_latest, 1) + ') · U.S. U-6: ' + fmtPct(s.u6_us_latest, 1) + '</div>' +
        '</div>' +
        '<div class="ue-kpi">' +
          '<div class="ue-kpi-label">35-Yr Mean Spread vs. U.S.</div>' +
          '<div class="ue-kpi-val">' + fmtSignedNum(s.mean_gap_1990_2026, 2) + kpiUnit() + '</div>' +
          '<div class="ue-kpi-sub">Oregon ran higher in ' + s.pct_mo_above_us.toFixed(1) + '% of months since 1990</div>' +
        '</div>' +
        '<div class="ue-kpi">' +
          '<div class="ue-kpi-label">Metro vs. Frontier (2019–Now)</div>' +
          '<div class="ue-kpi-val">' + fmtSignedNum(metro.med_chg_2019, 1) + kpiUnit() + '</div>' +
          '<div class="ue-kpi-sub">Urban Metro median vs. ' + fmtSignedPP(frontier.med_chg_2019, 1) + ' Rural-Frontier</div>' +
        '</div>';
    }
    renderStateU3Chart();
    renderCountyRankChart("ue-chg2019-chart", "chg2019");
    renderChg2019Table();
  }

  function renderStateU3Chart() {
    var wrap = document.getElementById("ue-state-u3-chart");
    if (!wrap) return;
    wrap.innerHTML = "";

    var startYM = state.swU3Range + "-01";
    var sm = D.state_monthly;
    var idxs = [];
    for (var i = 0; i < sm.dates.length; i++) {
      if (sm.dates[i] >= startYM) idxs.push(i);
    }

    var u6 = D.u6_series;
    var u6Idxs = [];
    for (var j = 0; j < u6.dates.length; j++) {
      if (u6.dates[j] >= startYM) u6Idxs.push(j);
    }

    var W = 820, H = 305, ml = 46, mr = 20, mt = 24, mb = 32;
    var pw = W - ml - mr, ph = H - mt - mb;
    var maxVal = 12;
    idxs.forEach(function (idx) {
      if (sm.or_sa[idx] != null && sm.or_sa[idx] > maxVal) maxVal = sm.or_sa[idx];
      if (sm.us_sa[idx] != null && sm.us_sa[idx] > maxVal) maxVal = sm.us_sa[idx];
    });
    u6Idxs.forEach(function (j) {
      if (u6.or_u6[j] != null && u6.or_u6[j] > maxVal) maxVal = u6.or_u6[j];
      if (u6.us_u6[j] != null && u6.us_u6[j] > maxVal) maxVal = u6.us_u6[j];
    });
    var maxY = state.swU3Range === "2019" ? Math.max(18, Math.ceil((maxVal + 1) / 3) * 3) : 22;
    var yStep = 3;

    var dateToIdx = Object.create(null);
    idxs.forEach(function (idx, k) { dateToIdx[sm.dates[idx]] = k; });
    var xOf = function (k) { return ml + (idxs.length <= 1 ? 0 : (k / (idxs.length - 1)) * pw); };
    var yOf = function (v) { return v == null ? null : (mt + ph - (v / maxY) * ph); };

    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Oregon versus United States official U-3 unemployment rate" }, wrap);
    svgEl("rect", { x: 0, y: 0, width: W, height: H, fill: C.white }, svg);

    // Official NBER U.S. recession bands
    var nberRecessions = [
      { start: "1990-07", end: "1991-03", label: "1990\u201391" },
      { start: "2001-03", end: "2001-11", label: "2001" },
      { start: "2007-12", end: "2009-06", label: "2007\u201309" },
      { start: "2020-02", end: "2020-04", label: "2020" }
    ];
    var winStart = sm.dates[idxs[0]];
    var winEnd   = sm.dates[idxs[idxs.length - 1]];
    nberRecessions.forEach(function (rec) {
      if (rec.end < winStart || rec.start > winEnd) return;
      var sKey = rec.start < winStart ? winStart : rec.start;
      var eKey = rec.end > winEnd ? winEnd : rec.end;
      var k1 = dateToIdx[sKey];
      var k2 = dateToIdx[eKey];
      if (k1 == null || k2 == null) return;
      var rx1 = xOf(k1), rx2 = xOf(k2);
      var rw = Math.max(4, rx2 - rx1);
      var bx = rw > (rx2 - rx1) ? (rx1 + rx2) / 2 - rw / 2 : rx1;
      svgEl("rect", { x: bx, y: mt, width: rw, height: ph, fill: "#EFECE4" }, svg);
      var lblX = Math.max(ml + 18, bx + rw / 2);
      var recLbl = svgEl("text", { x: lblX, y: mt + 11, "text-anchor": "middle", fill: C.slate, "font-size": 9.2, "font-family": "Inter, sans-serif" }, svg);
      recLbl.textContent = rec.label;
    });

    for (var gv = 0; gv <= maxY; gv += yStep) {
      var gy = yOf(gv);
      svgEl("line", { x1: ml, x2: W - mr, y1: gy, y2: gy, stroke: C.grid, "stroke-width": 1 }, svg);
      var yt = svgEl("text", { x: ml - 8, y: gy + 4, "text-anchor": "end", fill: C.slate, "font-size": 11, "font-family": "IBM Plex Mono, monospace" }, svg);
      yt.textContent = gv + "%";
    }

    var stepYr = state.swU3Range === "1990" ? 4 : (state.swU3Range === "2003" ? 2 : 1);
    idxs.forEach(function (idx, k) {
      var ym = sm.dates[idx];
      if (ym.endsWith("-01")) {
        var yr = parseInt(ym.slice(0, 4), 10);
        if (yr % stepYr === 0 || state.swU3Range === "2019") {
          var tx = xOf(k);
          var xt = svgEl("text", { x: tx, y: H - 10, "text-anchor": "middle", fill: C.slate, "font-size": 11, "font-family": "IBM Plex Mono, monospace" }, svg);
          xt.textContent = String(yr);
        }
      }
    });

    var shutK = dateToIdx[D.meta.shutdown_ym];
    if (shutK != null) {
      var sx = xOf(shutK);
      svgEl("line", { x1: sx, x2: sx, y1: mt, y2: mt + ph, stroke: C.slate, "stroke-width": 1, "stroke-dasharray": "4,3" }, svg);
      var stLbl = svgEl("text", { x: sx - 6, y: mt + 14, "text-anchor": "end", fill: C.slate, "font-size": 10, "font-family": "Inter, sans-serif" }, svg);
      stLbl.textContent = "Oct 2025 gap";
    }

    var xs = idxs.map(function (_, k) { return xOf(k); });
    var u6xs = [], orU6ys = [], usU6ys = [];
    u6Idxs.forEach(function (j) {
      var k = dateToIdx[u6.dates[j]];
      if (k != null) {
        u6xs.push(xOf(k));
        orU6ys.push(yOf(u6.or_u6[j]));
        usU6ys.push(yOf(u6.us_u6[j]));
      }
    });
    // Greyed-out U-6 context lines (solid Oregon, dotted Federal)
    if (u6xs.length > 0) {
      svgEl("path", { d: buildPath(u6xs, usU6ys), fill: "none", stroke: "#94A3B8", "stroke-width": 1.5, "stroke-dasharray": "2,3", opacity: 0.55 }, svg);
      svgEl("path", { d: buildPath(u6xs, orU6ys), fill: "none", stroke: "#94A3B8", "stroke-width": 1.6, opacity: 0.55 }, svg);
    }
    svgEl("path", { d: buildPath(xs, idxs.map(function (idx) { return yOf(sm.us_sa[idx]); })), fill: "none", stroke: "#64748B", "stroke-width": 1.8, "stroke-dasharray": "5,3" }, svg);
    svgEl("path", { d: buildPath(xs, idxs.map(function (idx) { return yOf(sm.or_sa[idx]); })), fill: "none", stroke: C.apricot, "stroke-width": 2.3 }, svg);

    var hoverLine = svgEl("line", { y1: mt, y2: mt + ph, stroke: C.navy, "stroke-width": 1, opacity: 0, "stroke-dasharray": "2,2" }, svg);
    var overlay = svgEl("rect", { x: ml, y: mt, width: pw, height: ph, fill: "transparent", cursor: "crosshair" }, svg);
    var u6Map = Object.create(null);
    u6.dates.forEach(function (d, j) { u6Map[d] = { or: u6.or_u6[j], us: u6.us_u6[j] }; });
    overlay.addEventListener("mousemove", function (evt) {
      var rect = svg.getBoundingClientRect();
      var mx = ((evt.clientX - rect.left) / rect.width) * W;
      var k = Math.max(0, Math.min(idxs.length - 1, Math.round(((mx - ml) / pw) * (idxs.length - 1))));
      var idx = idxs[k];
      var ym = sm.dates[idx];
      var hx = xOf(k);
      hoverLine.setAttribute("x1", hx); hoverLine.setAttribute("x2", hx); hoverLine.setAttribute("opacity", 0.5);
      var html = "<strong>" + ymLabel(ym) + "</strong><br>";
      if (ym === D.meta.shutdown_ym) {
        html += "No BLS U-3 survey data (federal shutdown)";
      } else {
        var gap = (sm.or_sa[idx] != null && sm.us_sa[idx] != null) ? (sm.or_sa[idx] - sm.us_sa[idx]) : null;
        html += "Oregon U-3 (SA): " + fmtPct(sm.or_sa[idx], 1) + "<br>U.S. U-3 (SA): " + fmtPct(sm.us_sa[idx], 1) +
          (gap != null ? "<br>Gap: " + fmtSignedPP(gap, 1) : "");
      }
      if (u6Map[ym]) {
        html += "<br>Oregon U-6: " + fmtPct(u6Map[ym].or, 1) + "<br>U.S. U-6 (4-qtr): " + fmtPct(u6Map[ym].us, 1);
      }
      showTip(evt, html);
    });
    overlay.addEventListener("mouseleave", function () { hoverLine.setAttribute("opacity", 0); hideTip(); });
  }

  function renderChg2019Table() {
    var body = document.getElementById("ue-chg2019-table-body");
    if (!body) return;

    // Fixed statewide shift rank (#1 Washington .. #36 Wheeler)
    var rankMap = Object.create(null);
    D.counties.slice().sort(function (a, b) {
      return b.chg_2019_pp - a.chg_2019_pp;
    }).forEach(function (c, i) {
      rankMap[c.fips] = i + 1;
    });

    var sk = state.chgSort.key;
    var sd = state.chgSort.dir === "asc" ? 1 : -1;
    var htmlParts = [];

    D.peer_tiers.forEach(function (t) {
      var lbl = t.tier === "Urban (Metropolitan)" ? "Urban Metro" : t.tier;
      htmlParts.push(
        '<tr class="ue-tier-row">' +
          '<td class="num"></td>' +
          "<td>" + lbl + " median (" + t.n + " counties)</td>" +
          "<td></td>" +
          '<td class="num">' + fmtPct(t.med_2019, 1) + "</td>" +
          '<td class="num">' + fmtPct(t.med_12mo, 1) + "</td>" +
          '<td class="num">' + fmtSignedPts(t.med_chg_2019, 1) + "</td>" +
          '<td class="num">' + fmtSignedPct(t.med_lf_19_25, 1) + "</td>" +
        "</tr>"
      );

      var rows = D.counties.filter(function (c) { return c.peer === t.tier; });
      rows.sort(function (a, b) {
        var va = a[sk], vb = b[sk];
        if (typeof va === "string") return va.localeCompare(vb) * sd;
        return ((va == null ? -9999 : va) - (vb == null ? -9999 : vb)) * sd;
      });

      rows.forEach(function (c) {
        htmlParts.push(
          "<tr>" +
            '<td class="num">' + rankMap[c.fips] + "</td>" +
            '<td class="ue-indent-cell"><button type="button" class="ue-cty-link" data-fips="' + c.fips + '">' + c.name + "</button></td>" +
            "<td>" + c.region + "</td>" +
            '<td class="num">' + fmtPct(c.rate_2019, 1) + "</td>" +
            '<td class="num">' + fmtPct(c.rate_12mo, 1) + "</td>" +
            '<td class="num"><strong>' + fmtSignedPts(c.chg_2019_pp, 1) + "</strong></td>" +
            '<td class="num">' + fmtSignedPct(c.lf_19_25_pct, 1) + "</td>" +
          "</tr>"
        );
      });
    });

    body.innerHTML = htmlParts.join("");
    updateSortHeaders("ue-chg2019-table", state.chgSort);
    body.querySelectorAll(".ue-cty-link").forEach(function (btn) {
      btn.addEventListener("click", function () {
        selectCountyAndJump(btn.getAttribute("data-fips"), true);
      });
    });
  }

  function renderCountyRankChart(targetId, metric) {
    var wrap = document.getElementById(targetId);
    if (!wrap) return;
    wrap.innerHTML = "";

    var isSwing = metric === "swing";
    var items = D.counties.slice().sort(function (a, b) {
      return isSwing ? (b.swing_pp - a.swing_pp) : (b.chg_2019_pp - a.chg_2019_pp);
    });

    var W = 820, rowH = 19, mt = 14, mb = 28, ml = 112, mr = 54;
    var H = mt + mb + items.length * rowH;
    var pw = W - ml - mr;

    var vals = items.map(function (c) { return isSwing ? c.swing_pp : c.chg_2019_pp; });
    var minV = isSwing ? 0 : Math.min(-1.0, Math.floor(Math.min.apply(null, vals)));
    var maxV = Math.ceil(Math.max.apply(null, vals) + 0.4);
    var xOf = function (v) { return ml + ((v - minV) / (maxV - minV)) * pw; };
    var x0 = xOf(0);

    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "36-county ranked bar chart" }, wrap);
    svgEl("rect", { x: 0, y: 0, width: W, height: H, fill: C.white }, svg);

    // Axis ticks
    for (var gv = minV; gv <= maxV; gv += (isSwing ? 2 : 0.5)) {
      if (!isSwing && Math.abs(gv * 2 - Math.round(gv * 2)) > 0.01) continue;
      var gx = xOf(gv);
      svgEl("line", { x1: gx, x2: gx, y1: mt, y2: H - mb, stroke: gv === 0 ? C.navy : C.grid, "stroke-width": gv === 0 ? 1.1 : 1 }, svg);
      var xt = svgEl("text", { x: gx, y: H - 10, "text-anchor": "middle", fill: C.slate, "font-size": 10, "font-family": "IBM Plex Mono, monospace" }, svg);
      xt.textContent = isSwing ? (gv + " pts") : (gv > 0 ? "+" + gv : (gv < 0 ? "\u2212" + Math.abs(gv) : "0")) + " pts";
    }

    items.forEach(function (c, i) {
      var v = isSwing ? c.swing_pp : c.chg_2019_pp;
      var cy = mt + i * rowH + rowH / 2;
      var bx = Math.min(x0, xOf(v));
      var bw = Math.max(1.5, Math.abs(xOf(v) - x0));

      var lbl = svgEl("text", { x: ml - 8, y: cy + 3.5, "text-anchor": "end", fill: C.ink, "font-size": 10.5, "font-family": "Inter, sans-serif", cursor: "pointer" }, svg);
      lbl.textContent = c.name;
      lbl.addEventListener("click", function () { selectCountyAndJump(c.fips, true); });

      var rect = svgEl("rect", { x: bx, y: cy - 6.5, width: bw, height: 13, rx: 2, fill: isSwing ? swingColor(c.peer) : peerColor(c.peer), opacity: isSwing ? 0.95 : 0.9, cursor: "pointer" }, svg);
      var vl = svgEl("text", {
        x: v >= 0 ? (bx + bw + 5) : (bx - 5),
        y: cy + 3.5,
        "text-anchor": v >= 0 ? "start" : "end",
        fill: C.navy, "font-size": 9.8, "font-family": "IBM Plex Mono, monospace"
      }, svg);
      vl.textContent = isSwing ? v.toFixed(1) + " pts" : fmtSignedPts(v, 1);

      rect.addEventListener("mousemove", function (evt) {
        var extra = isSwing
          ? ("Peak " + MONTHS[c.peak_mo - 1] + " to trough " + MONTHS[c.trough_mo - 1])
          : ("2019 avg: " + fmtPct(c.rate_2019, 1) + " → Current 12-mo: " + fmtPct(c.rate_12mo, 1));
        showTip(evt, "<strong>" + c.name + " County</strong> (" + c.peer + ")<br>" + (isSwing ? "Seasonal swing: " + v.toFixed(1) + " pct. pts." : "Change since 2019: " + fmtSignedPP(v, 1)) + "<br>" + extra);
      });
      rect.addEventListener("mouseleave", hideTip);
      rect.addEventListener("click", function () { selectCountyAndJump(c.fips, true); });
    });
  }

  // ---------------------------------------------------------------------------
  // VIEW 3: RURAL SEASONALITY
  // ---------------------------------------------------------------------------
  function renderSeasonalityView() {
    if (!D.seasonality) return;
    renderSeasKPIs();
    renderSeasCalendarChart();
    renderCountyRankChart("ue-seas-rank-chart", "swing");
    renderSeasEraChart();
    renderSeasEraTable();
  }

  function renderSeasKPIs() {
    var kpiEl = document.getElementById("ue-seas-kpis");
    if (!kpiEl) return;
    var S = D.seasonality;
    var fRow = S.era_table[0];
    kpiEl.innerHTML =
      '<div class="ue-kpi accent">' +
        '<div class="ue-kpi-label">Rural-Frontier Median Swing</div>' +
        '<div class="ue-kpi-val">' + S.tier_monthly.frontier.med_swing.toFixed(1) + kpiUnit() + '</div>' +
        '<div class="ue-kpi-sub">vs. ' + S.tier_monthly.metro.med_swing.toFixed(1) + ' pct. pts. Urban Metro, more than 2x wider</div>' +
      '</div>' +
      '<div class="ue-kpi">' +
        '<div class="ue-kpi-label">Jan vs. Sep Rural Gap</div>' +
        '<div class="ue-kpi-val">' + fmtSignedNum(S.spotlight_curves.jan_metro_frontier_gap, 1) + kpiUnit() + '</div>' +
        '<div class="ue-kpi-sub">Shrinks to ' + fmtSignedPP(S.spotlight_curves.sep_metro_frontier_gap, 1) + ' by September</div>' +
      '</div>' +
      '<div class="ue-kpi">' +
        '<div class="ue-kpi-label">Typical Peak Month</div>' +
        '<div class="ue-kpi-val">' + S.n_jan_peaks + ' of 36</div>' +
        '<div class="ue-kpi-sub">Peak in January · Only ' + S.non_jan_peak_county + ' peaks in July</div>' +
      '</div>' +
      '<div class="ue-kpi">' +
        '<div class="ue-kpi-label">Rural Swing Since 1990s</div>' +
        '<div class="ue-kpi-val">' + fRow.sw_1990s.toFixed(1) + ' → ' + fRow.sw_recent.toFixed(1) + kpiUnit() + '</div>' +
        '<div class="ue-kpi-sub">' + fRow.pct_chg_90s_to_recent + '% smaller than in the 1990s</div>' +
      '</div>';
  }

  function renderSeasCalendarChart() {
    var wrap = document.getElementById("ue-seas-calendar-chart");
    var legEl = document.getElementById("ue-seas-cal-legend");
    if (!wrap) return;
    wrap.innerHTML = "";
    var S = D.seasonality;
    var ov = state.seasOverlay;

    if (legEl) {
      var legHtml =
        '<span class="ue-leg-item"><span class="ue-leg-line" style="background:#C05621;"></span>Rural-Frontier median (8)</span>' +
        '<span class="ue-leg-item"><span class="ue-leg-line" style="background:#94A3B8; height:2px;"></span>Micropolitan median (13)</span>' +
        '<span class="ue-leg-item"><span class="ue-leg-line" style="border-top:2px dotted #94A3B8; height:0;"></span>Urban Metro median (15)</span>';
      if (ov === "benton") {
        legHtml += '<span class="ue-leg-item"><span class="ue-leg-line" style="border-top:2.5px dashed #7C4D6B; height:0;"></span>Benton County (July peak)</span>';
      } else if (ov === "grant") {
        legHtml += '<span class="ue-leg-item"><span class="ue-leg-line" style="border-top:2.5px dashed #7C4D6B; height:0;"></span>Grant County (6.8 pct. pts. swing)</span>';
      }
      legEl.innerHTML = legHtml;
    }

    var allVals = S.tier_monthly.frontier.months
      .concat(S.tier_monthly.micro.months)
      .concat(S.tier_monthly.metro.months);
    if (ov === "benton") allVals = allVals.concat(S.spotlight_curves.benton);
    if (ov === "grant") allVals = allVals.concat(S.spotlight_curves.grant);

    var minY = Math.max(0, Math.floor(Math.min.apply(null, allVals) - 0.6));
    var maxY = Math.ceil(Math.max.apply(null, allVals) + 0.8);
    var yStep = (maxY - minY) > 7 ? 2 : 1;

    var W = 820, H = 315, ml = 46, mr = 108, mt = 20, mb = 32;
    var pw = W - ml - mr, ph = H - mt - mb;
    var xOf = function (m) { return ml + (m / 11) * pw; };
    var yOf = function (v) { return mt + ph - ((v - minY) / Math.max(1, maxY - minY)) * ph; };

    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Monthly unemployment calendar cycle by OMB peer tier" }, wrap);
    svgEl("rect", { x: 0, y: 0, width: W, height: H, fill: C.white }, svg);

    for (var gv = minY; gv <= maxY; gv += yStep) {
      var gy = yOf(gv);
      svgEl("line", { x1: ml, x2: W - mr, y1: gy, y2: gy, stroke: C.grid, "stroke-width": 1 }, svg);
      var yt = svgEl("text", { x: ml - 8, y: gy + 4, "text-anchor": "end", fill: C.slate, "font-size": 11, "font-family": "IBM Plex Mono, monospace" }, svg);
      yt.textContent = gv + "%";
    }

    MONTHS.forEach(function (mn, m) {
      var tx = xOf(m);
      var xt = svgEl("text", { x: tx, y: H - 10, "text-anchor": "middle", fill: C.slate, "font-size": 11, "font-family": "IBM Plex Mono, monospace" }, svg);
      xt.textContent = mn;
    });

    // Subtle vertical guides at Jan and Sep
    [0, 8].forEach(function (m) {
      svgEl("line", { x1: xOf(m), x2: xOf(m), y1: mt, y2: mt + ph, stroke: C.slateBar, "stroke-width": 0.9, "stroke-dasharray": "3,3", opacity: 0.7 }, svg);
    });

    var xs = MONTHS.map(function (_, m) { return xOf(m); });
    svgEl("path", { d: buildPath(xs, S.tier_monthly.metro.months.map(yOf)), fill: "none", stroke: C.slateBar, "stroke-width": 1.8, "stroke-dasharray": "2,3" }, svg);
    svgEl("path", { d: buildPath(xs, S.tier_monthly.micro.months.map(yOf)), fill: "none", stroke: C.slateBar, "stroke-width": 1.8 }, svg);
    svgEl("path", { d: buildPath(xs, S.tier_monthly.frontier.months.map(yOf)), fill: "none", stroke: C.apricot, "stroke-width": 2.7 }, svg);

    // Direct end-of-line labels at December with vertical de-collision
    var endLabels = [
      { text: "Rural-Frontier", y: yOf(S.tier_monthly.frontier.months[11]), fill: C.apricot, weight: 700 },
      { text: "Micro", y: yOf(S.tier_monthly.micro.months[11]), fill: "#64748B", weight: 600 },
      { text: "Metro", y: yOf(S.tier_monthly.metro.months[11]), fill: "#64748B", weight: 600 }
    ].sort(function (a, b) { return a.y - b.y; });
    var minGap = 12, yMinLbl = mt + 8, yMaxLbl = mt + ph - 4;
    for (var li = 1; li < endLabels.length; li++) {
      if (endLabels[li].y - endLabels[li - 1].y < minGap) {
        endLabels[li].y = endLabels[li - 1].y + minGap;
      }
    }
    if (endLabels[endLabels.length - 1].y > yMaxLbl) {
      endLabels[endLabels.length - 1].y = yMaxLbl;
      for (var lj = endLabels.length - 2; lj >= 0; lj--) {
        if (endLabels[lj + 1].y - endLabels[lj].y < minGap) {
          endLabels[lj].y = endLabels[lj + 1].y - minGap;
        }
      }
    }
    if (endLabels[0].y < yMinLbl) endLabels[0].y = yMinLbl;
    endLabels.forEach(function (lbl) {
      var el = svgEl("text", {
        x: xOf(11) + 7,
        y: lbl.y + 3.5,
        "text-anchor": "start",
        fill: lbl.fill,
        "font-size": 10.5,
        "font-weight": lbl.weight,
        "font-family": "Inter, sans-serif"
      }, svg);
      el.textContent = lbl.text;
    });

    if (ov === "benton") {
      svgEl("path", { d: buildPath(xs, S.spotlight_curves.benton.map(yOf)), fill: "none", stroke: "#7C4D6B", "stroke-width": 2.2, "stroke-dasharray": "6,3" }, svg);
      var bJul = svgEl("circle", { cx: xOf(6), cy: yOf(S.spotlight_curves.benton[6]), r: 4.5, fill: "#7C4D6B", stroke: C.white, "stroke-width": 1.5 }, svg);
      var bLbl = svgEl("text", { x: xOf(6), y: yOf(S.spotlight_curves.benton[6]) - 9, "text-anchor": "middle", fill: "#7C4D6B", "font-size": 10.5, "font-weight": 700, "font-family": "Inter, sans-serif" }, svg);
      bLbl.textContent = "Benton July peak: " + fmtPct(S.spotlight_curves.benton[6], 1);
      bJul.setAttribute("aria-label", "Benton July peak");
    } else if (ov === "grant") {
      svgEl("path", { d: buildPath(xs, S.spotlight_curves.grant.map(yOf)), fill: "none", stroke: "#7C4D6B", "stroke-width": 2.2, "stroke-dasharray": "6,3" }, svg);
      var gLbl = svgEl("text", { x: xOf(0) + 8, y: yOf(S.spotlight_curves.grant[0]) + 4, "text-anchor": "start", fill: "#7C4D6B", "font-size": 10.5, "font-weight": 700, "font-family": "Inter, sans-serif" }, svg);
      gLbl.textContent = "Grant Jan: " + fmtPct(S.spotlight_curves.grant[0], 1);
    }

    // Hover crosshair across months
    var hoverLine = svgEl("line", { y1: mt, y2: mt + ph, stroke: C.navy, "stroke-width": 1, opacity: 0, "stroke-dasharray": "2,2" }, svg);
    var overlay = svgEl("rect", { x: ml, y: mt, width: pw, height: ph, fill: "transparent", cursor: "crosshair" }, svg);
    overlay.addEventListener("mousemove", function (evt) {
      var rect = svg.getBoundingClientRect();
      var mx = ((evt.clientX - rect.left) / rect.width) * W;
      var m = Math.max(0, Math.min(11, Math.round(((mx - ml) / pw) * 11)));
      var hx = xOf(m);
      hoverLine.setAttribute("x1", hx); hoverLine.setAttribute("x2", hx); hoverLine.setAttribute("opacity", 0.5);
      var html = "<strong>" + MONTHS[m] + " (normal-year median)</strong><br>" +
        "Rural-Frontier: " + fmtPct(S.tier_monthly.frontier.months[m], 1) + "<br>" +
        "Micropolitan: " + fmtPct(S.tier_monthly.micro.months[m], 1) + "<br>" +
        "Urban Metro: " + fmtPct(S.tier_monthly.metro.months[m], 1);
      if (ov === "benton") html += "<br>Benton County: " + fmtPct(S.spotlight_curves.benton[m], 1);
      if (ov === "grant") html += "<br>Grant County: " + fmtPct(S.spotlight_curves.grant[m], 1);
      showTip(evt, html);
    });
    overlay.addEventListener("mouseleave", function () { hoverLine.setAttribute("opacity", 0); hideTip(); });
  }

  function renderSeasEraChart() {
    var wrap = document.getElementById("ue-seas-era-chart");
    if (!wrap) return;
    wrap.innerHTML = "";
    var E = D.seasonality.annual_tier_swings;
    var yrs = E.years;

    var W = 820, H = 305, ml = 46, mr = 28, mt = 26, mb = 32;
    var pw = W - ml - mr, ph = H - mt - mb;
    var maxY = Math.ceil((Math.max.apply(null, E.frontier.concat(E.micro, E.metro)) + 0.8) / 2) * 2;
    var xOf = function (i) { return ml + (i / (yrs.length - 1)) * pw; };
    var yOf = function (v) { return mt + ph - (v / maxY) * ph; };

    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Annual median seasonal unemployment swing by OMB peer tier, 1990 to 2024" }, wrap);
    svgEl("rect", { x: 0, y: 0, width: W, height: H, fill: C.white }, svg);

    // Subtle shock year bands (2008-2009 and 2020)
    var i08 = yrs.indexOf(2008), i09 = yrs.indexOf(2009), i20 = yrs.indexOf(2020);
    if (i08 >= 0 && i09 >= 0) {
      svgEl("rect", { x: xOf(i08) - 4, y: mt, width: (xOf(i09) - xOf(i08)) + 8, height: ph, fill: "#EFECE4" }, svg);
      var l08 = svgEl("text", { x: (xOf(i08) + xOf(i09)) / 2, y: mt + 12, "text-anchor": "middle", fill: C.slate, "font-size": 9.5, "font-family": "Inter, sans-serif" }, svg);
      l08.textContent = "2008–09";
    }
    if (i20 >= 0) {
      svgEl("rect", { x: xOf(i20) - 5, y: mt, width: 10, height: ph, fill: "#EFECE4" }, svg);
      var l20 = svgEl("text", { x: xOf(i20), y: mt + 12, "text-anchor": "middle", fill: C.slate, "font-size": 9.5, "font-family": "Inter, sans-serif" }, svg);
      l20.textContent = "2020";
    }

    for (var gv = 0; gv <= maxY; gv += 2) {
      var gy = yOf(gv);
      svgEl("line", { x1: ml, x2: W - mr, y1: gy, y2: gy, stroke: C.grid, "stroke-width": 1 }, svg);
      var yt = svgEl("text", { x: ml - 8, y: gy + 4, "text-anchor": "end", fill: C.slate, "font-size": 10.5, "font-family": "IBM Plex Mono, monospace" }, svg);
      yt.textContent = gv + " pts";
    }

    yrs.forEach(function (yr, i) {
      if (yr % 5 === 0 || yr === 2024) {
        var xt = svgEl("text", { x: xOf(i), y: H - 10, "text-anchor": "middle", fill: C.slate, "font-size": 10.5, "font-family": "IBM Plex Mono, monospace" }, svg);
        xt.textContent = String(yr);
      }
    });

    var xs = yrs.map(function (_, i) { return xOf(i); });
    svgEl("path", { d: buildPath(xs, E.metro.map(yOf)), fill: "none", stroke: C.slateBar, "stroke-width": 1.8, "stroke-dasharray": "2,3" }, svg);
    svgEl("path", { d: buildPath(xs, E.micro.map(yOf)), fill: "none", stroke: C.slateBar, "stroke-width": 1.8 }, svg);
    svgEl("path", { d: buildPath(xs, E.frontier.map(yOf)), fill: "none", stroke: C.apricot, "stroke-width": 2.6 }, svg);

    // High and low markers on Rural-Frontier line (R-computed extrema)
    if (E.frontier_high) {
      var hi = E.frontier_high;
      var hiIdx = yrs.indexOf(hi.year);
      if (hiIdx >= 0) {
        var hxPt = xOf(hiIdx), hyPt = yOf(hi.swing);
        svgEl("circle", { cx: hxPt, cy: hyPt, r: 4.5, fill: C.apricot, stroke: C.white, "stroke-width": 1.6 }, svg);
        var hiLbl = svgEl("text", {
          x: hxPt + 7,
          y: Math.max(mt + 11, hyPt - 8),
          "text-anchor": "start",
          fill: C.apricot,
          stroke: C.white,
          "stroke-width": 3,
          "paint-order": "stroke",
          "font-size": 10.5,
          "font-weight": 700,
          "font-family": "Inter, sans-serif"
        }, svg);
        hiLbl.textContent = "High: " + hi.swing.toFixed(1) + " pts (" + hi.year + ")";
      }
    }
    if (E.frontier_low) {
      var lo = E.frontier_low;
      var loIdx = yrs.indexOf(lo.year);
      if (loIdx >= 0) {
        var lxPt = xOf(loIdx), lyPt = yOf(lo.swing);
        svgEl("circle", { cx: lxPt, cy: lyPt, r: 4.5, fill: C.apricot, stroke: C.white, "stroke-width": 1.6 }, svg);
        var loLbl = svgEl("text", {
          x: lxPt + 6,
          y: lyPt - 10,
          "text-anchor": "end",
          fill: C.apricot,
          stroke: C.white,
          "stroke-width": 3,
          "paint-order": "stroke",
          "font-size": 10.5,
          "font-weight": 700,
          "font-family": "Inter, sans-serif"
        }, svg);
        loLbl.textContent = "Low: " + lo.swing.toFixed(1) + " pts (" + lo.year + ")";
      }
    }

    var hoverLine = svgEl("line", { y1: mt, y2: mt + ph, stroke: C.navy, "stroke-width": 1, opacity: 0, "stroke-dasharray": "2,2" }, svg);
    var overlay = svgEl("rect", { x: ml, y: mt, width: pw, height: ph, fill: "transparent", cursor: "crosshair" }, svg);
    overlay.addEventListener("mousemove", function (evt) {
      var rect = svg.getBoundingClientRect();
      var mx = ((evt.clientX - rect.left) / rect.width) * W;
      var i = Math.max(0, Math.min(yrs.length - 1, Math.round(((mx - ml) / pw) * (yrs.length - 1))));
      var hx = xOf(i);
      hoverLine.setAttribute("x1", hx); hoverLine.setAttribute("x2", hx); hoverLine.setAttribute("opacity", 0.5);
      showTip(evt, "<strong>" + yrs[i] + " Median Annual Swing</strong><br>" +
        "Rural-Frontier: " + E.frontier[i].toFixed(1) + " pct. pts.<br>" +
        "Micropolitan: " + E.micro[i].toFixed(1) + " pct. pts.<br>" +
        "Urban Metro: " + E.metro[i].toFixed(1) + " pct. pts.");
    });
    overlay.addEventListener("mouseleave", function () { hoverLine.setAttribute("opacity", 0); hideTip(); });
  }

  function renderSeasEraTable() {
    var tbody = document.getElementById("ue-seas-era-table-body");
    if (!tbody) return;
    tbody.innerHTML = D.seasonality.era_table.map(function (r) {
      var isTier = r.row_type === "tier";
      var nameCell = isTier
        ? r.label
        : '<button type="button" class="ue-cty-link" data-fips="' + r.fips + '">' + r.label + '</button>';
      var chgVal = r.pct_chg_90s_to_recent;
      var chgStr = (chgVal > 0 ? "+" : (chgVal < 0 ? "\u2212" : "")) + Math.abs(chgVal) + "%";
      return '<tr class="' + (isTier ? "ue-tier-row" : "") + '">' +
        '<td' + (isTier ? "" : ' class="ue-indent-cell"') + ">" + nameCell + "</td>" +
        '<td class="num">' + r.sw_1990s.toFixed(1) + " pts</td>" +
        '<td class="num">' + r.sw_2000_07.toFixed(1) + " pts</td>" +
        '<td class="num">' + r.sw_recent.toFixed(1) + " pts</td>" +
        '<td class="num">' + r.sw_2024.toFixed(1) + " pts</td>" +
        '<td class="num">' + chgStr + "</td>" +
        "</tr>";
    }).join("");

    tbody.querySelectorAll(".ue-cty-link").forEach(function (btn) {
      btn.addEventListener("click", function () {
        selectCountyAndJump(btn.getAttribute("data-fips"), true);
      });
    });
  }

  // ---------------------------------------------------------------------------
  // VIEW 4: ALL 36 COUNTIES (8x6 TILE CARTOGRAM + MASTER TABLE)
  // ---------------------------------------------------------------------------
  function lerpHex(hexA, hexB, t) {
    var clamp = Math.max(0, Math.min(1, t));
    var a = [parseInt(hexA.slice(1, 3), 16), parseInt(hexA.slice(3, 5), 16), parseInt(hexA.slice(5, 7), 16)];
    var b = [parseInt(hexB.slice(1, 3), 16), parseInt(hexB.slice(3, 5), 16), parseInt(hexB.slice(5, 7), 16)];
    var r = Math.round(a[0] + (b[0] - a[0]) * clamp);
    var g = Math.round(a[1] + (b[1] - a[1]) * clamp);
    var bl = Math.round(a[2] + (b[2] - a[2]) * clamp);
    return "#" + [r, g, bl].map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
  }

  function renderTileMap() {
    var grid = document.getElementById("ue-tile-grid");
    var scale = document.getElementById("ue-tile-scale");
    if (!grid) return;
    grid.innerHTML = "";

    var m = state.mapMetric;
    var vals = D.counties.map(function (c) { return c[m]; });
    var minV = Math.min.apply(null, vals);
    var maxV = Math.max.apply(null, vals);

    var fmtFn = function (v) {
      if (m === "rate_12mo") return v.toFixed(1) + "%";
      if (m === "swing_pp") return v.toFixed(1) + " pts";
      var sign = v > 0 ? "+" : (v < 0 ? "\u2212" : "");
      if (m === "chg_2019_pp") return sign + Math.abs(v).toFixed(1);
      return sign + Math.round(Math.abs(v)) + "%";
    };

    var maxY = 6;
    D.counties.forEach(function (c) {
      var v = c[m];
      var t = (maxV === minV) ? 0.5 : (v - minV) / (maxV - minV);
      var bg = m === "lf_10yr_pct"
        ? (v < 0 ? lerpHex("#CBD5E1", "#94A3B8", Math.abs(v) / Math.max(1, Math.abs(minV))) : lerpHex("#F4EFE6", C.teal, v / Math.max(1, maxV)))
        : lerpHex("#F6EFE8", C.apricot, t);
      var dark = (m === "lf_10yr_pct" ? (v > maxV * 0.55) : (t > 0.58));

      var tile = document.createElement("button");
      tile.type = "button";
      tile.className = "ue-tile" + (c.fips === state.fips ? " selected" : "");
      tile.style.gridColumn = c.tx;
      tile.style.gridRow = (maxY - c.ty + 1);
      tile.style.background = bg;
      tile.style.color = dark ? "#FFFFFF" : C.navy;
      tile.innerHTML = '<span class="ue-tile-abbr">' + c.abbr + '</span><span class="ue-tile-val">' + fmtFn(v) + '</span>';

      tile.addEventListener("mousemove", function (evt) {
        showTip(evt, "<strong>" + c.name + " County</strong><br>12-mo avg: " + fmtPct(c.rate_12mo, 1) + " (Rank #" + c.rank_12mo + ")<br>Seasonal swing: " + c.swing_pp.toFixed(1) + " pct. pts.<br>vs. 2019: " + fmtSignedPP(c.chg_2019_pp, 1) + "<br>10-yr LF: " + fmtSignedPct(c.lf_10yr_pct, 1) + "<br><em>Click to view county profile above</em>");
      });
      tile.addEventListener("mouseleave", hideTip);
      tile.addEventListener("click", function () { selectCountyAndJump(c.fips, true); });
      grid.appendChild(tile);
    });

    if (scale) {
      var barBg = m === "lf_10yr_pct"
        ? "linear-gradient(90deg, #94A3B8, #F4EFE6, #3D6B7E)"
        : "linear-gradient(90deg, #F6EFE8, #C05621)";
      scale.innerHTML = "<span>" + fmtFn(minV) + '</span><span class="ue-scale-bar" style="background:' + barBg + ';"></span><span>' + fmtFn(maxV) + "</span>";
    }
  }

  function renderTable() {
    var tbody = document.getElementById("ue-table-body");
    if (!tbody) return;
    var q = state.search.trim().toLowerCase();
    var rows = D.counties.filter(function (c) {
      if (state.tierFilter !== "all" && c.peer !== state.tierFilter) return false;
      if (q && (c.name + " " + c.region + " " + c.peer).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });

    var sk = state.tableSort.key;
    var sd = state.tableSort.dir === "asc" ? 1 : -1;
    rows.sort(function (a, b) {
      var va = a[sk], vb = b[sk];
      if (typeof va === "string") return va.localeCompare(vb) * sd;
      return ((va == null ? -9999 : va) - (vb == null ? -9999 : vb)) * sd;
    });

    tbody.innerHTML = rows.map(function (c) {
      var tierShort = c.peer === "Urban (Metropolitan)" ? "Metro" : (c.peer === "Micropolitan" ? "Micro" : "Frontier");
      return "<tr>" +
        '<td><button type="button" class="ue-cty-link" data-fips="' + c.fips + '">' + c.name + "</button></td>" +
        "<td>" + tierShort + "</td>" +
        '<td class="num">' + fmtPct(c.rate_12mo, 1) + "</td>" +
        '<td class="num">#' + c.rank_12mo + "</td>" +
        '<td class="num">' + fmtPct(c.latest_rate, 1) + "</td>" +
        '<td class="num">' + c.swing_pp.toFixed(1) + " pts</td>" +
        '<td class="num">' + fmtSignedPts(c.chg_2019_pp, 1) + "</td>" +
        '<td class="num">' + fmtInt(c.lf_2025) + "</td>" +
        '<td class="num">' + fmtSignedPct(c.lf_10yr_pct, 1) + "</td>" +
        "</tr>";
    }).join("");

    tbody.querySelectorAll(".ue-cty-link").forEach(function (btn) {
      btn.addEventListener("click", function () {
        selectCountyAndJump(btn.getAttribute("data-fips"), true);
      });
    });
    updateSortHeaders("ue-table", state.tableSort);
  }

  function initControls() {
    document.querySelectorAll("[data-cty-range]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.ctyRange = btn.getAttribute("data-cty-range");
        document.querySelectorAll("[data-cty-range]").forEach(function (b) { b.classList.toggle("active", b === btn); });
        renderCountyHistory(getCounty());
      });
    });

    document.querySelectorAll("[data-sw-u3-range]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.swU3Range = btn.getAttribute("data-sw-u3-range");
        document.querySelectorAll("[data-sw-u3-range]").forEach(function (b) { b.classList.toggle("active", b === btn); });
        renderStateU3Chart();
      });
    });

    document.querySelectorAll("#ue-chg2019-table th.sortable").forEach(function (th) {
      th.addEventListener("click", function () {
        var key = th.getAttribute("data-sort");
        if (state.chgSort.key === key) {
          state.chgSort.dir = state.chgSort.dir === "asc" ? "desc" : "asc";
        } else {
          state.chgSort.key = key;
          state.chgSort.dir = (key === "name" || key === "region") ? "asc" : "desc";
        }
        renderChg2019Table();
      });
    });

    document.querySelectorAll("[data-seas-overlay]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.seasOverlay = btn.getAttribute("data-seas-overlay");
        document.querySelectorAll("[data-seas-overlay]").forEach(function (b) { b.classList.toggle("active", b === btn); });
        renderSeasCalendarChart();
      });
    });

    document.querySelectorAll("[data-map-metric]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.mapMetric = btn.getAttribute("data-map-metric");
        document.querySelectorAll("[data-map-metric]").forEach(function (b) { b.classList.toggle("active", b === btn); });
        renderTileMap();
      });
    });

    document.querySelectorAll("[data-tier-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.tierFilter = btn.getAttribute("data-tier-filter");
        document.querySelectorAll("[data-tier-filter]").forEach(function (b) { b.classList.toggle("active", b === btn); });
        renderTable();
      });
    });

    var searchEl = document.getElementById("ue-table-search");
    if (searchEl) {
      searchEl.addEventListener("input", function () {
        state.search = searchEl.value;
        renderTable();
      });
    }

    document.querySelectorAll("#ue-table th.sortable").forEach(function (th) {
      th.addEventListener("click", function () {
        var key = th.getAttribute("data-sort");
        if (state.tableSort.key === key) {
          state.tableSort.dir = state.tableSort.dir === "asc" ? "desc" : "asc";
        } else {
          state.tableSort.key = key;
          state.tableSort.dir = key === "name" || key === "peer" ? "asc" : "desc";
        }
        renderTable();
      });
    });
  }

  // Boot
  initTabs();
  initCountySelect();
  initControls();
  renderCountyView();
  renderStateView();
  renderSeasonalityView();
  renderTileMap();
  renderTable();
})();
