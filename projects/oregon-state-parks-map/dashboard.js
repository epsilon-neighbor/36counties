/* ==========================================================================
   dashboard.js — Oregon State Parks Map Dashboard (36counties.org)
   Single-flow Track B prototype: Statewide map on top -> County selector ->
   Zoomed county map + Use-Type breakdown + sortable county park sites table.
   Reads pre-computed R bundle window.STATE_PARKS_BUNDLE.
   ========================================================================== */
(function () {
  "use strict";

  var B = window.STATE_PARKS_BUNDLE;
  if (!B) return;

  var SVG_NS = "http://www.w3.org/2000/svg";

  var USE_COLORS = {
    "Camping": "#1B5E3F",
    "Day Use": "#3D6B7E",
    "Greenway": "#C9923B",
    "Undeveloped": "#7C4D6B",
    "Other": "#6B7294"
  };
  var USE_ORDER = ["Camping", "Day Use", "Greenway", "Undeveloped", "Other"];

  var QUICK_CHIPS = [
    { county: "Marion", label: "Marion" },
    { county: "Lane", label: "Lane" },
    { county: "Gilliam", label: "Gilliam" },
    { county: "Clatsop", label: "Clatsop" },
    { county: "Deschutes", label: "Deschutes" },
    { county: "Morrow", label: "Morrow (0 sites)" }
  ];

  var LABEL_OFFSET = {
    "Washington": [-11, 5],
    "Multnomah": [13, -4]
  };

  var state = {
    selectedCounty: "Marion",
    sortCol: "in_acres",
    sortDir: "desc",
    tableSearch: "",
    stateUses: new Set(USE_ORDER),
    tableUses: new Set(USE_ORDER)
  };

  function resetTableUses() {
    state.tableUses = new Set(USE_ORDER);
    document.querySelectorAll('#sp-table-use input[type="checkbox"]').forEach(function (cb) {
      cb.checked = true;
    });
  }

  var hasDeepLinkCounty = false;

  var tip = document.createElement("div");
  tip.className = "sp-tooltip";
  document.body.appendChild(tip);

  function el(tag, attrs, txt) {
    var n = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        n.setAttribute(k, String(attrs[k]));
      });
    }
    if (txt != null) n.textContent = String(txt);
    return n;
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtAcres(val) {
    var n = Number(val || 0);
    if (n === 0) return "0";
    if (n < 10) return n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return Math.round(n).toLocaleString("en-US");
  }

  function fmtInt(val) {
    return Math.round(Number(val || 0)).toLocaleString("en-US");
  }

  function ordinal(n) {
    var s = ["th", "st", "nd", "rd"];
    var v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  function showTip(evt, html) {
    tip.innerHTML = html;
    tip.classList.add("show");
    var pad = 14;
    var w = 285;
    var h = 130;
    var x = evt.clientX + pad;
    var y = evt.clientY - 12;
    if (x + w > window.innerWidth) x = evt.clientX - w;
    if (y + h > window.innerHeight) y = evt.clientY - h;
    tip.style.left = Math.max(8, x) + "px";
    tip.style.top = Math.max(8, y) + "px";
  }

  function hideTip() {
    tip.classList.remove("show");
  }

  function findCounty(name) {
    var i;
    for (i = 0; i < B.counties.length; i++) {
      if (B.counties[i].name === name) return B.counties[i];
    }
    return null;
  }

  function nestedCirclesSvg(refs, radiusFn, fill, stroke, opacity, fmtFn) {
    var valid = refs.filter(function (v) { return radiusFn(v) >= 1.2; });
    if (valid.length === 0) valid = [refs[refs.length - 1]];
    var maxR = Math.max.apply(null, valid.map(radiusFn).concat([6]));
    var items = valid.slice().sort(function (a, b) { return b - a; }).map(function (val) {
      return { val: val, r: Math.max(1.2, radiusFn(val)), lineY: 0 };
    });
    var minGap = 13;
    var boxH = Math.ceil(maxR * 2 + 14);
    var baseY = boxH - 4;
    var labelYs = [];
    items.forEach(function (it, i) {
      it.lineY = baseY - 2 * it.r;
      var ly = it.lineY + 3.5;
      if (i > 0 && ly < labelYs[i - 1] + minGap) {
        ly = labelYs[i - 1] + minGap;
      }
      labelYs.push(ly);
    });
    var maxLabelY = labelYs.length ? labelYs[labelYs.length - 1] : baseY;
    if (maxLabelY + 4 > boxH) boxH = Math.ceil(maxLabelY + 6);
    var boxW = Math.ceil(maxR * 2 + 88);
    var cx = maxR + 4;
    var s = el("svg", { width: boxW, height: boxH, viewBox: "0 0 " + boxW + " " + boxH });
    items.forEach(function (it, i) {
      var cy = baseY - it.r;
      var ly = labelYs[i];
      s.appendChild(el("circle", {
        cx: cx,
        cy: cy,
        r: it.r.toFixed(1),
        fill: fill,
        "fill-opacity": opacity,
        stroke: stroke,
        "stroke-width": 1.2
      }));
      var tickEndX = cx + maxR + 10;
      if (Math.abs((ly - 3.5) - it.lineY) > 1.5) {
        s.appendChild(el("polyline", {
          points: cx + "," + it.lineY.toFixed(1) + " " + (cx + maxR + 4).toFixed(1) + "," + it.lineY.toFixed(1) + " " + tickEndX.toFixed(1) + "," + (ly - 3.5).toFixed(1),
          fill: "none",
          stroke: "#94A3B8",
          "stroke-dasharray": "2,2",
          "stroke-width": 0.9
        }));
      } else {
        s.appendChild(el("line", {
          x1: cx,
          x2: tickEndX,
          y1: it.lineY,
          y2: it.lineY,
          stroke: "#94A3B8",
          "stroke-dasharray": "2,2",
          "stroke-width": 0.9
        }));
      }
      s.appendChild(el("text", {
        x: cx + maxR + 13,
        y: ly.toFixed(1),
        "font-size": 10.5,
        fill: "#475569"
      }, fmtFn(it.val)));
    });
    return s;
  }

  function unitDetailsText(row) {
    var parts = [];
    if (row.n_counties > 1 && row.other_counties) {
      parts.push("Also in " + row.other_counties + " (" + fmtAcres(row.total_acres) + " ac total)");
    }
    if (row.shoreline_diff > 5) {
      parts.push("Includes " + fmtAcres(row.shoreline_diff) + " ac shoreline outside county line");
    }
    if (row.n_parcels > 1) {
      parts.push(row.n_parcels + " parcels");
    }
    return parts.length > 0 ? parts.join(" · ") : "Single county";
  }

  // --------------------------------------------------------------------------
  // 1. Statewide Overview Map
  // --------------------------------------------------------------------------
  function renderStateMap() {
    var host = document.getElementById("sp-state-map");
    var legBar = document.getElementById("sp-state-legend");
    if (!host || !legBar) return;

    var pMode = document.getElementById("sp-size-mode").value;
    var showLabels = document.getElementById("sp-show-labels").checked;

    var sw = B.statewide;
    var svg = el("svg", {
      viewBox: "0 0 " + sw.width + " " + sw.height,
      role: "img",
      "aria-label": "Map of Oregon showing OPRD State Park units sized by acreage and colored by use type"
    });

    // Layer 1: 36 county polygons (clickable)
    var gCty = el("g", { id: "layer-state-counties" });
    B.counties.forEach(function (c) {
      var cls = c.name === state.selectedCounty ? "cty-poly is-selected" : "cty-poly";
      var p = el("path", { d: c.state_d, class: cls });
      p.addEventListener("mousemove", function (e) {
        var unitWord = c.units === 1 ? "unit" : "units";
        showTip(
          e,
          "<strong>" + esc(c.name) + " County</strong> (" + esc(c.peer) + ")<br>" +
          "OPRD units: <strong>" + c.units + " " + unitWord + "</strong><br>" +
          "Acres in county: <strong>" + fmtAcres(c.acres) + " ac</strong><br>" +
          "<span style=\"color:#52525B;font-size:0.73rem;\">Click to inspect county</span>"
        );
      });
      p.addEventListener("mouseleave", hideTip);
      p.addEventListener("click", function () {
        selectCounty(c.name, true);
      });
      gCty.appendChild(p);
    });
    svg.appendChild(gCty);

    // Layer 2: Park dots (largest drawn first so small dots remain hoverable)
    var parks = B.state_parks.filter(function (p) {
      return state.stateUses.has(p.use);
    });
    var pMaxAcres = Math.max.apply(null, B.state_parks.map(function (p) { return p.acres || 0; }).concat([1]));
    var isAcre = pMode !== "uniform";

    function parkR(acres) {
      var a = acres || 0;
      if (pMode === "strict_acres") return Math.max(0.9, Math.sqrt(a / pMaxAcres) * 28);
      if (pMode === "true_scale") return Math.max(0.75, Math.sqrt(a * 43560 / Math.PI) * sw.scale_px);
      return 2.9;
    }

    var gParks = el("g", { id: "layer-state-parks" });
    parks.slice().sort(function (a, b) { return (b.acres || 0) - (a.acres || 0); }).forEach(function (p) {
      var r = parkR(p.acres);
      var col = USE_COLORS[p.use] || "#6B7294";
      var dot = el("circle", {
        cx: p.x,
        cy: p.y,
        r: r.toFixed(2),
        fill: col,
        "fill-opacity": isAcre ? 0.25 : 0.86,
        stroke: isAcre ? col : "#FFFFFF",
        "stroke-opacity": 1,
        "stroke-width": isAcre ? 1.2 : 0.65,
        class: "park-dot"
      });
      dot.addEventListener("mousemove", function (e) {
        var extra = p.n_counties > 1 ? " (" + p.n_counties + " counties)" : "";
        showTip(
          e,
          "<strong>" + esc(p.name) + "</strong><br>" +
          "Use: " + esc(p.raw_use) + "<br>" +
          "Designation: " + esc(p.designation) + "<br>" +
          "Total area: <strong>" + fmtAcres(p.acres) + " acres</strong><br>" +
          "County: " + esc(p.counties) + extra
        );
      });
      dot.addEventListener("mouseleave", hideTip);
      dot.addEventListener("click", function () {
        if (p.primary_county) selectCounty(p.primary_county, true);
      });
      gParks.appendChild(dot);
    });
    svg.appendChild(gParks);

    // Layer 3: County labels
    if (showLabels) {
      var gLbl = el("g", { id: "layer-state-labels" });
      B.counties.forEach(function (c) {
        var off = LABEL_OFFSET[c.name] || [0, 0];
        var cls = c.name === state.selectedCounty ? "cty-label is-selected" : "cty-label";
        gLbl.appendChild(el("text", {
          x: (c.state_cx + off[0]).toFixed(1),
          y: (c.state_cy + 3 + off[1]).toFixed(1),
          class: cls
        }, c.name));
      });
      svg.appendChild(gLbl);
    }

    host.innerHTML = "";
    host.appendChild(svg);

    // Dynamic legend
    legBar.innerHTML = "";
    var left = document.createElement("div");
    left.className = "sp-legend-group";
    var counts = {};
    parks.forEach(function (p) { counts[p.use] = (counts[p.use] || 0) + 1; });
    var t = document.createElement("span");
    t.className = "sp-legend-title";
    t.textContent = "Use Type (" + parks.length + " sites)";
    left.appendChild(t);
    USE_ORDER.forEach(function (u) {
      if (!counts[u]) return;
      var col = USE_COLORS[u];
      var item = document.createElement("span");
      item.style.cssText = "display:inline-flex;align-items:center;gap:5px;font-size:0.78rem;";
      item.innerHTML =
        '<svg width="13" height="13"><circle cx="6.5" cy="6.5" r="4.8" fill="' + col +
        '" fill-opacity="' + (isAcre ? "0.25" : "0.86") + '" stroke="' + (isAcre ? col : "#FFFFFF") +
        '" stroke-width="1.2"/></svg>' + esc(u) + " (" + counts[u] + ")";
      left.appendChild(item);
    });
    legBar.appendChild(left);

    var right = document.createElement("div");
    right.className = "sp-legend-group";
    if (pMode === "uniform") {
      right.innerHTML =
        '<span class="sp-legend-title">Dot Size</span>' +
        '<span style="font-size:0.78rem;">Uniform site center (r = 2.9 px)</span>';
    } else if (pMode === "strict_acres") {
      var st = document.createElement("span");
      st.className = "sp-legend-title";
      st.textContent = "Strict √Acreage Scale";
      right.appendChild(st);
      right.appendChild(nestedCirclesSvg(
        [500, 4000, 18000],
        function (val) { return Math.sqrt(val / pMaxAcres) * 28; },
        "#475569", "#475569", 0.25,
        function (v) { return (v >= 1000 ? (v / 1000) + "k" : v) + " ac"; }
      ));
    } else {
      var acPerPx2 = (1 / (sw.scale_px * sw.scale_px)) / 43560;
      var pt = document.createElement("span");
      pt.className = "sp-legend-title";
      pt.textContent = "1:1 Scale (" + acPerPx2.toFixed(0) + " ac/px²)";
      right.appendChild(pt);
      right.appendChild(nestedCirclesSvg(
        [4000, 18000],
        function (val) { return Math.sqrt(val * 43560 / Math.PI) * sw.scale_px; },
        "#475569", "#475569", 0.25,
        function (v) { return (v / 1000) + "k ac"; }
      ));
    }
    legBar.appendChild(right);
  }

  // --------------------------------------------------------------------------
  // 2. County Selector & Summary Banner + KPIs
  // --------------------------------------------------------------------------
  function populateCountyControls() {
    var sel = document.getElementById("county-select");
    if (sel && sel.options.length === 0) {
      B.counties.forEach(function (c) {
        var opt = document.createElement("option");
        opt.value = c.name;
        opt.textContent = c.name + " County (" + c.units + (c.units === 1 ? " unit)" : " units)");
        sel.appendChild(opt);
      });
    }

    var chipHost = document.getElementById("sp-county-chips");
    if (chipHost && chipHost.querySelectorAll("button").length === 0) {
      QUICK_CHIPS.forEach(function (ch) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "sp-chip";
        btn.setAttribute("data-county", ch.county);
        btn.textContent = ch.label;
        btn.addEventListener("click", function () {
          selectCounty(ch.county, false);
        });
        chipHost.appendChild(btn);
      });
    }

    // Honor URL ?county= if present on initial load
    var params = new URLSearchParams(window.location.search);
    var q = params.get("county");
    if (q) {
      var lower = q.trim().toLowerCase();
      for (var i = 0; i < B.counties.length; i++) {
        if (B.counties[i].name.toLowerCase() === lower) {
          state.selectedCounty = B.counties[i].name;
          hasDeepLinkCounty = true;
          break;
        }
      }
    }
    if (sel) sel.value = state.selectedCounty;
  }

  function syncChipActive() {
    var chips = document.querySelectorAll("#sp-county-chips .sp-chip");
    chips.forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-county") === state.selectedCounty);
    });
  }

  function selectCounty(name, shouldScroll) {
    if (!findCounty(name)) return;
    hideTip();
    state.selectedCounty = name;
    state.tableSearch = "";
    resetTableUses();
    var searchEl = document.getElementById("sp-table-search");
    if (searchEl) searchEl.value = "";

    var sel = document.getElementById("county-select");
    if (sel && sel.value !== name) {
      sel.value = name;
      // Notify assets/deep-link.js so URL ?county= updates cleanly
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }

    syncChipActive();
    renderStateMap();
    renderCountySection();

    if (shouldScroll) {
      var sec = document.getElementById("sp-county-section");
      if (sec && typeof sec.scrollIntoView === "function") {
        sec.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }

  function renderCountyBannerAndKpis(c) {
    var banner = document.getElementById("sp-county-banner");
    var kpis = document.getElementById("sp-kpi-grid");
    if (!banner || !kpis) return;

    if (c.units === 0) {
      banner.innerHTML =
        "<strong>" + esc(c.name) + " County</strong> contains zero state-owned OPRD State Park units in this boundary inventory. " +
        "That does not mean a lack of public outdoor space; this dataset excludes Umatilla National Forest lands, Columbia River federal sites, and Morrow County parks such as Cutsforth and OHV Park.";
    } else {
      var unitWord = c.units === 1 ? "unit" : "units";
      var multiNote = c.multi_units > 0
        ? " " + c.multi_units + " of these " + (c.multi_units === 1 ? "unit crosses" : "units cross") + " a county line."
        : "";
      banner.innerHTML =
        "<strong>" + esc(c.name) + " County</strong> holds <strong>" + c.units + " OPRD State Park " + unitWord + "</strong> covering <strong>" +
        fmtAcres(c.acres) + " acres</strong> inside the county boundary, ranking <strong>" + ordinal(c.rank_acres) +
        "</strong> statewide for acreage and <strong>" + ordinal(c.rank_units) + "</strong> for unit count. " +
        "The largest site inside the county is <strong>" + esc(c.largest_name) + "</strong> at " +
        fmtAcres(c.largest_acres) + " acres." + multiNote;
    }

    var smallNote = c.small ? "Small pop. (<10k residents)" : fmtInt(c.pop) + " residents (2025 PEP)";
    var campNote = c.units === 0
      ? "0 of 30 counties with camping"
      : (c.camping_units > 0 ? fmtAcres(c.camping_acres) + " acres in county" : "Day-use, greenway, or undeveloped only");

    kpis.innerHTML =
      '<div class="sp-kpi">' +
        '<div class="sp-kpi-label">OPRD Park Units</div>' +
        '<div class="sp-kpi-value">' + c.units + '</div>' +
        '<div class="sp-kpi-note">' + (c.units === 0 ? "36th of 36 counties" : ordinal(c.rank_units) + " of 36 counties") + '</div>' +
      '</div>' +
      '<div class="sp-kpi">' +
        '<div class="sp-kpi-label">Acres in County</div>' +
        '<div class="sp-kpi-value">' + fmtAcres(c.acres) + '</div>' +
        '<div class="sp-kpi-note">' + (c.units === 0 ? "Excludes federal &amp; county parks" : ordinal(c.rank_acres) + " of 36 counties") + '</div>' +
      '</div>' +
      '<div class="sp-kpi">' +
        '<div class="sp-kpi-label">Camping Parks</div>' +
        '<div class="sp-kpi-value">' + c.camping_units + '</div>' +
        '<div class="sp-kpi-note">' + campNote + '</div>' +
      '</div>' +
      '<div class="sp-kpi">' +
        '<div class="sp-kpi-label">Acres per 1,000 Residents</div>' +
        '<div class="sp-kpi-value">' + (c.units === 0 ? "0.0" : Number(c.acres_per_1k).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })) + '</div>' +
        '<div class="sp-kpi-note">' + smallNote + '</div>' +
      '</div>';
  }

  // --------------------------------------------------------------------------
  // 3. Zoomed County Map (with Mile Scale Bar & Top-3 Non-Overlapping Labels)
  // --------------------------------------------------------------------------
  function chooseScaleBarMiles(scalePxPerFoot) {
    var pxPerMile = scalePxPerFoot * 5280;
    var candidates = [1, 2, 5, 10, 15, 20, 25, 30, 50];
    var best = candidates[0];
    var bestDiff = Infinity;
    candidates.forEach(function (mi) {
      var w = mi * pxPerMile;
      if (w >= 62 && w <= 135) {
        var diff = Math.abs(w - 96);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = mi;
        }
      }
    });
    if (bestDiff === Infinity) {
      candidates.forEach(function (mi) {
        var diff = Math.abs(mi * pxPerMile - 90);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = mi;
        }
      });
    }
    return { miles: best, widthPx: best * pxPerMile };
  }

  function renderCountyMap(c, sites) {
    var titleEl = document.getElementById("sp-county-map-title");
    var subEl = document.getElementById("sp-county-map-sub");
    var wrap = document.getElementById("sp-county-map");
    var leg = document.getElementById("sp-county-legend");
    if (!wrap || !leg) return;

    if (titleEl) titleEl.textContent = c.name + " County State Parks Map";
    if (subEl) {
      subEl.textContent = c.units === 0
        ? "OPRD boundary layer shows zero state park units inside " + c.name + " County."
        : c.units + (c.units === 1 ? " unit" : " units") + " plotted inside " + c.name + " County, sized by in-county acreage and colored by use type.";
    }
    wrap.setAttribute("data-export-title", c.name + " County Oregon State Parks");

    var lc = B.local;
    var svg = el("svg", {
      viewBox: "0 0 " + lc.width + " " + lc.height,
      role: "img",
      "aria-label": c.name + " County map showing OPRD State Park units"
    });

    // Neighboring counties in light grey underneath (clickable context)
    var neighbors = (B.local_neighbors && B.local_neighbors[c.name]) || [];
    if (neighbors.length > 0) {
      var gNbr = el("g", { id: "layer-local-neighbors" });
      var gNbrLbl = el("g", { id: "layer-local-neighbor-labels" });
      neighbors.forEach(function (n) {
        if (!n.d) return;
        var np = el("path", { d: n.d, class: "cty-neighbor-poly" });
        np.addEventListener("mousemove", function (e) {
          showTip(
            e,
            "<strong>" + esc(n.name) + " County</strong><br>" +
            "<span style=\"color:#52525B;font-size:0.73rem;\">Click to switch county</span>"
          );
        });
        np.addEventListener("mouseleave", hideTip);
        np.addEventListener("click", function () {
          selectCounty(n.name, false);
        });
        gNbr.appendChild(np);

        var inBounds = n.lx >= 38 && n.lx <= lc.width - 38 && n.ly >= 18 && n.ly <= lc.height - 20;
        var nearScaleBar = n.lx < 165 && n.ly > lc.height - 46;
        if (inBounds && !nearScaleBar) {
          gNbrLbl.appendChild(el("text", {
            x: n.lx.toFixed(1),
            y: (n.ly + 3).toFixed(1),
            class: "cty-neighbor-label"
          }, n.name));
        }
      });
      svg.appendChild(gNbr);
      svg.appendChild(gNbrLbl);
    }

    svg.appendChild(el("path", { d: c.local_d, class: "cty-local-poly" }));

    if (sites.length === 0) {
      svg.appendChild(el("text", {
        x: lc.width / 2,
        y: lc.height / 2 - 4,
        "text-anchor": "middle",
        "font-size": 13.5,
        "font-weight": 600,
        fill: "#475569"
      }, "No OPRD State Park units inside " + c.name + " County"));
      svg.appendChild(el("text", {
        x: lc.width / 2,
        y: lc.height / 2 + 16,
        "text-anchor": "middle",
        "font-size": 11,
        fill: "#52525B"
      }, "Federal forest, river, and county parks are outside this dataset."));
    } else {
      var countyMaxAc = Math.max.apply(null, sites.map(function (s) { return s.in_acres || 0; }).concat([250]));
      function localR(ac) {
        return Math.max(4, Math.sqrt((ac || 0) / countyMaxAc) * 30);
      }

      var gDots = el("g", { id: "layer-local-dots" });
      sites.slice().sort(function (a, b) { return (b.in_acres || 0) - (a.in_acres || 0); }).forEach(function (s) {
        var col = USE_COLORS[s.use] || "#6B7294";
        var r = localR(s.in_acres);
        var dot = el("circle", {
          cx: s.lx,
          cy: s.ly,
          r: r.toFixed(1),
          fill: col,
          "fill-opacity": 0.25,
          stroke: col,
          "stroke-opacity": 1,
          "stroke-width": 1.4,
          class: "park-dot",
          "data-park-name": s.name
        });
        dot.addEventListener("mousemove", function (e) {
          var detail = s.n_counties > 1
            ? "<br>Total unit: " + fmtAcres(s.total_acres) + " ac (" + esc(s.other_counties) + ")"
            : "";
          showTip(
            e,
            "<strong>" + esc(s.name) + "</strong><br>" +
            "Use: " + esc(s.raw_use) + "<br>" +
            "Designation: " + esc(s.designation) + "<br>" +
            "In " + esc(c.name) + ": <strong>" + fmtAcres(s.in_acres) + " acres</strong>" + detail
          );
        });
        dot.addEventListener("mouseleave", hideTip);
        gDots.appendChild(dot);
      });
      svg.appendChild(gDots);

      // Edge-aware direct labels for up to 3 largest parks with vertical fallback
      var gLbl = el("g", { id: "layer-local-labels" });
      var placed = [];
      sites.slice().sort(function (a, b) { return (b.in_acres || 0) - (a.in_acres || 0); }).slice(0, 3).forEach(function (s) {
        var r = localR(s.in_acres);
        var shortName = s.name
          .replace(" Willamette River Greenway", " Greenway")
          .replace(" State Recreation Area", " SRA")
          .replace(" State Scenic Corridor", " Corridor")
          .replace(" State Recreation Site", " SRS")
          .replace(" State Natural Area", " SNA")
          .replace(" State Scenic Viewpoint", " SSV")
          .replace(" Memorial State Park", " SP");
        var estW = shortName.length * 6.0;
        var rightX = s.lx + r + 6;
        var leftX = s.lx - r - 6;
        var anchor = "start";
        var lx = rightX;

        if (rightX + estW <= lc.width - 12) {
          anchor = "start";
          lx = rightX;
        } else if (leftX - estW >= 12) {
          anchor = "end";
          lx = leftX;
        } else if ((lc.width - s.lx) >= s.lx) {
          anchor = "start";
          lx = Math.min(rightX, lc.width - 12 - estW);
        } else {
          anchor = "end";
          lx = Math.max(leftX, 12 + estW);
        }
        lx = Math.max(12, Math.min(lc.width - 12, lx));

        var x1 = anchor === "start" ? lx : lx - estW;
        var x2 = anchor === "start" ? lx + estW : lx;

        var offsets = [0, -16, 16, -30, 30];
        var chosenY = null;
        for (var k = 0; k < offsets.length; k++) {
          var cy = Math.max(18, Math.min(lc.height - 20, s.ly + 4 + offsets[k]));
          var hitsScale = x1 < 165 && cy > lc.height - 46;
          if (hitsScale) continue;
          var overlaps = placed.some(function (box) {
            return Math.abs(box.y - cy) < 14 && x1 < box.x2 + 6 && x2 > box.x1 - 6;
          });
          if (!overlaps) {
            chosenY = cy;
            break;
          }
        }
        if (chosenY === null) return;
        placed.push({ x1: x1, x2: x2, y: chosenY });
        gLbl.appendChild(el("text", {
          x: lx.toFixed(1),
          y: chosenY.toFixed(1),
          "text-anchor": anchor,
          class: "park-local-label",
          "data-park-name": s.name
        }, shortName));
      });
      svg.appendChild(gLbl);
    }

    // Geographic mile scale bar (bottom-left)
    if (c.local_scale_px > 0) {
      var sb = chooseScaleBarMiles(c.local_scale_px);
      var bx = 22;
      var by = lc.height - 18;
      var gSb = el("g", { id: "layer-scale-bar" });
      gSb.appendChild(el("line", { x1: bx, x2: bx + sb.widthPx, y1: by, y2: by, stroke: "#18181B", "stroke-width": 2 }));
      gSb.appendChild(el("line", { x1: bx, x2: bx, y1: by - 4, y2: by + 4, stroke: "#18181B", "stroke-width": 1.6 }));
      gSb.appendChild(el("line", { x1: bx + sb.widthPx, x2: bx + sb.widthPx, y1: by - 4, y2: by + 4, stroke: "#18181B", "stroke-width": 1.6 }));
      gSb.appendChild(el("text", {
        x: bx + sb.widthPx / 2,
        y: by - 7,
        "text-anchor": "middle",
        "font-size": 10,
        "font-weight": 600,
        fill: "#475569"
      }, sb.miles + " mi"));
      svg.appendChild(gSb);
    }

    wrap.innerHTML = "";
    wrap.appendChild(svg);

    // Local legend
    leg.innerHTML = "";
    if (sites.length === 0) {
      leg.style.display = "none";
      return;
    }
    leg.style.display = "flex";
    var maxAc = Math.max.apply(null, sites.map(function (s) { return s.in_acres || 0; }).concat([250]));
    var refVals = maxAc >= 4000 ? [500, 2500, Math.round(maxAc / 500) * 500] :
      maxAc >= 800 ? [100, 500, Math.round(maxAc / 100) * 100] :
        [50, Math.round(maxAc / 10) * 10];
    // Deduplicate ascending
    refVals = refVals.filter(function (v, idx, arr) { return v > 0 && arr.indexOf(v) === idx; });

    var lt = document.createElement("span");
    lt.className = "sp-legend-title";
    lt.textContent = "County Dot Scale (in-county acres)";
    var lgLeft = document.createElement("div");
    lgLeft.className = "sp-legend-group";
    lgLeft.appendChild(lt);
    lgLeft.appendChild(nestedCirclesSvg(
      refVals,
      function (v) { return Math.max(4, Math.sqrt(v / maxAc) * 30); },
      "#475569", "#475569", 0.25,
      function (v) { return fmtInt(v) + " ac"; }
    ));
    leg.appendChild(lgLeft);
  }

  // --------------------------------------------------------------------------
  // 4. County Use-Type Breakdown Panel
  // --------------------------------------------------------------------------
  function renderCountyBreakdown(c) {
    var host = document.getElementById("sp-county-breakdown");
    if (!host) return;

    if (c.units === 0) {
      var localContext = c.name === "Morrow"
        ? "Local outdoor recreation instead relies on county-managed parks, Umatilla National Forest lands in the south, and federal river access along the Columbia River."
        : "Federal, county, city, and port parks are outside this state-owned OPRD boundary inventory.";
      host.innerHTML =
        '<div class="sp-empty-panel">' +
          '<strong>Zero OPRD units in ' + esc(c.name) + ' County</strong><br>' +
          'Oregon Parks and Recreation Department holds no state park parcels inside ' + esc(c.name) + ' County. ' +
          localContext +
        '</div>' +
        '<div class="sp-facts-list">' +
          '<div><div class="sp-fact-k">Region</div><div class="sp-fact-v">' + esc(c.region) + '</div></div>' +
          '<div><div class="sp-fact-k">Peer Tier</div><div class="sp-fact-v">' + esc(c.peer) + '</div></div>' +
          '<div><div class="sp-fact-k">2025 Population</div><div class="sp-fact-v">' + fmtInt(c.pop) + '</div></div>' +
          '<div><div class="sp-fact-k">Multi-County Units</div><div class="sp-fact-v">0</div></div>' +
        '</div>';
      return;
    }

    var rows = [
      { key: "Camping", units: c.camping_units, acres: c.camping_acres },
      { key: "Day Use", units: c.dayuse_units, acres: c.dayuse_acres },
      { key: "Greenway", units: c.greenway_units, acres: c.greenway_acres },
      { key: "Undeveloped", units: c.undeveloped_units, acres: c.undeveloped_acres },
      { key: "Other", units: c.other_units, acres: c.other_acres }
    ];
    var totalAc = Math.max(c.acres, 0.1);

    var html = '<div class="sp-bk-list">';
    rows.forEach(function (r) {
      var pct = Math.max(0, Math.min(100, (r.acres / totalAc) * 100));
      var col = USE_COLORS[r.key] || "#6B7294";
      var valTxt = r.units === 0
        ? "0 units"
        : r.units + (r.units === 1 ? " unit · " : " units · ") + fmtAcres(r.acres) + " ac (" + pct.toFixed(0) + "%)";
      html +=
        '<div>' +
          '<div class="sp-bk-row-head">' +
            '<span class="sp-bk-name"><span class="sp-bk-dot" style="background:' + col + ';"></span>' + esc(r.key) + '</span>' +
            '<span class="sp-bk-val">' + valTxt + '</span>' +
          '</div>' +
          '<div class="sp-bk-track"><div class="sp-bk-fill" style="width:' + (r.units === 0 ? 0 : Math.max(2, pct)).toFixed(1) + '%;background:' + col + ';"></div></div>' +
        '</div>';
    });
    html += '</div>';

    html +=
      '<div class="sp-facts-list">' +
        '<div><div class="sp-fact-k">Region</div><div class="sp-fact-v">' + esc(c.region) + '</div></div>' +
        '<div><div class="sp-fact-k">Peer Tier</div><div class="sp-fact-v">' + esc(c.peer) + '</div></div>' +
        '<div><div class="sp-fact-k">2025 Population</div><div class="sp-fact-v">' + fmtInt(c.pop) + '</div></div>' +
        '<div><div class="sp-fact-k">Multi-County Units</div><div class="sp-fact-v">' + c.multi_units + '</div></div>' +
      '</div>';

    host.innerHTML = html;
  }

  // --------------------------------------------------------------------------
  // 5. Sortable & Searchable County Park Sites Table
  // --------------------------------------------------------------------------
  function syncCountyMapFilter(visibleSet) {
    document.querySelectorAll("#layer-local-dots .park-dot").forEach(function (dot) {
      var nm = dot.getAttribute("data-park-name");
      dot.classList.toggle("is-dimmed", visibleSet !== null && !visibleSet.has(nm));
    });
    document.querySelectorAll("#layer-local-labels .park-local-label").forEach(function (lbl) {
      var nm = lbl.getAttribute("data-park-name");
      lbl.classList.toggle("is-dimmed", visibleSet !== null && !visibleSet.has(nm));
    });
  }

  function renderCountyTable(c, allSites) {
    var titleEl = document.getElementById("sp-table-title");
    var subEl = document.getElementById("sp-table-sub");
    var exportWrap = document.getElementById("sp-table-export-wrap");
    var ctrlBar = document.getElementById("sp-table-controls");
    var statusEl = document.getElementById("sp-table-status");
    var tbody = document.getElementById("sp-county-tbody");
    if (!tbody) return;

    if (titleEl) {
      titleEl.textContent = c.name + " County OPRD Park Sites (" + allSites.length + ")";
    }
    if (subEl) {
      subEl.textContent = allSites.length === 0
        ? "No state-owned OPRD park units fall inside this county boundary."
        : "Click any column header to sort. Hover a row to highlight the park dot on the county map above.";
    }
    if (exportWrap) {
      exportWrap.setAttribute("data-export-title", c.name + " County OPRD State Park Sites");
    }

    if (ctrlBar) {
      ctrlBar.style.display = allSites.length === 0 ? "none" : "flex";
    }

    // Update sort indicators and ARIA sort state
    document.querySelectorAll("#sp-county-table thead th[data-sort]").forEach(function (th) {
      var col = th.getAttribute("data-sort");
      var isCurrent = col === state.sortCol;
      th.setAttribute("aria-sort", isCurrent ? (state.sortDir === "asc" ? "ascending" : "descending") : "none");
      var ind = th.querySelector(".sp-sort-ind");
      if (ind) {
        ind.textContent = isCurrent ? (state.sortDir === "asc" ? "▲" : "▼") : "";
      }
    });

    if (allSites.length === 0) {
      if (statusEl) statusEl.textContent = "";
      syncCountyMapFilter(null);
      tbody.innerHTML =
        '<tr><td colspan="5" style="text-align:center;color:#52525B;padding:1.1rem;">' +
        'No OPRD State Park units in ' + esc(c.name) + ' County.' +
        '</td></tr>';
      return;
    }

    var q = state.tableSearch.trim().toLowerCase();
    var filtered = allSites.filter(function (s) {
      if (!state.tableUses.has(s.use)) return false;
      if (!q) return true;
      var hay = (s.name + " " + s.use + " " + s.raw_use + " " + s.designation + " " + s.other_counties).toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    var dir = state.sortDir === "asc" ? 1 : -1;
    filtered.sort(function (a, b) {
      var av = a[state.sortCol];
      var bv = b[state.sortCol];
      if (state.sortCol === "in_acres") {
        return ((Number(av) || 0) - (Number(bv) || 0)) * dir;
      }
      if (state.sortCol === "details") {
        av = unitDetailsText(a);
        bv = unitDetailsText(b);
      }
      return String(av || "").localeCompare(String(bv || "")) * dir;
    });

    var filteredAcres = filtered.reduce(function (sum, s) {
      return sum + (Number(s.in_acres) || 0);
    }, 0);
    if (statusEl) {
      statusEl.textContent = filtered.length === allSites.length
        ? allSites.length + (allSites.length === 1 ? " site" : " sites") + " · " + fmtAcres(filteredAcres) + " ac"
        : "Showing " + filtered.length + " of " + allSites.length + " sites · " + fmtAcres(filteredAcres) + " ac";
    }
    if (filtered.length === allSites.length) {
      syncCountyMapFilter(null);
    } else {
      syncCountyMapFilter(new Set(filtered.map(function (s) { return s.name; })));
    }

    if (filtered.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="5" style="text-align:center;color:#52525B;padding:1rem;">' +
        'No matching park sites for your current filter.' +
        '</td></tr>';
      return;
    }

    tbody.innerHTML = "";
    filtered.forEach(function (s) {
      var col = USE_COLORS[s.use] || "#6B7294";
      var badge = s.n_counties > 1 ? '<span class="sp-badge">Multi-county</span>' : "";
      var useSub = (s.use === "Other" || s.raw_use.indexOf("/") !== -1)
        ? '<span class="sp-subtext">' + esc(s.raw_use) + '</span>'
        : "";
      var tr = document.createElement("tr");
      tr.innerHTML =
        '<td><span class="sp-park-name">' + esc(s.name) + '</span>' + badge + '</td>' +
        '<td><span class="sp-use-cell"><span class="sp-bk-dot" style="background:' + col + ';"></span>' + esc(s.use) + '</span>' + useSub + '</td>' +
        '<td>' + esc(s.designation) + '</td>' +
        '<td class="num">' + fmtAcres(s.in_acres) + '</td>' +
        '<td>' + esc(unitDetailsText(s)) + '</td>';

      tr.addEventListener("mouseenter", function () {
        document.querySelectorAll('#layer-local-dots .park-dot').forEach(function (dot) {
          if (dot.getAttribute("data-park-name") === s.name) {
            dot.classList.add("is-highlighted");
            if (dot.parentNode) dot.parentNode.appendChild(dot);
          }
        });
      });
      tr.addEventListener("mouseleave", function () {
        document.querySelectorAll('#layer-local-dots .park-dot.is-highlighted').forEach(function (dot) {
          dot.classList.remove("is-highlighted");
        });
      });

      tbody.appendChild(tr);
    });
  }

  function renderCountySection() {
    var c = findCounty(state.selectedCounty) || B.counties[0];
    var sites = B.county_sites[c.name] || [];
    if (!Array.isArray(sites)) sites = [];
    renderCountyBannerAndKpis(c);
    renderCountyMap(c, sites);
    renderCountyBreakdown(c);
    renderCountyTable(c, sites);
  }

  // --------------------------------------------------------------------------
  // 6. Wire Controls & Boot
  // --------------------------------------------------------------------------
  function bindEvents() {
    ["sp-size-mode", "sp-show-labels"].forEach(function (id) {
      var node = document.getElementById(id);
      if (node) node.addEventListener("change", renderStateMap);
    });

    var swUseEl = document.getElementById("sp-use-filter");
    if (swUseEl) {
      swUseEl.addEventListener("change", function (e) {
        var target = e.target;
        if (!target || target.type !== "checkbox") return;
        var allCb = swUseEl.querySelector('input[value="all"]');
        var itemCbs = swUseEl.querySelectorAll('input[type="checkbox"]:not([value="all"])');
        if (target.value === "all") {
          itemCbs.forEach(function (cb) { cb.checked = target.checked; });
        } else if (allCb) {
          var allChecked = true;
          itemCbs.forEach(function (cb) { if (!cb.checked) allChecked = false; });
          allCb.checked = allChecked;
        }
        var next = new Set();
        itemCbs.forEach(function (cb) { if (cb.checked) next.add(cb.value); });
        state.stateUses = next;
        renderStateMap();
      });
    }

    var sel = document.getElementById("county-select");
    if (sel) {
      sel.addEventListener("change", function () {
        if (sel.value && sel.value !== state.selectedCounty) {
          state.selectedCounty = sel.value;
          state.tableSearch = "";
          resetTableUses();
          var searchEl = document.getElementById("sp-table-search");
          if (searchEl) searchEl.value = "";
          syncChipActive();
          renderStateMap();
          renderCountySection();
        }
      });
    }

    var searchEl = document.getElementById("sp-table-search");
    if (searchEl) {
      searchEl.addEventListener("input", function () {
        state.tableSearch = searchEl.value;
        var c = findCounty(state.selectedCounty) || B.counties[0];
        var sites = B.county_sites[c.name] || [];
        renderCountyTable(c, Array.isArray(sites) ? sites : []);
      });
    }

    var useEl = document.getElementById("sp-table-use");
    if (useEl) {
      useEl.addEventListener("change", function () {
        var next = new Set();
        useEl.querySelectorAll('input[type="checkbox"]:checked').forEach(function (cb) {
          next.add(cb.value);
        });
        state.tableUses = next;
        var c = findCounty(state.selectedCounty) || B.counties[0];
        var sites = B.county_sites[c.name] || [];
        renderCountyTable(c, Array.isArray(sites) ? sites : []);
      });
    }

    document.querySelectorAll("#sp-county-table thead th[data-sort]").forEach(function (th) {
      function toggleSort() {
        var col = th.getAttribute("data-sort");
        if (state.sortCol === col) {
          state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
        } else {
          state.sortCol = col;
          state.sortDir = col === "in_acres" ? "desc" : "asc";
        }
        var c = findCounty(state.selectedCounty) || B.counties[0];
        var sites = B.county_sites[c.name] || [];
        renderCountyTable(c, Array.isArray(sites) ? sites : []);
      }
      th.addEventListener("click", toggleSort);
      th.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggleSort();
        }
      });
    });

    var jumpBtn = document.getElementById("sp-jump-county");
    if (jumpBtn) {
      jumpBtn.addEventListener("click", function (e) {
        var sec = document.getElementById("sp-county-section");
        if (sec && typeof sec.scrollIntoView === "function") {
          e.preventDefault();
          sec.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    }
  }

  function boot() {
    populateCountyControls();
    syncChipActive();
    bindEvents();
    renderStateMap();
    renderCountySection();

    if (hasDeepLinkCounty) {
      window.requestAnimationFrame(function () {
        setTimeout(function () {
          var sec = document.getElementById("sp-county-section");
          if (sec && typeof sec.scrollIntoView === "function") {
            sec.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }, 80);
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
