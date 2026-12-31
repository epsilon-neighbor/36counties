/**
 * 36 Counties — County Hub Client Display Layer (/counties/ & /counties/<slug>/)
 * Strictly a thin display layer over R-computed JSON (/counties/data/directory.json
 * and /counties/data/<slug>.json). Zero statistical formulas run in JS.
 */
(function () {
  "use strict";

  const COLORS = {
    ink: "#18181B",
    muted: "#52525B",
    border: "#E4E1DA",
    surface: "#F2F0EB",
    navy: "#1E293B",
    slate: "#475569",
    slateBar: "#94A3B8",
    context: "#D4D4D8",
    apricot: "#C05621",
    apricotLight: "#FDF4EE",
    teal: "#3D6B7E",
    plum: "#7C4D6B"
  };

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function tierLabel(tier) {
    return tier === "Urban (Metropolitan)" ? "Urban/Metropolitan" : String(tier || "");
  }

  function fmt(val, format) {
    if (val == null || Number.isNaN(Number(val))) return "—";
    const n = Number(val);
    switch (format) {
      case "integer":
        return Math.round(n).toLocaleString("en-US");
      case "currency_0":
        return "$" + Math.round(n).toLocaleString("en-US");
      case "pct_0":
        return Math.round(n * 100) + "%";
      case "pct_1":
        return (n * 100).toFixed(1) + "%";
      case "signed_pct_1":
        return (n >= 0 ? "+" : "") + (n * 100).toFixed(1) + "%";
      case "dec_1":
        return n.toFixed(1);
      default:
        return String(val);
    }
  }

  function fmtShortTile(val, format) {
    if (val == null || Number.isNaN(Number(val))) return "—";
    const n = Number(val);
    if (format === "integer" && Math.abs(n) >= 10000) {
      return (n / 1000).toFixed(n >= 100000 ? 0 : 1) + "k";
    }
    if (format === "currency_0") {
      return "$" + Math.round(n / 1000) + "k";
    }
    return fmt(n, format);
  }

  function downloadBlob(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function csvCell(v) {
    const s = v == null ? "" : String(v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCsv(headers, rows) {
    return [headers.map(csvCell).join(",")]
      .concat(rows.map((r) => r.map(csvCell).join(",")))
      .join("\n");
  }

  function showTip(evt, html) {
    const tip = document.getElementById("ch-tooltip");
    if (!tip) return;
    tip.innerHTML = html;
    tip.style.opacity = "1";
    const pad = 14;
    let x = evt.clientX + pad;
    let y = evt.clientY + pad;
    const rect = tip.getBoundingClientRect();
    if (x + rect.width > window.innerWidth - 10) x = evt.clientX - rect.width - pad;
    if (y + rect.height > window.innerHeight - 10) y = evt.clientY - rect.height - pad;
    tip.style.left = Math.max(8, x) + "px";
    tip.style.top = Math.max(8, y) + "px";
  }

  function hideTip() {
    const tip = document.getElementById("ch-tooltip");
    if (tip) tip.style.opacity = "0";
  }

  function exportSvgAsPng(svgEl, filename, sourceFooter) {
    if (!svgEl) return;
    const clone = svgEl.cloneNode(true);
    const vb = (svgEl.getAttribute("viewBox") || "0 0 860 360").split(/\s+/).map(Number);
    const w = vb[2] || 860;
    const h = (vb[3] || 360) + 34;
    clone.setAttribute("width", String(w));
    clone.setAttribute("height", String(h));
    clone.setAttribute("viewBox", `0 0 ${w} ${h}`);

    const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    bg.setAttribute("x", "0");
    bg.setAttribute("y", "0");
    bg.setAttribute("width", String(w));
    bg.setAttribute("height", String(h));
    bg.setAttribute("fill", "#FFFFFF");
    clone.insertBefore(bg, clone.firstChild);

    const footer = document.createElementNS("http://www.w3.org/2000/svg", "text");
    footer.setAttribute("x", "16");
    footer.setAttribute("y", String(h - 12));
    footer.setAttribute("font-family", "Inter, system-ui, sans-serif");
    footer.setAttribute("font-size", "11");
    footer.setAttribute("fill", "#52525B");
    footer.textContent = sourceFooter;
    clone.appendChild(footer);

    const xml = new XMLSerializer().serializeToString(clone);
    const svgBlob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = function () {
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = w * scale;
      canvas.height = h * scale;
      const ctx = canvas.getContext("2d");
      ctx.scale(scale, scale);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        if (blob) downloadBlob(blob, filename, "image/png");
      }, "image/png");
    };
    img.src = url;
  }

  // ==========================================================================
  // VIEW A: /counties/ STATEWIDE DIRECTORY
  // ==========================================================================
  function initDirectory(dir) {
    const searchInput = document.getElementById("ch-dir-search");
    const searchBox = document.getElementById("ch-dir-search-results");
    const metricSelect = document.getElementById("ch-map-metric");
    const mapMount = document.getElementById("ch-tile-map");
    const legendMount = document.getElementById("ch-tile-legend");
    const cardsWrap = document.getElementById("ch-dir-cards");
    const tableWrap = document.getElementById("ch-dir-table-wrap");
    const tableMount = document.getElementById("ch-dir-table-mount");
    const countLabel = document.getElementById("ch-dir-count");
    const tierPills = document.getElementById("ch-tier-pills");
    const regionSelect = document.getElementById("ch-region-filter");
    const btnCards = document.getElementById("ch-mode-cards");
    const btnTable = document.getElementById("ch-mode-table");
    const btnDirCsv = document.getElementById("ch-btn-dir-csv");

    let activeTier = "all";
    let activeRegion = "all";
    let activeOverlay = dir.map_overlays[0];
    let sortCol = "county";
    let sortAsc = true;

    // 1. Populate overlay dropdown
    if (metricSelect) {
      metricSelect.innerHTML = dir.map_overlays
        .map((m) => `<option value="${esc(m.id)}">${esc(m.label)}</option>`)
        .join("");
      metricSelect.addEventListener("change", () => {
        activeOverlay = dir.map_overlays.find((m) => m.id === metricSelect.value) || dir.map_overlays[0];
        renderTileMap();
      });
    }

    function getCountyVal(c, ov) {
      return ov.source === "metrics" ? c.metrics[ov.id] : c[ov.id];
    }

    // 2. Render 8x6 Oregon Tile Cartogram (equal weight, inline numeric values)
    function renderTileMap() {
      if (!mapMount) return;
      const ov = activeOverlay;
      const vals = dir.counties.map((c) => getCountyVal(c, ov)).filter((v) => v != null);
      const vmin = Math.min.apply(null, vals);
      const vmax = Math.max.apply(null, vals);

      // 5-step warm archival -> navy/slate neutral tint scale (never color-only; value printed inside tile)
      const ramp = ["#F8F7F4", "#EAE6DF", "#D4DBE2", "#94A3B8", "#475569"];
      function tileFill(v) {
        if (v == null) return "#F2F0EB";
        if (vmax === vmin) return ramp[2];
        const t = Math.max(0, Math.min(1, (v - vmin) / (vmax - vmin)));
        const idx = Math.min(4, Math.floor(t * 5));
        return ramp[idx];
      }

      const cellW = 94;
      const cellH = 60;
      const gap = 8;
      const padX = 14;
      const padY = 12;
      const svgW = padX * 2 + 8 * cellW + 7 * gap;
      const svgH = padY * 2 + 6 * cellH + 5 * gap;

      const tilesSvg = dir.counties
        .map((c) => {
          const val = getCountyVal(c, ov);
          const fill = tileFill(val);
          const isDark = fill === "#475569";
          const textMain = isDark ? "#FFFFFF" : COLORS.ink;
          const textSub = isDark ? "#E2E8F0" : COLORS.muted;
          const col = c.tile_x - 1;
          const row = 6 - c.tile_y; // tile_y=6 is north (top row)
          const x = padX + col * (cellW + gap);
          const y = padY + row * (cellH + gap);
          const valStr = fmtShortTile(val, ov.format);
          const matchesFilter =
            (activeTier === "all" || c.peer_tier === activeTier) &&
            (activeRegion === "all" || c.region === activeRegion);
          const dimmed = matchesFilter ? "1" : "0.28";

          return `<a href="/counties/${esc(c.slug)}/" class="ch-tile-link" data-slug="${esc(c.slug)}" style="opacity:${dimmed}">
            <g class="ch-tile-g" transform="translate(${x},${y})">
              <rect width="${cellW}" height="${cellH}" rx="6" fill="${fill}" stroke="${COLORS.border}" stroke-width="1.25"/>
              <text x="${cellW / 2}" y="23" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="12" font-weight="600" fill="${textMain}">${esc(c.abbr)}</text>
              <text x="${cellW / 2}" y="42" text-anchor="middle" font-family="IBM Plex Mono,monospace" font-size="11.5" font-weight="600" fill="${textSub}">${esc(valStr)}</text>
            </g>
          </a>`;
        })
        .join("");

      mapMount.innerHTML = `<svg viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="Oregon 8 by 6 county tile cartogram showing ${esc(ov.label)}">${tilesSvg}</svg>`;

      mapMount.querySelectorAll(".ch-tile-link").forEach((el) => {
        const c = dir.counties.find((x) => x.slug === el.dataset.slug);
        if (!c) return;
        el.addEventListener("mousemove", (evt) => {
          const v = getCountyVal(c, ov);
          showTip(
            evt,
            `<strong>${esc(c.county)} County</strong><br>${esc(ov.label)}: <strong>${esc(fmt(v, ov.format))}</strong><br><span style="color:#D4D4D8">${esc(tierLabel(c.peer_tier))} · Pop ${esc(fmt(c.pop_psu_2026, "integer"))}</span>`
          );
        });
        el.addEventListener("mouseleave", hideTip);
      });

      if (legendMount) {
        const sw = dir.statewide[ov.id];
        legendMount.innerHTML =
          `<span class="ch-leg-item"><strong>${esc(ov.label)}:</strong></span>` +
          `<span class="ch-leg-item"><span style="display:inline-block;width:12px;height:12px;border-radius:2px;background:${ramp[0]};border:1px solid #CBD5E1"></span> Lowest (${esc(fmt(vmin, ov.format))})</span>` +
          `<span class="ch-leg-item"><span style="display:inline-block;width:12px;height:12px;border-radius:2px;background:${ramp[4]}"></span> Highest (${esc(fmt(vmax, ov.format))})</span>` +
          (sw != null ? `<span class="ch-leg-item">Oregon benchmark: <strong>${esc(fmt(sw, ov.format))}</strong></span>` : "");
      }
    }

    // 3. Instant typeahead search across county, seat, cities, region, hub, peer tier
    if (searchInput && searchBox) {
      searchInput.addEventListener("input", () => {
        const q = searchInput.value.trim().toLowerCase();
        if (!q) {
          searchBox.classList.remove("open");
          searchBox.innerHTML = "";
          return;
        }
        const hits = dir.counties
          .filter((c) => {
            const hay = [
              c.county,
              c.county_seat,
              ...(c.notable_cities || []),
              c.region,
              c.peer_tier,
              c.early_learning_hub
            ]
              .join(" ")
              .toLowerCase();
            return hay.includes(q);
          })
          .slice(0, 8);

        if (hits.length === 0) {
          searchBox.innerHTML = `<div class="ch-search-item"><span>No matching Oregon county</span></div>`;
        } else {
          searchBox.innerHTML = hits
            .map(
              (c) =>
                `<a class="ch-search-item" href="/counties/${esc(c.slug)}/">
                  <span><strong>${esc(c.county)} County</strong> <span class="ch-search-sub">· ${esc(c.county_seat)}${c.notable_cities && c.notable_cities.length ? ", " + esc(c.notable_cities.slice(0, 3).join(", ")) : ""}</span></span>
                  <span class="ch-search-sub">${esc(tierLabel(c.peer_tier))}</span>
                </a>`
            )
            .join("");
        }
        searchBox.classList.add("open");
      });

      document.addEventListener("click", (evt) => {
        if (!searchInput.contains(evt.target) && !searchBox.contains(evt.target)) {
          searchBox.classList.remove("open");
        }
      });
    }

    // 4. Filter cards & sortable comparison table
    function filteredCounties() {
      return dir.counties.filter(
        (c) =>
          (activeTier === "all" || c.peer_tier === activeTier) &&
          (activeRegion === "all" || c.region === activeRegion)
      );
    }

    function applyTierFilter() {
      const list = filteredCounties();
      if (countLabel) countLabel.textContent = `Showing ${list.length} ${list.length === 1 ? "county" : "counties"}`;
      if (cardsWrap) {
        cardsWrap.querySelectorAll(".ch-dir-card").forEach((card) => {
          const okTier = activeTier === "all" || card.dataset.tier === activeTier;
          const okReg = activeRegion === "all" || card.dataset.region === activeRegion;
          card.style.display = okTier && okReg ? "" : "none";
        });
      }
      renderComparisonTable(list);
      renderTileMap();
    }

    if (regionSelect) {
      regionSelect.addEventListener("change", () => {
        activeRegion = regionSelect.value || "all";
        applyTierFilter();
      });
    }

    function renderComparisonTable(list) {
      if (!tableMount) return;
      const cols = [
        { key: "county", label: "County", num: false, get: (c) => c.county },
        { key: "peer_tier", label: "Peer Tier", num: false, get: (c) => c.peer_tier },
        { key: "pop_psu_2026", label: "Pop (2026)", num: true, fmt: "integer", get: (c) => c.pop_psu_2026 },
        { key: "median_hh_income", label: "Med. Income", num: true, fmt: "currency_0", get: (c) => c.median_hh_income },
        { key: "unemp_12mo_avg_pct", label: "Unemp. %", num: true, fmt: "pct_1", get: (c) => c.metrics.unemp_12mo_avg_pct },
        { key: "snap_pop_pct", label: "SNAP %", num: true, fmt: "pct_1", get: (c) => c.metrics.snap_pop_pct },
        { key: "child_care_access_0_2", label: "Care 0-2", num: true, fmt: "pct_0", get: (c) => c.metrics.child_care_access_0_2 },
        { key: "kinder_mmr2_pct", label: "MMR2 %", num: true, fmt: "pct_1", get: (c) => c.metrics.kinder_mmr2_pct },
        { key: "juvenile_referral_rate", label: "Juv. /1k", num: true, fmt: "dec_1", get: (c) => c.metrics.juvenile_referral_rate },
        { key: "state_parks_total_acres", label: "Park Acres", num: true, fmt: "integer", get: (c) => c.metrics.state_parks_total_acres },
        { key: "total_districts", label: "Districts", num: true, fmt: "integer", get: (c) => c.total_districts }
      ];

      const activeColObj = cols.find((x) => x.key === sortCol) || cols[0];
      list.sort((a, b) => {
        const va = activeColObj.get(a);
        const vb = activeColObj.get(b);
        if (va == null && vb == null) return 0;
        if (va == null) return 1;
        if (vb == null) return -1;
        const cmp = typeof va === "string" ? va.localeCompare(vb) : va - vb;
        return sortAsc ? cmp : -cmp;
      });

      const thead = cols
        .map((c) => {
          const arrow = sortCol === c.key ? (sortAsc ? " ↑" : " ↓") : "";
          return `<th class="${c.num ? "num" : ""}" style="cursor:pointer" data-sort="${esc(c.key)}">${esc(c.label)}${arrow}</th>`;
        })
        .join("");

      const tbody = list
        .map(
          (c) => `<tr>
            <td><a href="/counties/${esc(c.slug)}/" style="font-weight:600;color:${COLORS.navy};text-decoration:none">${esc(c.county)}</a></td>
            <td>${esc(tierLabel(c.peer_tier))}</td>
            <td class="num">${esc(fmt(c.pop_psu_2026, "integer"))}</td>
            <td class="num">${esc(fmt(c.median_hh_income, "currency_0"))}</td>
            <td class="num">${esc(fmt(c.metrics.unemp_12mo_avg_pct, "pct_1"))}</td>
            <td class="num">${esc(fmt(c.metrics.snap_pop_pct, "pct_1"))}</td>
            <td class="num">${esc(fmt(c.metrics.child_care_access_0_2, "pct_0"))}</td>
            <td class="num">${esc(fmt(c.metrics.kinder_mmr2_pct, "pct_1"))}</td>
            <td class="num">${esc(fmt(c.metrics.juvenile_referral_rate, "dec_1"))}</td>
            <td class="num">${esc(fmt(c.metrics.state_parks_total_acres, "integer"))}</td>
            <td class="num">${esc(fmt(c.total_districts, "integer"))}</td>
          </tr>`
        )
        .join("");

      tableMount.innerHTML = `<table class="ch-table"><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table>`;
      tableMount.querySelectorAll("th[data-sort]").forEach((th) => {
        th.addEventListener("click", () => {
          const k = th.dataset.sort;
          if (sortCol === k) sortAsc = !sortAsc;
          else {
            sortCol = k;
            sortAsc = k === "county" || k === "peer_tier";
          }
          renderComparisonTable(filteredCounties());
        });
      });
    }

    if (tierPills) {
      tierPills.querySelectorAll(".ch-pill").forEach((pill) => {
        pill.addEventListener("click", () => {
          tierPills.querySelectorAll(".ch-pill").forEach((p) => p.classList.remove("active"));
          pill.classList.add("active");
          activeTier = pill.dataset.tier || "all";
          applyTierFilter();
        });
      });
    }

    if (btnCards && btnTable && cardsWrap && tableWrap) {
      btnCards.addEventListener("click", () => {
        btnCards.classList.add("active");
        btnTable.classList.remove("active");
        cardsWrap.style.display = "";
        tableWrap.style.display = "none";
      });
      btnTable.addEventListener("click", () => {
        btnTable.classList.add("active");
        btnCards.classList.remove("active");
        cardsWrap.style.display = "none";
        tableWrap.style.display = "";
      });
    }

    if (btnDirCsv) {
      btnDirCsv.addEventListener("click", () => {
        const headers = [
          "fips", "county", "region", "peer_tier", "county_seat",
          "pop_psu_2026", "pop_10yr_pct_chg", "acs_median_hh_income_2024", "saipe_poverty_pct_2025",
          "pep_pct_65plus_2025", "bls_unemp_rate_2025", "unemp_12mo_avg_pct", "snap_pop_pct", "child_care_access_0_2",
          "kinder_mmr2_pct", "juvenile_referral_rate", "state_parks_total_acres", "school_districts_serving"
        ];
        const rows = filteredCounties().map((c) => [
          c.fips, c.county, c.region, c.peer_tier, c.county_seat,
          c.pop_psu_2026, c.pop_10yr_pct_chg, c.median_hh_income, c.poverty_pct,
          c.pct_65plus, c.unemp_rate, c.metrics.unemp_12mo_avg_pct, c.metrics.snap_pop_pct, c.metrics.child_care_access_0_2,
          c.metrics.kinder_mmr2_pct, c.metrics.juvenile_referral_rate, c.metrics.state_parks_total_acres, c.total_districts
        ]);
        downloadBlob(toCsv(headers, rows), "36counties-oregon-county-hubs.csv", "text/csv;charset=utf-8");
      });
    }

    applyTierFilter();
  }

  // ==========================================================================
  // VIEW B: /counties/<slug>/ INDIVIDUAL COUNTY PROFILE
  // ==========================================================================
  function initProfile(dir, countyData) {
    const slug = countyData.slug;
    const countySel = document.getElementById("ch-county-select");
    const compareSel = document.getElementById("ch-compare-select");
    const stripMount = document.getElementById("ch-benchmark-svg");
    const stripLegend = document.getElementById("ch-benchmark-legend");
    const peerTabs = document.getElementById("ch-peer-tabs");
    const peerMount = document.getElementById("ch-peer-table-mount");
    const distTable = document.getElementById("ch-dist-table");
    const btnToggleDists = document.getElementById("ch-btn-toggle-dists");

    let compareSlugs = [];
    let peerScope = "tier";

    const COMPARE_STYLES = [
      { key: "teal", color: COLORS.teal, shape: "square", label: "coastal teal square", rowCls: "ch-row-compare", chipCls: "ch-compare-chip--1" },
      { key: "plum", color: COLORS.plum, shape: "triangle", label: "dusty plum triangle", rowCls: "ch-row-compare-2", chipCls: "ch-compare-chip--2" }
    ];

    // 1. County Switcher & Multi-County Compare Picker (selected + up to 2 compared = 3 total)
    if (countySel) {
      countySel.innerHTML = dir.counties
        .map((c) => `<option value="${esc(c.slug)}" ${c.slug === slug ? "selected" : ""}>${esc(c.county)} County</option>`)
        .join("");
      countySel.addEventListener("change", () => {
        if (countySel.value && countySel.value !== slug) {
          window.location.href = `/counties/${countySel.value}/`;
        }
      });
    }

    let chipHost = null;
    if (compareSel) {
      const chipParent = compareSel.closest(".ch-masthead-controls") || compareSel.closest(".ch-top-bar");
      if (chipParent) {
        chipHost = document.createElement("div");
        chipHost.id = "ch-compare-chips";
        chipHost.className = "ch-compare-chips";
        chipHost.setAttribute("aria-label", "Compared counties");
        chipParent.appendChild(chipHost);
      }

      // Restore ?compare=slug1,slug2 (backwards-compatible with single ?compare=slug)
      const qp = new URLSearchParams(window.location.search).get("compare");
      if (qp) {
        qp.split(",")
          .map((s) => s.trim().toLowerCase())
          .filter((s) => s && s !== slug && dir.counties.some((c) => c.slug === s))
          .forEach((s) => {
            if (compareSlugs.length < 2 && !compareSlugs.includes(s)) {
              compareSlugs.push(s);
            }
          });
      }

      function syncCompareUrl() {
        try {
          const u = new URL(window.location.href);
          if (compareSlugs.length > 0) u.searchParams.set("compare", compareSlugs.join(","));
          else u.searchParams.delete("compare");
          window.history.replaceState(null, "", u.pathname + u.search + u.hash);
        } catch (_) {}
      }

      function renderCompareControls() {
        const atMax = compareSlugs.length >= 2;
        const placeholder = atMax ? "Max 2 added (3 total)" : compareSlugs.length === 1 ? "Add 2nd county..." : "None (add up to 2)";
        const sameRegion = dir.counties.filter((c) => c.slug !== slug && c.region === countyData.region);
        const sameRegSlugs = new Set(sameRegion.map((c) => c.slug));
        const sameTier = dir.counties.filter((c) => c.slug !== slug && !sameRegSlugs.has(c.slug) && c.peer_tier === countyData.peer_tier);
        const sameTierSlugs = new Set(sameTier.map((c) => c.slug));
        const others = dir.counties.filter((c) => c.slug !== slug && !sameRegSlugs.has(c.slug) && !sameTierSlugs.has(c.slug));

        const optHtml = (c) => {
          const used = compareSlugs.includes(c.slug);
          return `<option value="${esc(c.slug)}" ${used ? "disabled" : ""}>${esc(c.county)} County${used ? " (added)" : ""}</option>`;
        };

        compareSel.innerHTML =
          `<option value="">${esc(placeholder)}</option>` +
          (sameRegion.length ? `<optgroup label="Same Region (${esc(countyData.region)})">${sameRegion.map(optHtml).join("")}</optgroup>` : "") +
          (sameTier.length ? `<optgroup label="Same Peer Tier (${esc(tierLabel(countyData.peer_tier))})">${sameTier.map(optHtml).join("")}</optgroup>` : "") +
          (others.length ? `<optgroup label="Other Oregon Counties">${others.map(optHtml).join("")}</optgroup>` : "");
        compareSel.value = "";
        compareSel.disabled = atMax;

        if (chipHost) {
          if (compareSlugs.length === 0) {
            chipHost.innerHTML = "";
            chipHost.style.display = "none";
          } else {
            chipHost.style.display = "flex";
            chipHost.innerHTML =
              `<span class="ch-compare-chips-lbl">Comparing:</span>` +
              compareSlugs
                .map((s, idx) => {
                  const c = dir.counties.find((x) => x.slug === s);
                  if (!c) return "";
                  const st = COMPARE_STYLES[idx];
                  const markerSvg =
                    st.shape === "square"
                      ? `<svg width="10" height="10" aria-hidden="true"><rect x="1" y="1" width="8" height="8" rx="1" fill="${st.color}"/></svg>`
                      : `<svg width="11" height="10" aria-hidden="true"><polygon points="5.5,1 10.5,9.5 0.5,9.5" fill="${st.color}"/></svg>`;
                  return `<span class="ch-compare-chip ${st.chipCls}">${markerSvg}<span>${esc(c.county)} County</span><button type="button" data-remove-slug="${esc(s)}" aria-label="Remove ${esc(c.county)} County from comparison">&times;</button></span>`;
                })
                .join("") +
              (compareSlugs.length > 1
                ? `<button type="button" class="ch-compare-clear" id="ch-compare-clear">Clear</button>`
                : "");

            chipHost.querySelectorAll("button[data-remove-slug]").forEach((btn) => {
              btn.addEventListener("click", () => {
                const rem = btn.dataset.removeSlug;
                compareSlugs = compareSlugs.filter((x) => x !== rem);
                syncCompareUrl();
                renderCompareControls();
                renderBenchmarkStrip();
                renderPeerTable();
              });
            });
            const clearBtn = document.getElementById("ch-compare-clear");
            if (clearBtn) {
              clearBtn.addEventListener("click", () => {
                compareSlugs = [];
                syncCompareUrl();
                renderCompareControls();
                renderBenchmarkStrip();
                renderPeerTable();
              });
            }
          }
        }
      }

      compareSel.addEventListener("change", () => {
        const picked = compareSel.value;
        if (picked && picked !== slug && !compareSlugs.includes(picked) && compareSlugs.length < 2) {
          compareSlugs.push(picked);
          syncCompareUrl();
          renderCompareControls();
          renderBenchmarkStrip();
          renderPeerTable();
        }
      });

      renderCompareControls();
    }

    // 2. Render Unified 36-County Benchmark Strip (Actual Linear Scale + R Outlier Overflow)
    //    Responsive: 3-column wide SVG (>= 680px) vs. stacked full-width track SVG (<= 680px).
    const compactMq = window.matchMedia ? window.matchMedia("(max-width: 680px)") : null;

    function buildBenchmarkSvgMarkup(forceWide) {
      const compareCounties = compareSlugs
        .map((s) => dir.counties.find((c) => c.slug === s))
        .filter(Boolean);
      const rows = dir.benchmarks;
      const isCompact = !forceWide && Boolean(compactMq ? compactMq.matches : window.innerWidth <= 680);

      if (isCompact) {
        const svgW = 360;
        const hasCmp = compareCounties.length > 0;
        const rowH = hasCmp ? 116 : 100;
        const topPad = 8;
        const trackX0 = 10;
        const overflowW = 52;
        const svgH = topPad + rows.length * rowH + 6;

        const rowsSvg = rows
          .map((bm, idx) => {
            const yTop = topPad + idx * rowH;
            const cy = yTop + (hasCmp ? 72 : 56);
            const hasOv = Boolean(bm.has_overflow && bm.axis_cap != null);
            const trackX1 = hasOv ? svgW - 10 - overflowW : svgW - 10;
            const xMin = bm.axis_min;
            const xCap = hasOv ? bm.axis_cap : bm.axis_max;
            const span = xCap > xMin ? xCap - xMin : 1;

            function xPos(v) {
              if (v == null) return null;
              if (hasOv && v > xCap) return trackX1 + 26;
              const t = Math.max(0, Math.min(1, (v - xMin) / span));
              return trackX0 + t * (trackX1 - trackX0);
            }

            const myTick = bm.ticks.find((t) => t.slug === slug);
            const cmpEntries = compareCounties.map((cc, cIdx) => ({
              county: cc,
              tick: bm.ticks.find((t) => t.slug === cc.slug),
              style: COMPARE_STYLES[cIdx]
            }));
            const cmpSlugSet = new Set(compareSlugs);
            const peerMed = bm.peer_medians[countyData.peer_tier];
            const swVal = bm.statewide_val;

            const ticksSvg = bm.ticks
              .filter((t) => t.value != null && t.slug !== slug && !cmpSlugSet.has(t.slug))
              .map((t) => {
                const x = xPos(t.value);
                return `<line x1="${x.toFixed(1)}" y1="${cy - 7}" x2="${x.toFixed(1)}" y2="${cy + 7}" stroke="${COLORS.context}" stroke-width="1.5"/>`;
              })
              .join("");

            const overflowSvg = hasOv
              ? `<line x1="${(trackX1 + 8).toFixed(1)}" y1="${cy - 12}" x2="${(trackX1 + 8).toFixed(1)}" y2="${cy + 12}" stroke="${COLORS.slate}" stroke-width="1.2" stroke-dasharray="3,2"/>
                 <rect x="${(trackX1 + 13).toFixed(1)}" y="${cy - 10}" width="26" height="20" rx="4" fill="#F8F7F4" stroke="${COLORS.border}"/>
                 <text x="${(trackX1 + 26).toFixed(1)}" y="${cy - 14}" text-anchor="middle" font-family="IBM Plex Mono,monospace" font-size="9" fill="${COLORS.slate}">&gt;${esc(fmt(xCap, bm.format))}</text>`
              : "";

            const xPeer = xPos(peerMed);
            const peerSvg =
              xPeer != null
                ? `<circle cx="${xPeer.toFixed(1)}" cy="${cy}" r="5.5" fill="#FFFFFF" stroke="${COLORS.slate}" stroke-width="2"/>`
                : "";

            const xSw = xPos(swVal);
            const swSvg =
              xSw != null
                ? `<polygon points="${xSw.toFixed(1)},${cy - 6.5} ${(xSw + 6.5).toFixed(1)},${cy} ${xSw.toFixed(1)},${cy + 6.5} ${(xSw - 6.5).toFixed(1)},${cy}" fill="${COLORS.navy}"/>`
                : "";

            const cmpMarkersSvg = cmpEntries
              .map(({ tick, style }) => {
                const xCmp = tick && tick.value != null ? xPos(tick.value) : null;
                if (xCmp == null) return "";
                if (style.shape === "square") {
                  return `<rect x="${(xCmp - 5.5).toFixed(1)}" y="${cy - 5.5}" width="11" height="11" rx="1.5" fill="${style.color}" stroke="#FFFFFF" stroke-width="1.4"/>`;
                }
                return `<polygon points="${xCmp.toFixed(1)},${(cy - 6.8).toFixed(1)} ${(xCmp + 6.4).toFixed(1)},${(cy + 5.2).toFixed(1)} ${(xCmp - 6.4).toFixed(1)},${(cy + 5.2).toFixed(1)}" fill="${style.color}" stroke="#FFFFFF" stroke-width="1.4"/>`;
              })
              .join("");

            const xMy = myTick && myTick.value != null ? xPos(myTick.value) : null;
            const mySvg =
              xMy != null
                ? `<circle cx="${xMy.toFixed(1)}" cy="${cy}" r="7" fill="${COLORS.apricot}" stroke="#FFFFFF" stroke-width="1.8"/>`
                : "";

            const myValStr = myTick && myTick.value != null ? fmt(myTick.value, bm.format) : "Suppressed";
            const myRankStr =
              myTick && myTick.rank != null
                ? `#${myTick.rank} of ${bm.n_reported}${myTick.is_outlier ? " · outlier" : ""}`
                : "Small cohort";

            const cmpLineSvg = cmpEntries
              .map(({ county, tick, style }, cIdx) => {
                const valTxt = tick && tick.value != null ? fmt(tick.value, bm.format) : "Suppressed";
                const cx = cIdx === 0 ? 4 : 186;
                const yC = yTop + 46;
                const sym = style.shape === "square" ? "■" : "▲";
                return `<text x="${cx}" y="${yC}" font-family="IBM Plex Mono,monospace" font-size="9.8" fill="${style.color}">${sym} ${esc(county.county)}: ${esc(valTxt)}</text>`;
              })
              .join("");

            const sepSvg =
              idx < rows.length - 1
                ? `<line x1="4" y1="${yTop + rowH - 3}" x2="${svgW - 4}" y2="${yTop + rowH - 3}" stroke="${COLORS.border}" stroke-width="1"/>`
                : "";

            return `<g class="ch-bm-row" data-bm-id="${esc(bm.id)}" data-card-id="${esc(bm.card_id)}" style="cursor:pointer">
              <rect x="0" y="${yTop}" width="${svgW}" height="${rowH - 4}" rx="4" fill="transparent" class="ch-bm-hit"/>
              <text x="4" y="${yTop + 16}" font-family="Inter,system-ui,sans-serif" font-size="12.5" font-weight="600" fill="${COLORS.ink}">${esc(bm.label)}</text>
              <text x="4" y="${yTop + 31}" font-family="IBM Plex Mono,monospace" font-size="9.6" fill="${COLORS.muted}">${esc(bm.unit)} · ${esc(bm.vintage)}</text>
              <text x="${svgW - 4}" y="${yTop + 17}" text-anchor="end" font-family="Fraunces,Georgia,serif" font-size="15.5" font-weight="600" fill="${COLORS.apricot}">${esc(myValStr)}</text>
              <text x="${svgW - 4}" y="${yTop + 31}" text-anchor="end" font-family="IBM Plex Mono,monospace" font-size="9.6" fill="${COLORS.muted}">${esc(myRankStr)}</text>
              ${cmpLineSvg}

              <line x1="${trackX0}" y1="${cy}" x2="${trackX1}" y2="${cy}" stroke="#CBD5E1" stroke-width="2" stroke-linecap="round"/>
              <text x="${trackX0}" y="${cy + 21}" text-anchor="start" font-family="IBM Plex Mono,monospace" font-size="9.4" fill="${COLORS.muted}">${esc(fmt(xMin, bm.format))} · ${esc(bm.low_label)}</text>
              <text x="${trackX1}" y="${cy + 21}" text-anchor="end" font-family="IBM Plex Mono,monospace" font-size="9.4" fill="${COLORS.muted}">${esc(bm.high_label)} · ${esc(fmt(xCap, bm.format))}${hasOv ? "+" : ""}</text>

              ${overflowSvg}
              ${ticksSvg}
              ${peerSvg}
              ${swSvg}
              ${cmpMarkersSvg}
              ${mySvg}
              ${sepSvg}
            </g>`;
          })
          .join("");

        return `<svg id="ch-strip-svg-el" viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="36-county benchmark dot plot for ${esc(countyData.county)} County">${rowsSvg}</svg>`;
      }

      const svgW = 860;
      const rowH = compareCounties.length === 2 ? 78 : 66;
      const topPad = 14;
      const leftLabelW = 225;
      const rightReadoutW = 152;
      const overflowW = 54;
      const trackX0 = leftLabelW;
      const trackX1Normal = svgW - rightReadoutW - 14;
      const svgH = topPad + rows.length * rowH + 10;

      const rowsSvg = rows
        .map((bm, idx) => {
          const cy = topPad + idx * rowH + 28;
          const hasOv = Boolean(bm.has_overflow && bm.axis_cap != null);
          const trackX1 = hasOv ? trackX1Normal - overflowW : trackX1Normal;
          const xMin = bm.axis_min;
          const xCap = hasOv ? bm.axis_cap : bm.axis_max;
          const span = xCap > xMin ? xCap - xMin : 1;

          function xPos(v) {
            if (v == null) return null;
            if (hasOv && v > xCap) return trackX1 + 26; // marked right-edge overflow pin
            const t = Math.max(0, Math.min(1, (v - xMin) / span));
            return trackX0 + t * (trackX1 - trackX0);
          }

          const myTick = bm.ticks.find((t) => t.slug === slug);
          const cmpEntries = compareCounties.map((cc, cIdx) => ({
            county: cc,
            tick: bm.ticks.find((t) => t.slug === cc.slug),
            style: COMPARE_STYLES[cIdx]
          }));
          const cmpSlugSet = new Set(compareSlugs);
          const peerMed = bm.peer_medians[countyData.peer_tier];
          const swVal = bm.statewide_val;

          // All 36 county context ticks
          const ticksSvg = bm.ticks
            .filter((t) => t.value != null && t.slug !== slug && !cmpSlugSet.has(t.slug))
            .map((t) => {
              const x = xPos(t.value);
              return `<line x1="${x.toFixed(1)}" y1="${cy - 7}" x2="${x.toFixed(1)}" y2="${cy + 7}" stroke="${COLORS.context}" stroke-width="1.5"/>`;
            })
            .join("");

          // Overflow gutter divider if outliers exist
          const overflowSvg = hasOv
            ? `<line x1="${(trackX1 + 8).toFixed(1)}" y1="${cy - 12}" x2="${(trackX1 + 8).toFixed(1)}" y2="${cy + 12}" stroke="${COLORS.slate}" stroke-width="1.2" stroke-dasharray="3,2"/>
               <rect x="${(trackX1 + 13).toFixed(1)}" y="${cy - 10}" width="26" height="20" rx="4" fill="#F8F7F4" stroke="${COLORS.border}"/>
               <text x="${(trackX1 + 26).toFixed(1)}" y="${cy - 14}" text-anchor="middle" font-family="IBM Plex Mono,monospace" font-size="9" fill="${COLORS.slate}">&gt;${esc(fmt(xCap, bm.format))}</text>`
            : "";

          // Peer-tier median hollow Slate ring
          const xPeer = xPos(peerMed);
          const peerSvg =
            xPeer != null
              ? `<circle cx="${xPeer.toFixed(1)}" cy="${cy}" r="5.5" fill="#FFFFFF" stroke="${COLORS.slate}" stroke-width="2"/>`
              : "";

          // Oregon statewide Navy diamond
          const xSw = xPos(swVal);
          const swSvg =
            xSw != null
              ? `<polygon points="${xSw.toFixed(1)},${cy - 6.5} ${(xSw + 6.5).toFixed(1)},${cy} ${xSw.toFixed(1)},${cy + 6.5} ${(xSw - 6.5).toFixed(1)},${cy}" fill="${COLORS.navy}"/>`
              : "";

          // Optional Compare Counties (Compare #1 Teal square, Compare #2 Dusty Plum triangle)
          const cmpMarkersSvg = cmpEntries
            .map(({ tick, style }) => {
              const xCmp = tick && tick.value != null ? xPos(tick.value) : null;
              if (xCmp == null) return "";
              if (style.shape === "square") {
                return `<rect x="${(xCmp - 5.5).toFixed(1)}" y="${cy - 5.5}" width="11" height="11" rx="1.5" fill="${style.color}" stroke="#FFFFFF" stroke-width="1.4"/>`;
              }
              return `<polygon points="${xCmp.toFixed(1)},${(cy - 6.8).toFixed(1)} ${(xCmp + 6.4).toFixed(1)},${(cy + 5.2).toFixed(1)} ${(xCmp - 6.4).toFixed(1)},${(cy + 5.2).toFixed(1)}" fill="${style.color}" stroke="#FFFFFF" stroke-width="1.4"/>`;
            })
            .join("");

          // Selected county Apricot focal circle
          const xMy = myTick && myTick.value != null ? xPos(myTick.value) : null;
          const mySvg =
            xMy != null
              ? `<circle cx="${xMy.toFixed(1)}" cy="${cy}" r="7" fill="${COLORS.apricot}" stroke="#FFFFFF" stroke-width="1.8"/>`
              : "";

          const myValStr = myTick && myTick.value != null ? fmt(myTick.value, bm.format) : "Suppressed";
          const myRankStr =
            myTick && myTick.rank != null
              ? `#${myTick.rank} of ${bm.n_reported}${myTick.is_outlier ? " · outlier" : ""}`
              : "Small cohort";
          const cmpReadouts = cmpEntries
            .map(({ county, tick, style }, cIdx) => {
              const valTxt = tick && tick.value != null ? fmt(tick.value, bm.format) : "Suppressed";
              const yOff = cy + 23 + cIdx * 12;
              return `<text x="${svgW - 8}" y="${yOff}" text-anchor="end" font-family="IBM Plex Mono,monospace" font-size="9.5" fill="${style.color}">${esc(county.county)}: ${esc(valTxt)}</text>`;
            })
            .join("");

          return `<g class="ch-bm-row" data-bm-id="${esc(bm.id)}" data-card-id="${esc(bm.card_id)}" style="cursor:pointer">
            <rect x="0" y="${topPad + idx * rowH}" width="${svgW}" height="${rowH - 4}" rx="4" fill="transparent" class="ch-bm-hit"/>
            <text x="6" y="${cy - 3}" font-family="Inter,system-ui,sans-serif" font-size="12.5" font-weight="600" fill="${COLORS.ink}">${esc(bm.label)}</text>
            <text x="6" y="${cy + 13}" font-family="IBM Plex Mono,monospace" font-size="10" fill="${COLORS.muted}">${esc(bm.unit)} · ${esc(bm.vintage)}</text>

            <line x1="${trackX0}" y1="${cy}" x2="${trackX1}" y2="${cy}" stroke="#CBD5E1" stroke-width="2" stroke-linecap="round"/>
            <text x="${trackX0}" y="${cy + 21}" text-anchor="start" font-family="IBM Plex Mono,monospace" font-size="9.2" fill="${COLORS.muted}">${esc(fmt(xMin, bm.format))} · ${esc(bm.low_label)}</text>
            <text x="${trackX1}" y="${cy + 21}" text-anchor="end" font-family="IBM Plex Mono,monospace" font-size="9.2" fill="${COLORS.muted}">${esc(bm.high_label)} · ${esc(fmt(xCap, bm.format))}${hasOv ? "+" : ""}</text>

            ${overflowSvg}
            ${ticksSvg}
            ${peerSvg}
            ${swSvg}
            ${cmpMarkersSvg}
            ${mySvg}

            <text x="${svgW - 8}" y="${cy - 2}" text-anchor="end" font-family="Fraunces,Georgia,serif" font-size="15" font-weight="600" fill="${COLORS.apricot}">${esc(myValStr)}</text>
            <text x="${svgW - 8}" y="${cy + 11}" text-anchor="end" font-family="IBM Plex Mono,monospace" font-size="9.8" fill="${COLORS.muted}">${esc(myRankStr)}</text>
            ${cmpReadouts}
          </g>`;
        })
        .join("");

      return `<svg id="ch-strip-svg-el" viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="36-county benchmark dot plot for ${esc(countyData.county)} County">${rowsSvg}</svg>`;
    }

    function renderBenchmarkStrip(forceWide) {
      if (!stripMount) return;
      const compareCounties = compareSlugs
        .map((s) => dir.counties.find((c) => c.slug === s))
        .filter(Boolean);
      const rows = dir.benchmarks;

      stripMount.innerHTML = buildBenchmarkSvgMarkup(Boolean(forceWide));

      stripMount.querySelectorAll(".ch-bm-row").forEach((g) => {
        const bm = rows.find((x) => x.id === g.dataset.bmId);
        const myTick = bm.ticks.find((t) => t.slug === slug);
        const peerMed = bm.peer_medians[countyData.peer_tier];
        g.addEventListener("mousemove", (evt) => {
          const cmpLines = compareCounties
            .map((cc) => {
              const t = bm.ticks.find((x) => x.slug === cc.slug);
              return `<br>${esc(cc.county)}: <strong>${esc(fmt(t ? t.value : null, bm.format))}</strong>` +
                (t && t.rank ? ` (Rank ${t.rank} of ${bm.n_reported})` : "");
            })
            .join("");
          showTip(
            evt,
            `<strong>${esc(bm.label)}</strong><br>` +
              `${esc(countyData.county)}: <strong>${esc(fmt(myTick ? myTick.value : null, bm.format))}</strong>` +
              (myTick && myTick.rank ? ` (Rank ${myTick.rank} of ${bm.n_reported})` : "") +
              cmpLines +
              `<br>${esc(tierLabel(countyData.peer_tier))} median: ${esc(fmt(peerMed, bm.format))}` +
              `<br>${esc(bm.statewide_label)}: ${esc(fmt(bm.statewide_val, bm.format))}` +
              `<br><span style="color:#D4D4D8">Click row to jump to indicator card</span>`
          );
        });
        g.addEventListener("mouseleave", hideTip);
        g.addEventListener("click", () => {
          const target = document.getElementById(g.dataset.cardId);
          if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      });

      if (stripLegend) {
        const cmpLegHtml = compareCounties
          .map((cc, cIdx) => {
            const st = COMPARE_STYLES[cIdx];
            const icon =
              st.shape === "square"
                ? `<svg width="14" height="14"><rect x="2" y="2" width="10" height="10" rx="1.5" fill="${st.color}"/></svg>`
                : `<svg width="14" height="14"><polygon points="7,1.5 13,12 1,12" fill="${st.color}"/></svg>`;
            return `<span class="ch-leg-item">${icon} ${esc(cc.county)} County</span>`;
          })
          .join("");
        stripLegend.innerHTML =
          `<span class="ch-leg-item"><svg width="14" height="14"><circle cx="7" cy="7" r="5.5" fill="${COLORS.apricot}"/></svg> ${esc(countyData.county)} County</span>` +
          cmpLegHtml +
          `<span class="ch-leg-item"><svg width="14" height="14"><circle cx="7" cy="7" r="5" fill="#FFFFFF" stroke="${COLORS.slate}" stroke-width="2"/></svg> ${esc(tierLabel(countyData.peer_tier))} Median</span>` +
          `<span class="ch-leg-item"><svg width="14" height="14"><polygon points="7,1 13,7 7,13 1,7" fill="${COLORS.navy}"/></svg> Oregon Benchmark</span>` +
          `<span class="ch-leg-item"><svg width="10" height="14"><line x1="5" y1="2" x2="5" y2="12" stroke="${COLORS.context}" stroke-width="2"/></svg> All 36 Counties</span>`;
      }

      const htr = document.getElementById("ch-benchmark-htr");
      if (htr) {
        const cmpParts = compareCounties.map((cc, cIdx) => ` the ${COMPARE_STYLES[cIdx].label} marks ${cc.county} County,`);
        htr.textContent =
          `Light gray ticks mark all 36 Oregon counties from lower values on the left to higher values on the right. ` +
          `The solid apricot circle marks ${countyData.county} County,${cmpParts.join("")} the hollow slate ring marks the ${tierLabel(countyData.peer_tier)} peer median, ` +
          `and the navy diamond marks the Oregon benchmark. Click any row to jump to its indicator card below.`;
      }
    }

    // 3. Peer-County Comparison Table
    function getPeerRows() {
      let base;
      if (peerScope === "tier") base = dir.counties.filter((c) => c.peer_tier === countyData.peer_tier);
      else if (peerScope === "region") base = dir.counties.filter((c) => c.region === countyData.region);
      else if (peerScope === "hub") base = dir.counties.filter((c) => c.early_learning_hub === countyData.early_learning_hub);
      else base = dir.counties.slice();
      // Keep any actively compared counties visible at top of table even if outside the current filter
      if (compareSlugs.length > 0 && peerScope !== "all") {
        const have = new Set(base.map((c) => c.slug));
        const extras = compareSlugs
          .filter((s) => !have.has(s))
          .map((s) => dir.counties.find((c) => c.slug === s))
          .filter(Boolean);
        if (extras.length > 0) base = base.concat(extras);
      }
      return base;
    }

    function renderPeerTable() {
      if (!peerMount) return;
      const list = getPeerRows();
      const rowsHtml = list
        .map((c) => {
          const cmpIdx = compareSlugs.indexOf(c.slug);
          const cls =
            c.slug === slug ? "ch-row-active" : cmpIdx >= 0 ? COMPARE_STYLES[cmpIdx].rowCls : "";
          const tag =
            c.slug === slug
              ? " (Selected)"
              : cmpIdx >= 0
                ? ` <span class="ch-peer-cmp-tag" style="color:${COMPARE_STYLES[cmpIdx].color}">(Compare)</span>`
                : "";
          return `<tr class="${cls}">
            <td><a href="/counties/${esc(c.slug)}/" style="color:${COLORS.navy};text-decoration:none;font-weight:${c.slug === slug || cmpIdx >= 0 ? "700" : "500"}">${esc(c.county)}</a>${tag}</td>
            <td class="num">${esc(fmt(c.pop_psu_2026, "integer"))}</td>
            <td class="num">${esc(fmt(c.median_hh_income, "currency_0"))}</td>
            <td class="num">${esc(fmt(c.metrics.unemp_12mo_avg_pct, "pct_1"))}</td>
            <td class="num">${esc(fmt(c.metrics.snap_pop_pct, "pct_1"))}</td>
            <td class="num">${esc(fmt(c.metrics.child_care_access_0_2, "pct_0"))}</td>
            <td class="num">${esc(fmt(c.metrics.kinder_mmr2_pct, "pct_1"))}</td>
            <td class="num">${esc(fmt(c.metrics.juvenile_referral_rate, "dec_1"))}</td>
            <td class="num">${esc(fmt(c.metrics.state_parks_total_acres, "integer"))}</td>
          </tr>`;
        })
        .join("");

      peerMount.innerHTML = `<table class="ch-table">
        <thead>
          <tr>
            <th>County</th>
            <th class="num">Pop (2026)</th>
            <th class="num">Med. Income</th>
            <th class="num">Unemp. %</th>
            <th class="num">SNAP %</th>
            <th class="num">Care 0-2</th>
            <th class="num">MMR2 %</th>
            <th class="num">Juv. /1k</th>
            <th class="num">Park Acres</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>`;
    }

    if (peerTabs) {
      peerTabs.querySelectorAll("button[data-scope]").forEach((btn) => {
        btn.addEventListener("click", () => {
          peerTabs.querySelectorAll("button").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          peerScope = btn.dataset.scope;
          renderPeerTable();
        });
      });
    }

    // 4. Collapsible School Districts table for counties with > 8 districts
    if (distTable && btnToggleDists) {
      distTable.classList.add("ch-collapsed");
      const total = btnToggleDists.dataset.total || "";
      btnToggleDists.addEventListener("click", () => {
        const collapsed = distTable.classList.toggle("ch-collapsed");
        btnToggleDists.textContent = collapsed ? `Show all ${total} school districts` : "Show top 8 school districts";
      });
    }

    // 5. Action Buttons (County CSV, Peer CSV, Strip PNG, Print, Copy Link, Copy Citation)
    const btnCsv = document.getElementById("ch-btn-csv");
    if (btnCsv) {
      btnCsv.addEventListener("click", () => {
        const headers = ["county", "fips", "section", "indicator", "value", "rank_or_scope", "oregon_benchmark", "source_vintage"];
        const rows = [];
        countyData.baseline_slots.forEach((s) => {
          rows.push([
            countyData.county, countyData.fips, "County Baseline", s.label,
            s.formatted + (s.secondary_fmt ? ` (${s.secondary_fmt})` : ""),
            s.role, s.or_formatted, `${s.source} ${s.vintage}`
          ]);
        });
        countyData.benchmarks.forEach((b) => {
          rows.push([
            countyData.county, countyData.fips, b.domain_label, b.label,
            b.formatted, b.rank ? `Rank ${b.rank} of ${b.n_reported}` : "Suppressed",
            `${b.statewide_fmt} (${b.statewide_label})`, b.vintage
          ]);
        });
        const sh = countyData.domain_cards.find((c) => c.slug === "oregon-shelter-beds");
        if (sh) {
          rows.push([
            countyData.county, countyData.fips, sh.domain_label, sh.title,
            sh.headline + " beds/100", sh.rank_text, "", sh.vintage
          ]);
        }
        countyData.school_districts.districts.forEach((d) => {
          rows.push([
            countyData.county, countyData.fips, "Public School Districts",
            d.district_name + (d.cross_county_badge ? ` [${d.cross_county_badge}]` : ""),
            `${d.bm_enroll_latest} K-12` + (d.virtual_enroll > 0 ? ` (+${d.virtual_enroll} virtual)` : ""),
            d.chg_5yr_pct != null ? `5-yr: ${fmt(d.chg_5yr_pct, "signed_pct_1")}` : "",
            "", "ODE 2025-26"
          ]);
        });
        downloadBlob(toCsv(headers, rows), `36counties-${slug}-county-hub.csv`, "text/csv;charset=utf-8");
      });
    }

    const btnPeerCsv = document.getElementById("ch-btn-peer-csv");
    if (btnPeerCsv) {
      btnPeerCsv.addEventListener("click", () => {
        const headers = ["fips", "county", "peer_tier", "pop_psu_2026", "median_hh_income", "unemp_12mo_avg_pct", "snap_pop_pct", "child_care_access_0_2", "kinder_mmr2_pct", "juvenile_referral_rate", "state_parks_total_acres"];
        const rows = getPeerRows().map((c) => [
          c.fips, c.county, c.peer_tier, c.pop_psu_2026, c.median_hh_income,
          c.metrics.unemp_12mo_avg_pct, c.metrics.snap_pop_pct, c.metrics.child_care_access_0_2, c.metrics.kinder_mmr2_pct,
          c.metrics.juvenile_referral_rate, c.metrics.state_parks_total_acres
        ]);
        downloadBlob(toCsv(headers, rows), `36counties-${slug}-peers-${peerScope}.csv`, "text/csv;charset=utf-8");
      });
    }

    const btnStripPng = document.getElementById("ch-btn-strip-png");
    if (btnStripPng) {
      btnStripPng.addEventListener("click", () => {
        const tmp = document.createElement("div");
        tmp.innerHTML = buildBenchmarkSvgMarkup(true);
        exportSvgAsPng(
          tmp.firstElementChild,
          `36counties-${slug}-benchmark-strip.png`,
          `Source: Oregon ODHS, DELC/OSU OCCRP, OHA, OYA, OPRD | 36counties.org/counties/${slug}/`
        );
      });
    }

    if (compactMq) {
      const onMqChange = () => renderBenchmarkStrip(false);
      if (compactMq.addEventListener) compactMq.addEventListener("change", onMqChange);
      else if (compactMq.addListener) compactMq.addListener(onMqChange);
    }
    window.addEventListener("beforeprint", () => renderBenchmarkStrip(true));
    window.addEventListener("afterprint", () => renderBenchmarkStrip(false));

    const btnPrint = document.getElementById("ch-btn-print");
    if (btnPrint) btnPrint.addEventListener("click", () => window.print());

    const btnCopyLink = document.getElementById("ch-btn-copy-link");
    if (btnCopyLink) {
      btnCopyLink.addEventListener("click", () => {
        navigator.clipboard?.writeText(window.location.href).then(() => {
          const orig = btnCopyLink.textContent;
          btnCopyLink.textContent = "Copied!";
          setTimeout(() => (btnCopyLink.textContent = orig), 1600);
        });
      });
    }

    const btnCopyCite = document.getElementById("ch-btn-copy-cite");
    if (btnCopyCite) {
      btnCopyCite.addEventListener("click", () => {
        const txt = document.getElementById("ch-citation-text")?.textContent || countyData.citation_text;
        navigator.clipboard?.writeText(txt).then(() => {
          const orig = btnCopyCite.textContent;
          btnCopyCite.textContent = "Copied!";
          setTimeout(() => (btnCopyCite.textContent = orig), 1600);
        });
      });
    }

    // 1B. Instant hover tooltips on County Baseline Context cards (90% CI, MOE, source notes)
    document.querySelectorAll(".ch-base-item[data-slot-id]").forEach((card) => {
      const sid = card.dataset.slotId;
      const slot = (countyData.baseline_slots || []).find((s) => s.id === sid);
      if (!slot) return;
      card.removeAttribute("title"); // prevent native delayed tooltip from doubling up
      const lines = [
        `<strong>${esc(slot.label)}</strong>: ${esc(slot.formatted)}` +
          (slot.secondary_fmt ? ` (${esc(slot.secondary_fmt)} vs. 2016)` : "")
      ];
      if (slot.ci_90_text) lines.push(`90% confidence interval: ${esc(slot.ci_90_text)}`);
      if (slot.moe_formatted) lines.push(`90% margin of error: ${esc(slot.moe_formatted)}`);
      if (slot.or_formatted) {
        lines.push(
          `Oregon statewide: ${esc(slot.or_formatted)}` +
            (slot.or_secondary_fmt ? ` (${esc(slot.or_secondary_fmt)})` : "")
        );
      }
      if (slot.note) lines.push(`<span style="color:#D4D4D8">${esc(slot.note)}</span>`);
      const tipHtml = lines.join("<br>");
      card.addEventListener("mousemove", (evt) => showTip(evt, tipHtml));
      card.addEventListener("mouseleave", hideTip);
    });

    renderBenchmarkStrip();
    renderPeerTable();
  }

  // ==========================================================================
  // Bootstrap: Detect Directory vs Profile page and load compact JSON
  // ==========================================================================
  document.addEventListener("DOMContentLoaded", () => {
    const dirRoot = document.getElementById("ch-dir-root");
    const profRoot = document.getElementById("ch-profile-root");

    if (dirRoot) {
      fetch("/counties/data/directory.json")
        .then((r) => r.json())
        .then((dir) => initDirectory(dir))
        .catch((err) => console.error("County Hub directory load error:", err));
    } else if (profRoot) {
      const slug = profRoot.dataset.countySlug;
      Promise.all([
        fetch("/counties/data/directory.json").then((r) => r.json()),
        fetch(`/counties/data/${slug}.json`).then((r) => r.json())
      ])
        .then(([dir, countyData]) => initProfile(dir, countyData))
        .catch((err) => console.error("County Hub profile load error:", err));
    }
  });
})();
