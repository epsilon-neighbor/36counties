// =============================================================================
// dashboard.js — Oregon SNAP Participation & Food Benefits (4-View Dashboard)
// Pure display layer over R-computed window.FOOD_DATA (food_bundle.js).
// Zero statistical derivation in JS; all rates, benchmarks, and ranks come from R.
//   Tab 1 (v1): Timeline (2019–2026, 7 milestones + plain-language definitions)
//   Tab 2 (v2): Benefit Drop (Mar 2023)
//   Tab 3 (v3): Caseload Drop (Aug 2025–Nov 2026)
//   Tab 4 (v4): County Dashboard (Unified Tile Map + Profile + 36-County Table)
// =============================================================================
(function () {
  "use strict";

  const DATA = window.FOOD_DATA;
  if (!DATA) return;

  const SW = DATA.statewide;
  const S1 = DATA.shock1;
  const S2 = DATA.shock2;
  const COUNTIES = DATA.counties;
  const BY_NAME = Object.fromEntries(COUNTIES.map((c) => [c.name, c]));

  // Read live CSS palette tokens from styles/theme.scss (Track A: Apricot + Slate)
  const rs = window.getComputedStyle(document.documentElement);
  const tok = (k, fb) => rs.getPropertyValue(k).trim() || fb;
  const P = {
    ink: tok("--c-ink", "#18181B"),
    muted: tok("--c-ink-muted", "#52525B"),
    canvas: tok("--c-canvas", "#F8F7F4"),
    card: tok("--c-card", "#FFFFFF"),
    surface: tok("--c-surface-alt", "#F2F0EB"),
    border: tok("--c-border", "#E4E1DA"),
    navy: tok("--c-navy", "#1E293B"),
    slate: tok("--c-slate", "#475569"),
    slateBar: tok("--c-slate-bar", "#94A3B8"),
    apricot: tok("--c-apricot", "#C05621"),
    apricotBar: tok("--c-apricot-bar", "#E2875E"),
    context: tok("--c-context", "#D4D4D8"),
  };

  const TONE_COLOR = {
    navy: P.navy,
    neutral: "#64748B",
    apricot: P.apricot,
  };

  const SCOPE_RECIP_HTML =
    "<strong>Why two lines?</strong> The gray federal series (USDA FNS) includes roughly 44,000 SSI-SNAP seniors and people with disabilities. The orange state series (Oregon ODHS) covers the general caseload only and extends two months newer through November 2026.";
  const SCOPE_DOLLARS_HTML =
    "<strong>Why two lines?</strong> Both lines track monthly SNAP dollars closely (within 0.4%) because the ~44,000 SSI-SNAP recipients excluded from ODHS receive smaller average household benefits. ODHS extends two months past the latest federal release through November 2026.";
  const SCOPE_PER_HH_HTML =
    "<strong>Why two lines?</strong> ODHS averages run slightly higher per household because the general caseload excludes roughly 44,000 mostly single-person SSI-SNAP recipients with smaller monthly benefits, and extends two months newer through November 2026.";

  // Locked 7-point milestone set (Tab 1)
  const MILESTONES = [
    {
      id: "apr2020",
      date: "2020-04-01",
      label: "Apr 2020",
      title: "Pandemic & Emergency Boost",
      detail: "Recipients rise +84k over 2 months; monthly issuance increases +$45.5M; work rules paused.",
      explainer: "Congress authorized temporary Emergency Allotments, raising every SNAP household to the maximum monthly benefit for its family size and pausing federal work-rule time limits. In Oregon, enrollment jumped by about 84,000 people in two months as pandemic job losses hit, and monthly benefits rose by $45.5 million in April 2020.",
      band: "top",
      tone: "navy",
    },
    {
      id: "oct2021",
      date: "2021-10-01",
      label: "Oct 2021",
      title: "Thrifty Food Plan Update",
      detail: "Permanent ~21% baseline lift; keeps post-2023 benefits near $290–$325/HH vs. $210 in 2019.",
      explainer: "The U.S. Department of Agriculture permanently updated the Thrifty Food Plan, the federal food-cost basket used to set baseline SNAP benefit amounts, raising regular monthly benefits by roughly 21 percent. That permanent update explains why Oregon household benefits settled between $290 and $325 per month after 2023 instead of returning to the 2019 average of $210.",
      band: "top",
      tone: "navy",
    },
    {
      id: "apr2025",
      date: "2025-04-01",
      label: "Apr 2025",
      title: "All-Time Caseload Peak",
      detail: "776,467 Oregonians enrolled two full years after the March 2023 benefit cut.",
      explainer: "Oregon SNAP enrollment reached a record 776,467 recipients in federal monthly counts, two full years after the 2023 benefit drop. Rising food prices and ongoing household need kept enrollment elevated across every Oregon county even after pandemic bonus payments ended.",
      band: "top",
      tone: "neutral",
    },
    {
      id: "mar2023",
      date: "2023-03-01",
      label: "Mar 2023",
      title: "Emergency Boost Ends",
      detail: "Monthly dollars fall -$73.5M (-37.1%, -$181/HH) in one month while enrollment rises.",
      explainer: "Congress ended temporary pandemic Emergency Allotments nationwide, returning households to standard income-based SNAP calculations. In Oregon, total monthly issuance dropped $73.5 million, or 37.1 percent, in a single month, cutting the average household benefit by $181 per month while enrollment continued to grow.",
      band: "bottom",
      tone: "apricot",
    },
    {
      id: "oct2025",
      date: "2025-10-01",
      label: "Oct 2025",
      title: "Work Rules: 6 Counties",
      detail: "80 hr/mo rule begins in Multnomah, Washington, Clackamas, Yamhill, Benton, Hood River.",
      explainer: "Federal time-limit rules resumed for adults ages 18 to 64 who do not have a child under age 14 at home and are not exempt for disability or other reasons. To keep SNAP beyond three months in a three-year period, affected adults must log at least 80 hours per month of paid work, job training, or approved community volunteering, starting first in Multnomah, Washington, Clackamas, Yamhill, Benton, and Hood River counties.",
      band: "bottom",
      tone: "apricot",
    },
    {
      id: "jan2026",
      date: "2026-01-01",
      label: "Jan 2026",
      title: "Work Rules Go Statewide",
      detail: "Expanded federal work rules reach all 36 Oregon counties outside Tribal lands.",
      explainer: "The same 80-hour-per-month federal work, training, or volunteer requirement expanded from the initial six counties to all 36 Oregon counties outside Tribal lands. Alongside federal updates in November 2025 to certain humanitarian immigrant eligibility rules and utility deductions, more adult recipients became subject to regular reporting and verification.",
      band: "bottom",
      tone: "apricot",
    },
    {
      id: "apr2026",
      date: "2026-04-01",
      label: "Apr 2026",
      title: "3-Month Limit Exits Begin",
      detail: "First wave exits SNAP; 71% of the 15-month drop occurs in 2026.",
      explainer: "April marked the end of the first three-month clock under the statewide rollout, when adults who could not meet or document the 80-hour monthly requirement began losing benefits. Between August 2025 and November 2026, Oregon's caseload fell by 109,491 people across 35 of 36 counties, with 71 percent of that decline occurring in 2026.",
      band: "bottom",
      tone: "apricot",
    },
  ];

  // State
  const state = {
    tab: "v1",
    tlBackdrop: "cost_m",   // none | cost_m | ind
    tlHoveredId: null,
    county: "Multnomah",
    s1Metric: "cost_m",     // cost_m | per_hh
    s2Metric: "ind",        // ind | cost_m
    mapMetric: "kids_pct",  // kids_pct | u5_pct | pop_pct | ben_pc | drop_15m
    tierFilter: "all",
    searchText: "",
    sortCol: "kids_pct",
    sortAsc: false,
  };

  // Formatters
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[m]));
  const fInt = (v) => (v == null || isNaN(v) ? "—" : Math.round(v).toLocaleString("en-US"));
  const fPct = (v, d = 1) => (v == null || isNaN(v) ? "—" : (Number(v) * 100).toFixed(d) + "%");
  const fSPct = (v, d = 1) => {
    if (v == null || isNaN(v)) return "—";
    const n = Number(v) * 100;
    return `${n > 0 ? "+" : ""}${n.toFixed(d)}%`;
  };
  const fUsd = (v) => {
    if (v == null || isNaN(v)) return "—";
    const n = Number(v);
    const sign = n < 0 ? "-" : "";
    const a = Math.abs(n);
    if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
    if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(1)}M`;
    return `${sign}$${Math.round(a).toLocaleString("en-US")}`;
  };
  const fUsdExact = (v) =>
    v == null || isNaN(v) ? "—" : `$${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const fOrd = (n) => {
    const v = Math.round(Number(n));
    const mod100 = v % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${v}th`;
    const suf = v % 10 === 1 ? "st" : v % 10 === 2 ? "nd" : v % 10 === 3 ? "rd" : "th";
    return `${v}${suf}`;
  };

  // Floating tooltip
  const tipEl = document.createElement("div");
  tipEl.className = "fs-tooltip";
  document.body.appendChild(tipEl);

  function bindTips(root) {
    root.querySelectorAll("[data-tip]").forEach((el) => {
      el.addEventListener("mouseenter", (e) => {
        tipEl.innerHTML = el.getAttribute("data-tip");
        tipEl.classList.add("visible");
        posTip(e);
      });
      el.addEventListener("mousemove", posTip);
      el.addEventListener("mouseleave", () => tipEl.classList.remove("visible"));
      el.addEventListener("focus", () => {
        const r = el.getBoundingClientRect();
        tipEl.innerHTML = el.getAttribute("data-tip");
        tipEl.classList.add("visible");
        tipEl.style.left = Math.min(window.innerWidth - 280, Math.max(10, r.left)) + "px";
        tipEl.style.top = Math.max(10, r.top - 56) + "px";
      });
      el.addEventListener("blur", () => tipEl.classList.remove("visible"));
    });
  }

  function posTip(e) {
    const pad = 14;
    let x = e.clientX + pad;
    let y = e.clientY + pad;
    const rect = tipEl.getBoundingClientRect();
    if (x + rect.width > window.innerWidth - 10) x = e.clientX - rect.width - pad;
    if (y + rect.height > window.innerHeight - 10) y = e.clientY - rect.height - pad;
    tipEl.style.left = Math.max(8, x) + "px";
    tipEl.style.top = Math.max(8, y) + "px";
  }

  // Controls & Navigation
  const countySel = document.getElementById("fs-county-select");
  const contextPills = document.getElementById("fs-context-pills");
  const tabBtns = document.querySelectorAll(".fs-tab-btn");
  const tabPanels = document.querySelectorAll(".fs-panel");

  function initControls() {
    const swOpt = document.createElement("option");
    swOpt.value = "Statewide";
    swOpt.textContent = "Oregon Statewide (All 36 Counties)";
    countySel.appendChild(swOpt);

    COUNTIES.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.name;
      opt.textContent = `${c.name} County (${c.peer_tier.replace(" (Metropolitan)", "")})`;
      countySel.appendChild(opt);
    });

    const params = new URLSearchParams(window.location.search);
    const qC = params.get("county");
    const hasCountyParam = Boolean(qC && (qC === "Statewide" || BY_NAME[qC]));
    state.county = hasCountyParam ? qC : "Multnomah";
    countySel.value = state.county;

    countySel.addEventListener("change", () => {
      state.county = countySel.value;
      syncUrl();
      renderTab4();
    });

    tabBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        switchTab(btn.getAttribute("data-tab"));
      });
    });

    // Tab 1 bottom navigation links
    document.querySelectorAll("[data-jump-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-jump-tab");
        switchTab(target);
        const topEl = document.getElementById("fs-top");
        if (topEl) topEl.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    // Tab 1 timeline backdrop toggle
    document.querySelectorAll("[data-tl-backdrop]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tlBackdrop = btn.getAttribute("data-tl-backdrop");
        document.querySelectorAll("[data-tl-backdrop]").forEach((b) =>
          b.classList.toggle("active", b === btn)
        );
        renderTimelineBackdropAndConnectors();
      });
    });

    // Tab 2 benefit metric toggle
    document.querySelectorAll("[data-s1-metric]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.s1Metric = btn.getAttribute("data-s1-metric");
        document.querySelectorAll("[data-s1-metric]").forEach((b) =>
          b.classList.toggle("active", b === btn)
        );
        renderTab2Dollars();
      });
    });

    // Tab 3 caseload metric toggle
    document.querySelectorAll("[data-s2-metric]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.s2Metric = btn.getAttribute("data-s2-metric");
        document.querySelectorAll("[data-s2-metric]").forEach((b) =>
          b.classList.toggle("active", b === btn)
        );
        renderTab3Caseload();
      });
    });

    // Tab 4 map metric buttons
    document.querySelectorAll("[data-map-metric]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.mapMetric = btn.getAttribute("data-map-metric");
        document.querySelectorAll("[data-map-metric]").forEach((b) =>
          b.classList.toggle("active", b === btn)
        );
        renderTab4Map();
      });
    });

    // Tab 4 tier filter & search
    document.querySelectorAll("[data-tier-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tierFilter = btn.getAttribute("data-tier-filter");
        document.querySelectorAll("[data-tier-filter]").forEach((b) =>
          b.classList.toggle("active", b === btn)
        );
        renderTab4Table();
      });
    });

    const tblSearch = document.getElementById("fs-table-search");
    if (tblSearch) {
      tblSearch.addEventListener("input", () => {
        state.searchText = tblSearch.value.trim().toLowerCase();
        renderTab4Table();
      });
    }

    // Recompute timeline connectors on resize or font settle
    let rTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(rTimer);
      rTimer = setTimeout(() => {
        if (state.tab === "v1") renderTimelineBackdropAndConnectors();
      }, 60);
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (state.tab === "v1") renderTimelineBackdropAndConnectors();
      });
    }

    // Initial tab: respect hash, else jump to v4 only when ?county= deep-link is supplied
    const h = (window.location.hash || "").replace(/^#/, "");
    if (["v1", "v2", "v3", "v4"].includes(h)) {
      switchTab(h, true);
    } else if (hasCountyParam) {
      switchTab("v4", true);
    } else {
      switchTab("v1", true);
    }
  }

  function switchTab(tabId, skipUrl) {
    state.tab = tabId;
    tabBtns.forEach((b) => {
      const act = b.getAttribute("data-tab") === tabId;
      b.classList.toggle("active", act);
      b.setAttribute("aria-selected", act ? "true" : "false");
    });
    tabPanels.forEach((p) => {
      p.classList.toggle("active", p.id === `panel-${tabId}`);
    });
    if (tabId === "v1") {
      requestAnimationFrame(() => renderTimelineBackdropAndConnectors());
    }
    if (!skipUrl) {
      try {
        const u = new URL(window.location.href);
        u.hash = "#" + tabId;
        window.history.replaceState(null, "", u.pathname + u.search + u.hash);
      } catch (_) {}
    }
  }

  function syncUrl() {
    try {
      const u = new URL(window.location.href);
      u.searchParams.set("county", state.county);
      window.history.replaceState(null, "", u.pathname + u.search + u.hash);
    } catch (_) {}
  }

  function selectCountyInPlace(name, scrollTop) {
    if (!BY_NAME[name]) return;
    state.county = name;
    countySel.value = name;
    syncUrl();
    renderTab4();
    if (scrollTop) {
      const el = document.getElementById("panel-v4");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  // ===========================================================================
  // TAB 1: LOCKED 7-POINT POLICY TIMELINE + PLAIN-LANGUAGE EXPLAINER
  // ===========================================================================
  const tlStage = document.getElementById("tl-stage");
  const tlTopBand = document.getElementById("tl-top-band");
  const tlBottomBand = document.getElementById("tl-bottom-band");
  const tlSpineZone = document.getElementById("tl-spine-zone");
  const tlBackdropSvg = document.getElementById("tl-backdrop-svg");
  const tlConnectorsSvg = document.getElementById("tl-connectors-svg");
  const tlDefList = document.getElementById("tl-def-list");
  const tlLegCurve = document.getElementById("tl-leg-curve");

  const tlStart = new Date("2019-01-01T00:00:00Z").getTime();
  const tlEnd = new Date("2026-12-31T00:00:00Z").getTime();
  const tlPadL = 56;
  const tlPadR = 26;

  function tlDateToX(dateStr, totalW) {
    const t = new Date(dateStr + "T00:00:00Z").getTime();
    const clamped = Math.max(tlStart, Math.min(tlEnd, t));
    return tlPadL + ((clamped - tlStart) / (tlEnd - tlStart)) * (totalW - tlPadL - tlPadR);
  }

  function renderTab1Timeline() {
    if (!tlStage || tlStage.dataset.built) return;
    const topItems = MILESTONES.filter((m) => m.band === "top");
    const botItems = MILESTONES.filter((m) => m.band === "bottom");

    tlTopBand.style.gridTemplateColumns = `repeat(${topItems.length}, minmax(0, 1fr))`;
    tlBottomBand.style.gridTemplateColumns = `repeat(${botItems.length}, minmax(0, 1fr))`;

    const makeCard = (m) => `
      <div class="tl-note ${m.band === "top" ? "is-top" : "is-bottom"} ${m.tone === "neutral" ? "is-neutral" : ""}" data-tl-id="${m.id}" tabindex="0" role="button" aria-label="${esc(m.label)}: ${esc(m.title)}">
        <div class="tl-note-date">${esc(m.label)}</div>
        <div class="tl-note-title">${esc(m.title)}</div>
        <div class="tl-note-detail">${esc(m.detail)}</div>
      </div>
    `;

    tlTopBand.innerHTML = topItems.map(makeCard).join("");
    tlBottomBand.innerHTML = botItems.map(makeCard).join("");

    tlStage.querySelectorAll(".tl-note").forEach((el) => {
      const id = el.getAttribute("data-tl-id");
      el.addEventListener("mouseenter", () => setTimelineHover(id));
      el.addEventListener("mouseleave", () => setTimelineHover(null));
      el.addEventListener("focus", () => setTimelineHover(id));
      el.addEventListener("blur", () => setTimelineHover(null));
    });

    const ordered = [...MILESTONES].sort((a, b) => a.date.localeCompare(b.date));
    tlDefList.innerHTML = ordered.map((m) => `
      <div class="tl-def-row" data-tl-id="${m.id}">
        <span class="tl-def-date is-${m.tone}">${esc(m.label)}</span>
        <div>
          <div class="tl-def-heading">${esc(m.title)}</div>
          <p class="tl-def-body">${esc(m.explainer)}</p>
        </div>
      </div>
    `).join("");

    tlDefList.querySelectorAll(".tl-def-row").forEach((row) => {
      const id = row.getAttribute("data-tl-id");
      row.addEventListener("mouseenter", () => setTimelineHover(id));
      row.addEventListener("mouseleave", () => setTimelineHover(null));
    });

    tlStage.dataset.built = "1";
    requestAnimationFrame(() => renderTimelineBackdropAndConnectors());
  }

  function renderTimelineBackdropAndConnectors() {
    if (!tlStage || state.tab !== "v1") return;
    const fnsData = DATA.fns_monthly || [];
    const odhsData = DATA.odhs_sw || [];
    const showCurve = state.tlBackdrop !== "none" && fnsData.length > 0;
    const v1Scope = document.getElementById("v1-scope-note");
    if (v1Scope) {
      v1Scope.classList.toggle("is-hidden", !showCurve);
      if (showCurve) {
        v1Scope.innerHTML = state.tlBackdrop === "cost_m" ? SCOPE_DOLLARS_HTML : SCOPE_RECIP_HTML;
      }
    }

    const stageRect = tlStage.getBoundingClientRect();
    if (stageRect.width < 10) return;

    const W = Math.max(880, stageRect.width);
    const H = stageRect.height;
    const spineTop = tlSpineZone.offsetTop;
    const spineH = tlSpineZone.offsetHeight;
    const axisY = spineH / 2;

    // 1. Spine + shaded bands + optional data curve (z-index: 1)
    tlBackdropSvg.setAttribute("viewBox", `0 0 ${W} ${spineH}`);
    let bSvg = "";

    const eaX1 = tlDateToX("2020-04-01", W);
    const eaX2 = tlDateToX("2023-03-01", W);
    bSvg += `<rect x="${eaX1.toFixed(1)}" y="6" width="${(eaX2 - eaX1).toFixed(1)}" height="${spineH - 12}" rx="4" fill="#EEF2F6" opacity="0.78" />`;

    const s2X1 = tlDateToX("2025-10-01", W);
    const s2X2 = tlDateToX("2026-11-01", W);
    bSvg += `<rect x="${s2X1.toFixed(1)}" y="6" width="${(s2X2 - s2X1).toFixed(1)}" height="${spineH - 12}" rx="4" fill="#FFF0E8" opacity="0.82" />`;

    const marX = tlDateToX("2023-03-01", W);
    bSvg += `<line x1="${marX.toFixed(1)}" y1="6" x2="${marX.toFixed(1)}" y2="${spineH - 6}" stroke="${P.apricot}" stroke-width="1.4" stroke-dasharray="4 3" opacity="0.75" />`;
    bSvg += `<line x1="${s2X1.toFixed(1)}" y1="6" x2="${s2X1.toFixed(1)}" y2="${spineH - 6}" stroke="${P.apricot}" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.55" />`;

    for (let yr = 2019; yr <= 2026; yr++) {
      const x = tlDateToX(`${yr}-01-01`, W);
      bSvg += `<line x1="${x.toFixed(1)}" y1="6" x2="${x.toFixed(1)}" y2="${spineH - 6}" stroke="${P.border}" stroke-width="1" stroke-dasharray="3 3" />`;
    }

    if (tlLegCurve) tlLegCurve.style.opacity = showCurve ? "1" : "0.35";

    if (showCurve) {
      const isCost = state.tlBackdrop === "cost_m";
      const yMin = isCost ? 50 : 530000;
      const yMax = isCost ? 215 : 805000;
      const plotTop = 22;
      const plotBot = spineH - 18;
      const yOf = (v) => plotBot - ((v - yMin) / (yMax - yMin)) * (plotBot - plotTop);

      const unitHdr = isCost ? "MONTHLY $" : "RECIPIENTS";
      const topLbl = isCost ? "$215M" : "805k";
      const botLbl = isCost ? "$50M" : "530k";
      bSvg += `<text x="${tlPadL - 8}" y="11" text-anchor="end" font-size="8" font-weight="700" letter-spacing="0.04em" fill="#64748B" font-family="ui-monospace,monospace">${unitHdr}</text>`;
      bSvg += `<text x="${tlPadL - 8}" y="${plotTop + 4}" text-anchor="end" font-size="9.5" fill="#64748B" font-family="ui-monospace,monospace">${topLbl}</text>`;
      bSvg += `<text x="${tlPadL - 8}" y="${plotBot + 3}" text-anchor="end" font-size="9.5" fill="#64748B" font-family="ui-monospace,monospace">${botLbl}</text>`;

      const fnsPts = fnsData
        .filter((d) => d.ym >= 201903)
        .map((d, i) => `${i === 0 ? "M" : "L"}${tlDateToX(d.date, W).toFixed(1)},${yOf(isCost ? d.cost_m : d.ind).toFixed(1)}`)
        .join(" ");
      bSvg += `<path d="${fnsPts}" fill="none" stroke="${P.slateBar}" stroke-width="2.2" opacity="0.72" />`;

      const odhsPts = odhsData
        .map((d, i) => `${i === 0 ? "M" : "L"}${tlDateToX(d.date, W).toFixed(1)},${yOf(isCost ? d.ben_m : d.ind).toFixed(1)}`)
        .join(" ");
      bSvg += `<path d="${odhsPts}" fill="none" stroke="${P.apricot}" stroke-width="2.5" opacity="0.88" />`;
    }

    bSvg += `<line x1="${tlPadL}" y1="${axisY}" x2="${W - tlPadR}" y2="${axisY}" stroke="${P.navy}" stroke-width="2.5" stroke-linecap="round" />`;

    for (let yr = 2019; yr <= 2026; yr++) {
      const x = tlDateToX(`${yr}-01-01`, W);
      bSvg += `<rect x="${(x - 18).toFixed(1)}" y="${(axisY - 9).toFixed(1)}" width="36" height="18" rx="4" fill="#FFFFFF" stroke="${P.border}" stroke-width="1" />`;
      bSvg += `<text x="${x.toFixed(1)}" y="${(axisY + 4).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${P.navy}" font-family="ui-monospace,monospace">${yr}</text>`;
    }

    tlBackdropSvg.innerHTML = bSvg;

    // 2. Zero-intersection orthogonal elbow leader lines & dots (z-index: 3)
    tlConnectorsSvg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    let cSvg = "";
    const spineCenterY = spineTop + axisY;
    const spineTopEdge = spineTop + 4;
    const spineBotEdge = spineTop + spineH - 4;

    const topNotes = [...tlTopBand.querySelectorAll(".tl-note")];
    const botNotes = [...tlBottomBand.querySelectorAll(".tl-note")];

    const drawBand = (notes, isTop) => {
      const items = notes.map((el) => {
        const id = el.getAttribute("data-tl-id");
        const m = MILESTONES.find((item) => item.id === id);
        const r = el.getBoundingClientRect();
        const cardX = r.left - stageRect.left + r.width / 2;
        const cardEdgeY = isTop ? (r.bottom - stageRect.top) : (r.top - stageRect.top);
        const targetX = tlDateToX(m.date, W);
        const isJan1 = m.date.endsWith("-01-01");
        const dotY = isJan1 ? (isTop ? spineCenterY - 14 : spineCenterY + 14) : spineCenterY;
        return { id, m, cardX, cardEdgeY, targetX, dotY };
      });

      const n = items.length;
      const laneMap = {};
      if (isTop) {
        items.forEach((it, idx) => {
          laneMap[it.id] = n === 1 ? 0.5 : 0.24 + 0.52 * (idx / (n - 1));
        });
      } else {
        const rightGoing = items.filter((it) => it.targetX >= it.cardX);
        const leftGoing = items.filter((it) => it.targetX < it.cardX);
        rightGoing.forEach((it, idx) => {
          laneMap[it.id] = rightGoing.length === 1 ? 0.5 : 0.18 + 0.64 * (idx / (rightGoing.length - 1));
        });
        leftGoing.forEach((it, idx) => {
          laneMap[it.id] = leftGoing.length === 1 ? 0.24 : 0.18 + 0.64 * (idx / (leftGoing.length - 1));
        });
      }

      items.forEach((it) => {
        const { id, m, cardX, cardEdgeY, targetX, dotY } = it;
        const color = TONE_COLOR[m.tone] || P.navy;
        const isAct = state.tlHoveredId === id;
        const isDim = state.tlHoveredId && !isAct;

        const gapTop = isTop ? cardEdgeY + 8 : spineBotEdge + 8;
        const gapBot = isTop ? spineTopEdge - 8 : cardEdgeY - 8;
        const trackY = gapTop + (gapBot - gapTop) * laneMap[id];

        const pathD = `M ${cardX.toFixed(1)},${cardEdgeY.toFixed(1)} ` +
          `L ${cardX.toFixed(1)},${trackY.toFixed(1)} ` +
          `L ${targetX.toFixed(1)},${trackY.toFixed(1)} ` +
          `L ${targetX.toFixed(1)},${dotY.toFixed(1)}`;

        cSvg += `<path class="tl-conn" d="${pathD}" fill="none" stroke="${color}" stroke-width="${isAct ? 2.6 : 1.4}" stroke-linejoin="round" opacity="${isDim ? 0.16 : isAct ? 1 : 0.82}" />`;
        cSvg += `<circle cx="${cardX.toFixed(1)}" cy="${cardEdgeY.toFixed(1)}" r="2.6" fill="${color}" opacity="${isDim ? 0.18 : 0.92}" />`;
        cSvg += `<circle class="tl-dot" data-tl-id="${id}" cx="${targetX.toFixed(1)}" cy="${dotY.toFixed(1)}" r="${isAct ? 6.5 : 5}" fill="${color}" stroke="#FFFFFF" stroke-width="1.8" opacity="${isDim ? 0.25 : 1}" />`;
      });
    };

    drawBand(topNotes, true);
    drawBand(botNotes, false);

    tlConnectorsSvg.innerHTML = cSvg;

    tlConnectorsSvg.querySelectorAll(".tl-dot").forEach((dot) => {
      const id = dot.getAttribute("data-tl-id");
      dot.addEventListener("mouseenter", () => setTimelineHover(id));
      dot.addEventListener("mouseleave", () => setTimelineHover(null));
    });
  }

  function setTimelineHover(id) {
    state.tlHoveredId = id;
    tlStage.querySelectorAll(".tl-note").forEach((el) => {
      const match = el.getAttribute("data-tl-id") === id;
      el.classList.toggle("is-active", Boolean(id && match));
      el.classList.toggle("is-dim", Boolean(id && !match));
    });
    tlDefList.querySelectorAll(".tl-def-row").forEach((el) => {
      el.classList.toggle("is-active", Boolean(id && el.getAttribute("data-tl-id") === id));
    });
    renderTimelineBackdropAndConnectors();
  }

  // Shared 2018-2026 statewide timeline SVG builder (Tabs 2 & 3)
  function drawStatewideTimeline({ mountId, metric, highlightMode }) {
    const mount = document.getElementById(mountId);
    const cfg = {
      cost_m: {
        title: "Oregon Monthly SNAP Dollars Issued ($ Millions, 2018–2026)",
        yFmt: (v) => `$${Math.round(v)}M`,
        fnsFn: (d) => d.cost_m,
        odhsFn: (d) => d.ben_m,
        tipFmt: (v) => `$${Number(v).toFixed(1)}M`,
        yMin: 0,
        yMax: 215,
      },
      per_hh: {
        title: "Average Monthly SNAP Benefit per Household (2018–2026)",
        yFmt: (v) => `$${Math.round(v)}`,
        fnsFn: (d) => d.per_hh,
        odhsFn: (d) => d.ben_avg,
        tipFmt: (v) => `$${Number(v).toFixed(2)}/HH`,
        yMin: 0,
        yMax: 520,
      },
      ind: {
        title: "Oregon Monthly SNAP Recipients (2018–2026)",
        yFmt: (v) => `${Math.round(v / 1e3)}k`,
        fnsFn: (d) => d.ind,
        odhsFn: (d) => d.ind,
        tipFmt: (v) => `${fInt(v)} people`,
        yMin: 500000,
        yMax: 810000,
      },
    }[metric];

    const fnsData = DATA.fns_monthly;
    const odhsData = DATA.odhs_sw;

    const W = 860, H = 315, padL = 62, padR = 26, padT = 32, padB = 34;
    const cw = W - padL - padR, ch = H - padT - padB;
    const toTime = (s) => new Date(s + "T00:00:00Z").getTime();
    const tMin = toTime("2018-10-01");
    const tMax = toTime("2027-02-01");
    const xOf = (dt) => padL + ((toTime(dt) - tMin) / (tMax - tMin)) * cw;
    const yOf = (v) => padT + ch - ((v - cfg.yMin) / (cfg.yMax - cfg.yMin)) * ch;

    const pFns = fnsData.map((d, i) => `${i === 0 ? "M" : "L"}${xOf(d.date).toFixed(1)},${yOf(cfg.fnsFn(d)).toFixed(1)}`).join(" ");
    const pOdhs = odhsData.map((d, i) => `${i === 0 ? "M" : "L"}${xOf(d.date).toFixed(1)},${yOf(cfg.odhsFn(d)).toFixed(1)}`).join(" ");

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(cfg.title)}">`;

    if (highlightMode === "s1") {
      const x1 = xOf("2020-04-01"), x2 = xOf("2023-03-01");
      svg += `<rect x="${x1}" y="${padT}" width="${x2 - x1}" height="${ch}" fill="#FFF0E8" opacity="0.85" />`;
      svg += `<text x="${(x1 + x2) / 2}" y="${padT + 14}" text-anchor="middle" font-size="10" font-weight="700" fill="${P.apricot}" font-family="system-ui,sans-serif">Emergency Allotments (Apr 2020–Feb 2023)</text>`;
    } else if (highlightMode === "s2") {
      const x1 = xOf("2025-10-01"), x2 = xOf("2026-11-01");
      svg += `<rect x="${x1}" y="${padT}" width="${x2 - x1}" height="${ch}" fill="#FFF0E8" opacity="0.9" />`;
      svg += `<text x="${(x1 + x2) / 2}" y="${padT + 14}" text-anchor="middle" font-size="10" font-weight="700" fill="${P.apricot}" font-family="system-ui,sans-serif">2025–26 Drop</text>`;
      svg += `<text x="${(x1 + x2) / 2}" y="${padT + 27}" text-anchor="middle" font-size="9" font-weight="600" fill="${P.apricot}" font-family="system-ui,sans-serif">71% in 2026</text>`;
    }

    for (let i = 0; i <= 4; i++) {
      const v = cfg.yMin + (i / 4) * (cfg.yMax - cfg.yMin);
      const y = yOf(v);
      svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${P.border}" stroke-width="1" />`;
      svg += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="${P.muted}" font-family="ui-monospace,monospace">${cfg.yFmt(v)}</text>`;
    }

    [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].forEach((yr) => {
      svg += `<text x="${xOf(`${yr}-01-01`)}" y="${H - 10}" text-anchor="middle" font-size="10.5" fill="${P.muted}" font-family="system-ui,sans-serif">${yr}</text>`;
    });

    const xMar23 = xOf("2023-03-01");
    const xOct25 = xOf("2025-10-01");
    const c1Col = highlightMode === "s1" ? P.apricot : P.navy;
    const c2Col = highlightMode === "s2" ? P.apricot : P.navy;

    svg += `<line x1="${xMar23}" y1="${padT}" x2="${xMar23}" y2="${padT + ch}" stroke="${c1Col}" stroke-width="${highlightMode === "s1" ? 1.8 : 1.1}" stroke-dasharray="4 3" opacity="${highlightMode === "s1" ? 0.95 : 0.55}" />`;
    svg += `<text x="${xMar23 + 4}" y="${padT - 10}" font-size="10" font-weight="700" fill="${c1Col}" font-family="system-ui,sans-serif">Mar 2023: Benefit Drop</text>`;

    svg += `<line x1="${xOct25}" y1="${padT}" x2="${xOct25}" y2="${padT + ch}" stroke="${c2Col}" stroke-width="${highlightMode === "s2" ? 1.8 : 1.1}" stroke-dasharray="3 3" opacity="${highlightMode === "s2" ? 0.95 : 0.55}" />`;
    svg += `<text x="${xOct25}" y="${padT - 10}" text-anchor="middle" font-size="10" font-weight="700" fill="${c2Col}" font-family="system-ui,sans-serif">Oct 2025+: Work Rules</text>`;

    svg += `<path d="${pFns}" fill="none" stroke="${P.slateBar}" stroke-width="2.4" />`;
    svg += `<path d="${pOdhs}" fill="none" stroke="${P.apricot}" stroke-width="3" />`;

    if (highlightMode === "s1") {
      const feb = fnsData.find((d) => d.ym === 202302);
      const mar = fnsData.find((d) => d.ym === 202303);
      if (feb && mar) {
        svg += `<circle cx="${xOf(feb.date).toFixed(1)}" cy="${yOf(cfg.fnsFn(feb)).toFixed(1)}" r="4.5" fill="${P.navy}" stroke="#FFF" stroke-width="1.3" data-tip="${esc(`<strong>Feb 2023 (EA Peak)</strong><br>${cfg.tipFmt(cfg.fnsFn(feb))}`)}" />`;
        svg += `<circle cx="${xOf(mar.date).toFixed(1)}" cy="${yOf(cfg.fnsFn(mar)).toFixed(1)}" r="5" fill="${P.apricot}" stroke="#FFF" stroke-width="1.3" data-tip="${esc(`<strong>Mar 2023 (After Expiration)</strong><br>${cfg.tipFmt(cfg.fnsFn(mar))}`)}" />`;
        const lblText = metric === "cost_m" ? "-$73.5M (-37.1%)" : "-$181/HH";
        svg += `<text x="${(xOf(mar.date) + 9).toFixed(1)}" y="${(yOf(cfg.fnsFn(mar)) + 16).toFixed(1)}" font-size="10" font-weight="700" fill="${P.apricot}" font-family="ui-monospace,monospace">${lblText}</text>`;
      }
    } else if (highlightMode === "s2") {
      const first = odhsData[0];
      const last = odhsData[odhsData.length - 1];
      const lblText = metric === "ind" ? "-109,491 (-15.1%)" : "-$16.2M/mo (-11.5%)";
      svg += `<circle cx="${xOf(first.date).toFixed(1)}" cy="${yOf(cfg.odhsFn(first)).toFixed(1)}" r="4" fill="${P.navy}" stroke="#FFF" stroke-width="1.2" data-tip="${esc(`<strong>${first.lbl}</strong><br>${cfg.tipFmt(cfg.odhsFn(first))}`)}" />`;
      svg += `<text x="${(xOf(last.date) - 4).toFixed(1)}" y="${Math.min(padT + ch - 8, yOf(cfg.odhsFn(last)) + 22).toFixed(1)}" text-anchor="end" font-size="10" font-weight="700" fill="${P.apricot}" font-family="ui-monospace,monospace">${lblText}</text>`;
      if (metric === "ind") {
        const fnsMid = fnsData.find((d) => d.ym === 202607);
        const odhsMid = odhsData.find((d) => d.ym === 202607);
        if (fnsMid && odhsMid) {
          const xGap = xOf("2026-07-01");
          const yFns = yOf(fnsMid.ind);
          const yOdhs = yOf(odhsMid.ind);
          const yMid = (yFns + yOdhs) / 2;
          const xLbl = xOf("2025-07-01");
          svg += `<g class="fs-gap-note">`;
          svg += `<line x1="${xGap.toFixed(1)}" y1="${yFns.toFixed(1)}" x2="${xGap.toFixed(1)}" y2="${yOdhs.toFixed(1)}" stroke="${P.slate}" stroke-width="1.2" />`;
          svg += `<line x1="${(xGap - 4).toFixed(1)}" y1="${yFns.toFixed(1)}" x2="${(xGap + 4).toFixed(1)}" y2="${yFns.toFixed(1)}" stroke="${P.slate}" stroke-width="1.2" />`;
          svg += `<line x1="${(xGap - 4).toFixed(1)}" y1="${yOdhs.toFixed(1)}" x2="${(xGap + 4).toFixed(1)}" y2="${yOdhs.toFixed(1)}" stroke="${P.slate}" stroke-width="1.2" />`;
          svg += `<line x1="${xGap.toFixed(1)}" y1="${yMid.toFixed(1)}" x2="${xLbl.toFixed(1)}" y2="${yMid.toFixed(1)}" stroke="${P.slate}" stroke-width="1" stroke-dasharray="2 2" />`;
          svg += `<text x="${(xLbl - 5).toFixed(1)}" y="${(yMid - 2).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="700" fill="${P.navy}" font-family="system-ui,sans-serif">~5.8% gap: ODHS excludes</text>`;
          svg += `<text x="${(xLbl - 5).toFixed(1)}" y="${(yMid + 10).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${P.muted}" font-family="system-ui,sans-serif">~44k SSI-SNAP recipients</text>`;
          svg += `</g>`;
        }
      }
    }

    fnsData.forEach((d, i) => {
      if (i % 2 === 0 || d.ym === 202302 || d.ym === 202303 || i === fnsData.length - 1) {
        const v = cfg.fnsFn(d);
        svg += `<circle cx="${xOf(d.date).toFixed(1)}" cy="${yOf(v).toFixed(1)}" r="4" fill="${P.slateBar}" fill-opacity="0.01" data-tip="${esc(`<strong>${d.lbl} (USDA FNS)</strong><br>${cfg.tipFmt(v)}`)}" />`;
      }
    });
    odhsData.forEach((d, i) => {
      const v = cfg.odhsFn(d);
      svg += `<circle cx="${xOf(d.date).toFixed(1)}" cy="${yOf(v).toFixed(1)}" r="${i === odhsData.length - 1 ? 4.5 : 2.8}" fill="${P.apricot}" stroke="#FFF" stroke-width="1.1" data-tip="${esc(`<strong>${d.lbl} (Oregon ODHS)</strong><br>${cfg.tipFmt(v)}`)}" />`;
    });

    svg += `</svg>`;
    mount.innerHTML = svg;
    mount.dataset.exportTitle = cfg.title;
    bindTips(mount);
  }

  // ===========================================================================
  // TAB 2: BENEFIT DROP (MAR 2023)
  // ===========================================================================
  function renderTab2() {
    renderTab2Dollars();
    renderTab2Enrollment();
    renderTab2Snapshot();
  }

  function renderTab2Dollars() {
    const subEl = document.getElementById("v2-dollars-sub");
    subEl.textContent = state.s1Metric === "cost_m"
      ? `Total monthly SNAP issuance dropped $${Math.abs(S1.drop_cost_m).toFixed(1)}M (${fSPct(S1.drop_cost_pct)}) from Feb 2023 ($${S1.feb23_cost_m.toFixed(1)}M) to Mar 2023 ($${S1.mar23_cost_m.toFixed(1)}M).`
      : `Average monthly benefit per household fell $${Math.round(Math.abs(S1.drop_per_hh))} from Feb 2023 (${fUsdExact(S1.feb23_per_hh)}) to Mar 2023 (${fUsdExact(S1.mar23_per_hh)}).`;
    const scopeEl = document.getElementById("v2-dollars-scope");
    if (scopeEl) scopeEl.innerHTML = state.s1Metric === "cost_m" ? SCOPE_DOLLARS_HTML : SCOPE_PER_HH_HTML;
    drawStatewideTimeline({ mountId: "v2-chart-dollars", metric: state.s1Metric, highlightMode: "s1" });
  }

  function renderTab2Enrollment() {
    const mount = document.getElementById("v2-chart-enr");
    const fnsData = DATA.fns_monthly;
    const odhsData = DATA.odhs_sw;

    const W = 540, H = 268, padL = 52, padR = 22, padT = 28, padB = 34;
    const cw = W - padL - padR, ch = H - padT - padB;
    const toTime = (s) => new Date(s + "T00:00:00Z").getTime();
    const tMin = toTime("2018-10-01");
    const tMax = toTime("2027-02-01");
    const xOf = (dt) => padL + ((toTime(dt) - tMin) / (tMax - tMin)) * cw;
    const yMin = 520000, yMax = 815000;
    const yOf = (v) => padT + ch - ((v - yMin) / (yMax - yMin)) * ch;

    const pFns = fnsData.map((d, i) => `${i === 0 ? "M" : "L"}${xOf(d.date).toFixed(1)},${yOf(d.ind).toFixed(1)}`).join(" ");
    const pOdhs = odhsData.map((d, i) => `${i === 0 ? "M" : "L"}${xOf(d.date).toFixed(1)},${yOf(d.ind).toFixed(1)}`).join(" ");

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Oregon SNAP monthly enrollment 2018 to 2026">`;

    const x1 = xOf("2020-04-01"), x2 = xOf("2023-03-01");
    svg += `<rect x="${x1}" y="${padT}" width="${x2 - x1}" height="${ch}" fill="#FFF0E8" opacity="0.7" />`;

    [550000, 625000, 700000, 775000].forEach((v) => {
      const y = yOf(v);
      svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${P.border}" stroke-width="1" />`;
      svg += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="${P.muted}" font-family="ui-monospace,monospace">${Math.round(v / 1e3)}k</text>`;
    });

    [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].forEach((yr) => {
      svg += `<text x="${xOf(`${yr}-01-01`)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="${P.muted}" font-family="system-ui,sans-serif">${yr}</text>`;
    });

    const xMar = xOf("2023-03-01");
    svg += `<line x1="${xMar}" y1="${padT}" x2="${xMar}" y2="${padT + ch}" stroke="${P.apricot}" stroke-width="1.5" stroke-dasharray="4 3" />`;
    svg += `<text x="${xMar - 4}" y="${padT - 8}" text-anchor="end" font-size="9.5" font-weight="700" fill="${P.apricot}" font-family="system-ui,sans-serif">Mar 2023 EA end</text>`;

    svg += `<path d="${pFns}" fill="none" stroke="${P.slateBar}" stroke-width="2.4" />`;
    svg += `<path d="${pOdhs}" fill="none" stroke="${P.apricot}" stroke-width="2.6" />`;

    svg += `<circle cx="${xOf("2023-03-01").toFixed(1)}" cy="${yOf(S1.mar23_ind).toFixed(1)}" r="4.5" fill="${P.apricot}" stroke="#FFF" stroke-width="1.2" data-tip="${esc(`<strong>Mar 2023</strong><br>${fInt(S1.mar23_ind)} recipients (+${fInt(S1.mar23_ind_chg)} vs Feb 2023)`)}" />`;
    svg += `<circle cx="${xOf(S1.peak_date).toFixed(1)}" cy="${yOf(S1.peak_ind).toFixed(1)}" r="4.5" fill="${P.navy}" stroke="#FFF" stroke-width="1.2" data-tip="${esc(`<strong>${S1.peak_lbl} Peak</strong><br>${fInt(S1.peak_ind)} recipients`)}" />`;
    svg += `<text x="${(xOf(S1.peak_date) - 4).toFixed(1)}" y="${(yOf(S1.peak_ind) - 8).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${P.navy}" font-family="ui-monospace,monospace">Peak: ${Math.round(S1.peak_ind / 1e3)}k (${S1.peak_lbl})</text>`;

    svg += `</svg>`;
    mount.innerHTML = svg;
    mount.dataset.exportTitle = "Oregon SNAP Enrollment Kept Rising After March 2023";
    bindTips(mount);
  }

  function renderTab2Snapshot() {
    const el = document.getElementById("v2-snapshot");
    if (!el || el.dataset.built) return;
    el.innerHTML = `
      <div class="fs-snapshot-grid">
        <div class="fs-snap-card">
          <div class="fs-snap-eyebrow">FY 2019 · Pre-Pandemic Avg</div>
          <div class="fs-snap-val">$${S1.fy19_cost_m.toFixed(1)}M/mo</div>
          <div class="fs-snap-row"><span>Avg / Household</span><strong>${fUsdExact(S1.fy19_per_hh)}</strong></div>
          <div class="fs-snap-row"><span>Recipients</span><strong>${fInt(S1.fy19_ind)}</strong></div>
        </div>
        <div class="fs-snap-card is-peak">
          <div class="fs-snap-eyebrow">Feb 2023 · Final EA Month</div>
          <div class="fs-snap-val">$${S1.feb23_cost_m.toFixed(1)}M/mo</div>
          <div class="fs-snap-row"><span>Avg / Household</span><strong>${fUsdExact(S1.feb23_per_hh)}</strong></div>
          <div class="fs-snap-row"><span>Recipients</span><strong>${fInt(S1.feb23_ind)}</strong></div>
        </div>
        <div class="fs-snap-card is-cliff">
          <div class="fs-snap-eyebrow">Mar 2023 · After Expiration</div>
          <div class="fs-snap-val">$${S1.mar23_cost_m.toFixed(1)}M/mo</div>
          <div class="fs-snap-row"><span>Avg / Household</span><strong>${fUsdExact(S1.mar23_per_hh)}</strong></div>
          <div class="fs-snap-row"><span>Recipients</span><strong>${fInt(S1.mar23_ind)}</strong></div>
        </div>
        <div class="fs-snap-card">
          <div class="fs-snap-eyebrow">Nov 2026 · Current ODHS</div>
          <div class="fs-snap-val">${fUsd(SW.snap_ben_sum)}/mo</div>
          <div class="fs-snap-row"><span>Avg / Household</span><strong>${fUsdExact(SW.snap_ben_avg_hh)}</strong></div>
          <div class="fs-snap-row"><span>Recipients</span><strong>${fInt(SW.snap_ind)}</strong></div>
        </div>
      </div>
    `;
    el.dataset.built = "1";
  }

  // ===========================================================================
  // TAB 3: CASELOAD DROP (AUG 2025–NOV 2026)
  // ===========================================================================
  function renderTab3() {
    renderTab3Caseload();
    renderTab3Composition();
    renderTab3Peers();
  }

  function renderTab3Caseload() {
    const subEl = document.getElementById("v3-caseload-sub");
    subEl.textContent = state.s2Metric === "ind"
      ? `Oregon's general SNAP caseload fell by ${fInt(Math.abs(SW.snap_ind_chg_15m))} people (${fSPct(SW.snap_ind_pct_chg_15m)}) across ${S2.counties_down} of 36 counties between August 2025 and November 2026, leaving full statewide enrollment including SSI-SNAP roughly 10% above 2019.`
      : `As enrollment declined, monthly SNAP issuance fell ${fUsd(Math.abs(SW.snap_ben_chg_15m))} per month (${fSPct(SW.snap_ben_pct_chg_15m)}), or ${fUsd(Math.abs(SW.snap_ben_ann_chg_15m))} per year annualized.`;
    const scopeEl = document.getElementById("v3-caseload-scope");
    if (scopeEl) scopeEl.innerHTML = state.s2Metric === "ind" ? SCOPE_RECIP_HTML : SCOPE_DOLLARS_HTML;
    drawStatewideTimeline({ mountId: "v3-chart-caseload", metric: state.s2Metric, highlightMode: "s2" });
  }

  function renderTab3Composition() {
    const mount = document.getElementById("v3-chart-comp");
    const subEl = document.getElementById("v3-comp-sub");
    const tot = SW.snap_ind;
    const segs = [
      { name: "Under 5", n: SW.snap_u5, share: SW.snap_u5_share, color: P.apricot },
      { name: "Ages 5–17", n: SW.snap_5_17, share: SW.snap_5_17_share, color: P.apricotBar },
      { name: "Ages 18–59", n: SW.snap_18_59, share: SW.snap_18_59_share, color: P.slateBar },
      { name: "Age 60+", n: SW.snap_60p, share: SW.snap_60p_share, color: P.navy },
    ];
    subEl.textContent = `${fPct(SW.snap_kids_60p_share)} of recipients are children or adults 60+. In ACS 2020–2024, ${fPct(SW.acs_working_fam_pct)} of SNAP families had at least one working adult.`;

    const W = 520, H = 260, padL = 162, padR = 90, cw = W - padL - padR;
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Oregon statewide SNAP recipient profile">`;

    svg += `<text x="12" y="20" font-size="11.5" font-weight="700" fill="${P.ink}" font-family="system-ui,sans-serif">Age Breakdown (Nov 2026 Snapshot · ${fInt(tot)} total)</text>`;
    let xCur = 12;
    const barW = W - 24;
    segs.forEach((s) => {
      const pct = s.share;
      const w = pct * barW;
      svg += `<rect x="${xCur.toFixed(1)}" y="30" width="${w.toFixed(1)}" height="28" fill="${s.color}" data-tip="${esc(`<strong>${s.name}</strong>: ${fInt(s.n)} people (${fPct(pct)})`)}" />`;
      if (w > 44) {
        svg += `<text x="${(xCur + w / 2).toFixed(1)}" y="48" text-anchor="middle" font-size="10.5" font-weight="700" fill="#FFF" font-family="ui-monospace,monospace">${Math.round(pct * 100)}%</text>`;
      }
      xCur += w;
    });

    let lx = 12;
    segs.forEach((s) => {
      svg += `<rect x="${lx}" y="68" width="10" height="10" rx="2" fill="${s.color}" />`;
      svg += `<text x="${lx + 14}" y="77" font-size="10" fill="${P.muted}" font-family="system-ui,sans-serif">${s.name} (${fInt(s.n)})</text>`;
      lx += 126;
    });

    const bars = [
      { lbl: "Working SNAP Families", sub: "ACS 2020–24 (1+ worker)", val: SW.acs_working_fam_pct, color: P.apricotBar, note: "" },
      { lbl: "People with Disabilities", sub: `ODHS Nov 2026 (${fInt(SW.snap_disabled)})`, val: SW.snap_disabled_share, color: P.navy, note: `15-mo: ${fSPct(SW.snap_dis_pct_chg_15m)}` },
      { lbl: "Unhoused Recipients", sub: `ODHS Nov 2026 (${fInt(SW.snap_homeless)})`, val: SW.snap_homeless_share, color: P.slateBar, note: `15-mo: ${fSPct(SW.snap_hom_pct_chg_15m)}` },
    ];

    bars.forEach((b, i) => {
      const y = 104 + i * 48;
      const bw = Math.max(2, b.val * cw);
      svg += `<text x="${padL - 10}" y="${y + 14}" text-anchor="end" font-size="11.5" font-weight="700" fill="${P.ink}" font-family="system-ui,sans-serif">${esc(b.lbl)}</text>`;
      svg += `<text x="${padL - 10}" y="${y + 28}" text-anchor="end" font-size="9.5" fill="${P.muted}" font-family="system-ui,sans-serif">${esc(b.sub)}</text>`;
      svg += `<rect x="${padL}" y="${y + 6}" width="${bw.toFixed(1)}" height="20" rx="3" fill="${b.color}" fill-opacity="0.9" />`;
      svg += `<text x="${(padL + bw + 6).toFixed(1)}" y="${y + 20}" font-size="10.5" font-weight="700" fill="${P.ink}" font-family="ui-monospace,monospace">${fPct(b.val)}${b.note ? " · " + b.note : ""}</text>`;
    });

    svg += `</svg>`;
    mount.innerHTML = svg;
    mount.dataset.exportTitle = "Who SNAP Serves & Who Exited Most (Oregon Statewide, Nov 2026)";
    bindTips(mount);
  }

  function renderTab3Peers() {
    const mount = document.getElementById("v3-chart-peers");
    const peers = DATA.peer_tiers;

    const rows = peers.map((pt) => ({
      lbl: pt.peer_tier.replace(" (Metropolitan)", " Metro"),
      sub: `${pt.n_counties} counties · ${fPct(pt.snap_kids_pct)} child SNAP`,
      val: pt.snap_annual_pc,
    }));

    const W = 520, padL = 162, padR = 82, padT = 18, rowH = 56;
    const H = padT + rows.length * rowH + 26;
    const cw = W - padL - padR;
    const maxV = Math.max(520, ...rows.map((r) => r.val));

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Annual SNAP dollars per resident by county peer tier">`;
    [0, 150, 300, 450].forEach((t) => {
      const x = padL + (t / maxV) * cw;
      svg += `<line x1="${x}" y1="${padT}" x2="${x}" y2="${H - 22}" stroke="${P.border}" stroke-width="1" />`;
      svg += `<text x="${x}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="${P.muted}" font-family="ui-monospace,monospace">$${t}</text>`;
    });

    rows.forEach((r, i) => {
      const y = padT + i * rowH;
      const bw = Math.max(2, (r.val / maxV) * cw);
      const col = r.lbl === "Micropolitan" ? P.apricotBar : P.slateBar;
      svg += `<text x="${padL - 10}" y="${y + 18}" text-anchor="end" font-size="11.5" font-weight="700" fill="${P.ink}" font-family="system-ui,sans-serif">${esc(r.lbl)}</text>`;
      svg += `<text x="${padL - 10}" y="${y + 32}" text-anchor="end" font-size="9.5" fill="${P.muted}" font-family="system-ui,sans-serif">${esc(r.sub)}</text>`;
      svg += `<rect x="${padL}" y="${y + 10}" width="${bw.toFixed(1)}" height="22" rx="3" fill="${col}" fill-opacity="0.92" />`;
      svg += `<text x="${(padL + bw + 6).toFixed(1)}" y="${y + 25}" font-size="11" font-weight="700" fill="${P.ink}" font-family="ui-monospace,monospace">$${Math.round(r.val)}/res</text>`;
    });
    svg += `</svg>`;
    mount.innerHTML = svg;
    mount.dataset.exportTitle = "Annualized SNAP Dollars per Resident by Peer Tier";

    const cardsEl = document.getElementById("v3-peer-cards");
    cardsEl.innerHTML = peers
      .map((pt) => `
        <div class="fs-peer-card ${pt.peer_tier === "Micropolitan" ? "is-hi" : ""}">
          <div class="fs-peer-name">${esc(pt.peer_tier)}</div>
          <div class="fs-peer-sub">${pt.n_counties} counties · ${fPct(pt.snap_kids_share_state, 0)} of all Oregon children on SNAP</div>
          <div class="fs-peer-row"><span>Child SNAP rate</span><strong>${fPct(pt.snap_kids_pct)}</strong></div>
          <div class="fs-peer-row"><span>All residents on SNAP</span><strong>${fPct(pt.snap_pop_pct)}</strong></div>
          <div class="fs-peer-row"><span>Annual SNAP / resident</span><strong>$${Math.round(pt.snap_annual_pc)}</strong></div>
          <div class="fs-peer-row"><span>15-month caseload shift</span><strong>${fSPct(pt.snap_pct_chg_15m)}</strong></div>
        </div>
      `)
      .join("");
  }

  // ===========================================================================
  // TAB 4: UNIFIED COUNTY DASHBOARD (TILE MAP + PROFILE + SORTABLE TABLE)
  // ===========================================================================
  const MAP_METRICS = {
    kids_pct: {
      title: "Children (0–17) Receiving SNAP (%)",
      sub: "Click any county tile to update the profile, KPIs, and charts.",
      valFn: (c) => c.snap.kids_pct,
      sw: SW.snap_kids_pct,
      fmt: (v) => fPct(v),
      short: (v) => `${(v * 100).toFixed(0)}%`,
      bins: [0, 0.18, 0.23, 0.28, 0.33, 1],
      labels: ["< 18%", "18–23%", "23–28%", "28–33%", "33%+"],
      colors: ["#EDEBE6", "#F2CEB8", "#E7A37E", "#D67747", "#A84517"],
      darkText: [true, true, true, false, false],
    },
    u5_pct: {
      title: "Children Under Age 5 Receiving SNAP (%)",
      sub: "November 2026 ODHS ages 0–4 divided by Census PEP 2025 population.",
      valFn: (c) => c.snap.u5_pct,
      sw: SW.snap_u5_pct,
      fmt: (v) => fPct(v),
      short: (v) => `${(v * 100).toFixed(0)}%`,
      bins: [0, 0.21, 0.26, 0.31, 0.36, 1],
      labels: ["< 21%", "21–26%", "26–31%", "31–36%", "36%+"],
      colors: ["#EDEBE6", "#F2CEB8", "#E7A37E", "#D67747", "#A84517"],
      darkText: [true, true, true, false, false],
    },
    pop_pct: {
      title: "All Residents Receiving SNAP (%)",
      sub: "November 2026 ODHS total recipients divided by total county population.",
      valFn: (c) => c.snap.pop_pct,
      sw: SW.snap_pop_pct,
      fmt: (v) => fPct(v),
      short: (v) => `${(v * 100).toFixed(1)}%`,
      bins: [0, 0.12, 0.15, 0.18, 0.21, 1],
      labels: ["< 12%", "12–15%", "15–18%", "18–21%", "21%+"],
      colors: ["#EDEBE6", "#F2CEB8", "#E7A37E", "#D67747", "#A84517"],
      darkText: [true, true, true, false, false],
    },
    ben_pc: {
      title: "Annualized SNAP Dollars per Resident ($)",
      sub: "November 2026 monthly benefits × 12 divided by county population.",
      valFn: (c) => c.snap.ben_pc,
      sw: SW.snap_annual_pc,
      fmt: (v) => `$${Math.round(v)}/res`,
      short: (v) => `$${Math.round(v)}`,
      bins: [0, 260, 340, 420, 480, 9999],
      labels: ["< $260", "$260–$340", "$340–$420", "$420–$480", "$480+"],
      colors: ["#EDEBE6", "#F2CEB8", "#E7A37E", "#D67747", "#A84517"],
      darkText: [true, true, true, false, false],
    },
    drop_15m: {
      title: "15-Month SNAP Caseload Shift (Aug 2025 → Nov 2026)",
      sub: "Darker shades show steeper county caseload declines.",
      valFn: (c) => c.snap.ind_pct_15m,
      sw: SW.snap_ind_pct_chg_15m,
      fmt: (v) => fSPct(v),
      short: (v) => `${(v * 100).toFixed(0)}%`,
      bins: [-1, -0.175, -0.155, -0.135, -0.11, 1],
      labels: ["< -17.5%", "-17.5% to -15.5%", "-15.5% to -13.5%", "-13.5% to -11%", "Mild / +"],
      colors: ["#A84517", "#D67747", "#E7A37E", "#F2CEB8", "#EDEBE6"],
      darkText: [false, false, true, true, true],
    },
  };

  function binStyle(cfg, val) {
    for (let i = 0; i < cfg.bins.length - 1; i++) {
      if (val >= cfg.bins[i] && val < cfg.bins[i + 1]) {
        return {
          fill: cfg.colors[i],
          txt: cfg.darkText[i] ? P.ink : "#FFFFFF",
          sub: cfg.darkText[i] ? P.muted : "#FFF7F2",
        };
      }
    }
    const last = cfg.colors.length - 1;
    return { fill: cfg.colors[last], txt: cfg.darkText[last] ? P.ink : "#FFFFFF", sub: "#FFF7F2" };
  }

  function renderContextPills() {
    if (state.county === "Statewide") {
      contextPills.innerHTML = `
        <span class="fs-pill">36 Counties</span>
        <span class="fs-pill">Youth 0–17: ${fInt(SW.pop_0_17)}</span>
        <span class="fs-pill accent">SNAP: ${fUsd(SW.snap_ben_annual)}/yr</span>
      `;
      return;
    }
    const c = BY_NAME[state.county];
    const wave = c.wave1_flag ? "Work rules: Oct 2025 (Wave 1)" : "Work rules: Jan 2026 (Wave 2)";
    contextPills.innerHTML = `
      <span class="fs-pill">${esc(c.region)}</span>
      <span class="fs-pill">${esc(c.peer_tier)}</span>
      <span class="fs-pill">Youth 0–17: ${fInt(c.pop.u18)}</span>
      ${c.small_flag ? `<span class="fs-pill">Small-population county</span>` : ""}
      <span class="fs-pill accent">${wave}</span>
    `;
  }

  function renderTab4() {
    renderContextPills();
    renderTab4Map();
    renderTab4Profile();
    renderTab4Table();
  }

  function renderTab4Map() {
    const cfg = MAP_METRICS[state.mapMetric];
    document.getElementById("v4-map-title").textContent = cfg.title;
    document.getElementById("v4-map-sub").textContent = cfg.sub;

    const tileW = 74, tileH = 52, gap = 5, padX = 10, padY = 10;
    const W = padX * 2 + 8 * tileW + 7 * gap;
    const H = padY * 2 + 6 * tileH + 5 * gap;

    let tiles = "";
    COUNTIES.forEach((c) => {
      const gx = padX + (c.tile.x - 1) * (tileW + gap);
      const gy = padY + (6 - c.tile.y) * (tileH + gap);
      const v = cfg.valFn(c);
      const st = binStyle(cfg, v);
      const tip = `<strong>${esc(c.name)} County</strong> (${esc(c.peer_tier)})<br>` +
        `${esc(cfg.title)}: <strong>${cfg.fmt(v)}</strong>` +
        `<br><span style="color:#CBD5E1;font-size:0.72rem;">Click to select ${esc(c.name)} County</span>`;

      tiles += `
        <g class="fs-tile-g ${c.name === state.county ? "is-active" : ""}" tabindex="0" role="button"
           data-county-jump="${esc(c.name)}" data-tip="${esc(tip)}" aria-label="${esc(c.name)} County: ${cfg.fmt(v)}">
          <rect x="${gx}" y="${gy}" width="${tileW}" height="${tileH}" rx="5" fill="${st.fill}" stroke="#FFFFFF" stroke-width="1.5" />
          <text x="${gx + tileW / 2}" y="${gy + 21}" text-anchor="middle" font-size="12" font-weight="700" fill="${st.txt}" font-family="system-ui,sans-serif">${esc(c.abbr)}</text>
          <text x="${gx + tileW / 2}" y="${gy + 39}" text-anchor="middle" font-size="10.5" font-weight="600" fill="${st.sub}" font-family="ui-monospace,monospace">${cfg.short(v)}</text>
        </g>
      `;
    });

    const mapMount = document.getElementById("v4-tile-map");
    mapMount.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Oregon 36-county tile map: ${esc(cfg.title)}">${tiles}</svg>`;
    mapMount.dataset.exportTitle = `Oregon 36-County Map — ${cfg.title}`;
    mapMount.querySelectorAll("[data-county-jump]").forEach((g) => {
      const go = () => selectCountyInPlace(g.getAttribute("data-county-jump"), false);
      g.addEventListener("click", go);
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); }
      });
    });
    bindTips(mapMount);

    document.getElementById("v4-map-legend").innerHTML = cfg.labels
      .map((lbl, i) => `<span class="fs-leg-item"><span class="fs-leg-swatch" style="background:${cfg.colors[i]};border:1px solid ${P.border};"></span>${esc(lbl)}</span>`)
      .join("") + `<span class="fs-leg-item" style="margin-left:auto;">OR avg: <strong>${cfg.fmt(cfg.sw)}</strong></span>`;
  }

  function renderTab4Profile() {
    const isSw = state.county === "Statewide";
    const c = isSw ? null : BY_NAME[state.county];

    const storyEl = document.getElementById("v4-story");
    if (isSw) {
      storyEl.innerHTML =
        `<strong>Oregon Statewide:</strong> In November 2026, <span class="fs-hi">${fPct(SW.snap_kids_pct)} of Oregon children under 18</span>, or ${fInt(SW.snap_kids)} youth, received SNAP as general caseload enrollment fell <span class="fs-hi">${fPct(Math.abs(SW.snap_ind_pct_chg_15m))}</span> over 15 months. Benefits continue to bring <strong>${fUsd(SW.snap_ben_annual)} per year</strong>, or ${fUsd(SW.snap_annual_pc)} per resident, into local grocery stores, and ${fPct(SW.acs_working_fam_pct)} of SNAP families include at least one working adult.`;
    } else {
      const shiftVerb = c.snap.ind_pct_15m < 0 ? "fell" : "rose";
      storyEl.innerHTML =
        `<strong>${esc(c.name)} County</strong> ranks ${fOrd(c.ranks.kids_snap)} among Oregon's 36 counties in child SNAP participation. In November 2026, <span class="fs-hi">${fPct(c.snap.kids_pct)} of children under 18</span>, or ${fInt(c.snap.kids)} youth, received SNAP, compared with ${fPct(SW.snap_kids_pct)} statewide. Total enrollment ${shiftVerb} <span class="fs-hi">${fPct(Math.abs(c.snap.ind_pct_15m))}</span> over 15 months, while remaining benefits bring <strong>${fUsd(c.snap.ben_annual)} per year</strong>, or ${fUsd(c.snap.ben_pc)} per resident, into local grocery stores.`;
    }

    const kpiEl = document.getElementById("v4-kpis");
    if (isSw) {
      kpiEl.innerHTML = `
        <div class="fs-kpi is-focal">
          <div>
            <div class="fs-kpi-eyebrow">1 · Children on SNAP (0–17)</div>
            <div class="fs-kpi-val">${fPct(SW.snap_kids_pct)}</div>
            <div class="fs-kpi-sub"><strong>${fInt(SW.snap_kids)}</strong> children (Nov 2026)</div>
          </div>
          <div class="fs-kpi-note">Under 5: <strong>${fPct(SW.snap_u5_pct)}</strong> · 5–17: <strong>${fPct(SW.snap_5_17_pct)}</strong></div>
        </div>
        <div class="fs-kpi">
          <div>
            <div class="fs-kpi-eyebrow">2 · All Residents</div>
            <div class="fs-kpi-val">${fPct(SW.snap_pop_pct)}</div>
            <div class="fs-kpi-sub"><strong>${fInt(SW.snap_ind)}</strong> people (${fInt(SW.snap_hh)} HH)</div>
          </div>
          <div class="fs-kpi-note">Children or 60+: <strong>${fPct(SW.snap_kids_60p_share)}</strong> of caseload</div>
        </div>
        <div class="fs-kpi">
          <div>
            <div class="fs-kpi-eyebrow">3 · 15-Month Shift</div>
            <div class="fs-kpi-val">${fSPct(SW.snap_ind_pct_chg_15m)}</div>
            <div class="fs-kpi-sub"><strong>${fInt(SW.snap_ind_chg_15m)}</strong> people (Aug '25–Nov '26)</div>
          </div>
          <div class="fs-kpi-note">HH: <strong>${fSPct(SW.snap_hh_pct_chg_15m)}</strong> · Unhoused: <strong>${fSPct(SW.snap_hom_pct_chg_15m)}</strong></div>
        </div>
        <div class="fs-kpi">
          <div>
            <div class="fs-kpi-eyebrow">4 · Local Grocery Dollars</div>
            <div class="fs-kpi-val">${fUsd(SW.snap_ben_sum)}/mo</div>
            <div class="fs-kpi-sub"><strong>${fUsd(SW.snap_ben_annual)}/yr</strong> (${fUsd(SW.snap_annual_pc)}/res)</div>
          </div>
          <div class="fs-kpi-note">${fUsdExact(SW.snap_ben_avg_hh)} avg/HH · 15-mo $: <strong>${fSPct(SW.snap_ben_pct_chg_15m)}</strong></div>
        </div>
      `;
    } else {
      const unhousedNote = c.snap.homeless_small_flag
        ? `Unhoused: <strong>${fInt(c.snap.homeless_aug25)} → ${fInt(c.snap.homeless)}</strong> (small count)`
        : `Unhoused: <strong>${fSPct(c.snap.hom_pct_15m)}</strong>`;
      kpiEl.innerHTML = `
        <div class="fs-kpi is-focal">
          <div>
            <div class="fs-kpi-eyebrow">1 · Children on SNAP (0–17)</div>
            <div class="fs-kpi-val">${fPct(c.snap.kids_pct)}</div>
            <div class="fs-kpi-sub"><strong>${fInt(c.snap.kids)}</strong> children · #${c.ranks.kids_snap} of 36</div>
          </div>
          <div class="fs-kpi-note">Under 5: <strong>${fPct(c.snap.u5_pct)}</strong> · 5–17: <strong>${fPct(c.snap.a5_17_pct)}</strong></div>
        </div>
        <div class="fs-kpi">
          <div>
            <div class="fs-kpi-eyebrow">2 · All Residents</div>
            <div class="fs-kpi-val">${fPct(c.snap.pop_pct)}</div>
            <div class="fs-kpi-sub"><strong>${fInt(c.snap.ind)}</strong> people · #${c.ranks.pop_snap} of 36</div>
          </div>
          <div class="fs-kpi-note">Children or 60+: <strong>${fPct(c.snap.kids_60p_share)}</strong> of caseload</div>
        </div>
        <div class="fs-kpi">
          <div>
            <div class="fs-kpi-eyebrow">3 · 15-Month Shift</div>
            <div class="fs-kpi-val">${fSPct(c.snap.ind_pct_15m)}</div>
            <div class="fs-kpi-sub"><strong>${fInt(c.snap.ind_chg_15m)}</strong> people · #${c.ranks.drop_15m} steepest</div>
          </div>
          <div class="fs-kpi-note">HH: <strong>${fSPct(c.snap.hh_pct_15m)}</strong> · ${unhousedNote}</div>
        </div>
        <div class="fs-kpi">
          <div>
            <div class="fs-kpi-eyebrow">4 · Local Grocery Dollars</div>
            <div class="fs-kpi-val">${fUsd(c.snap.ben_sum)}/mo</div>
            <div class="fs-kpi-sub"><strong>${fUsd(c.snap.ben_annual)}/yr</strong> (${fUsd(c.snap.ben_pc)}/res; #${c.ranks.ben_pc})</div>
          </div>
          <div class="fs-kpi-note">${fUsdExact(c.snap.ben_avg_hh)} avg/HH · 15-mo $: <strong>${fSPct(c.snap.ben_pct_15m)}</strong></div>
        </div>
      `;
    }

    renderTab4Benchmark(c);
    renderTab4Trend(c);
  }

  function renderTab4Benchmark(c) {
    const mount = document.getElementById("v4-chart-bench");
    const titleEl = document.getElementById("v4-bench-title");
    const subEl = document.getElementById("v4-bench-sub");
    const focalName = c ? `${c.name} County` : "Oregon Statewide";
    titleEl.textContent = c
      ? `SNAP Participation by Age Group: ${c.name} County vs. Oregon`
      : "Oregon Statewide SNAP Participation by Age Group";
    subEl.textContent = c
      ? `Comparing ${c.name} County (apricot) against Oregon statewide averages (slate) using ODHS Nov 2026 / Census PEP 2025.`
      : "Share of Oregon residents receiving SNAP in each age group (ODHS Nov 2026 divided by Census PEP 2025).";

    const rows = [
      { label: "Under Age 5", sub: c ? `${fInt(c.snap.u5)} of ${fInt(c.pop.u5)}` : `${fInt(SW.snap_u5)} of ${fInt(SW.pop_0_4)}`, val: c ? c.snap.u5_pct : SW.snap_u5_pct, sw: SW.snap_u5_pct },
      { label: "Ages 5–17", sub: c ? `${fInt(c.snap.a5_17)} of ${fInt(c.pop.a5_17)}` : `${fInt(SW.snap_5_17)} of ${fInt(SW.pop_5_17)}`, val: c ? c.snap.a5_17_pct : SW.snap_5_17_pct, sw: SW.snap_5_17_pct },
      { label: "Adults 18–59", sub: c ? `${fInt(c.snap.a18_59)} of ${fInt(c.pop.a18_59)}` : `${fInt(SW.snap_18_59)} of ${fInt(SW.pop_18_59)}`, val: c ? c.snap.a18_59_pct : SW.snap_18_59_pct, sw: SW.snap_18_59_pct },
      { label: "Adults 60+", sub: c ? `${fInt(c.snap.a60p)} of ${fInt(c.pop.a60p)}` : `${fInt(SW.snap_60p)} of ${fInt(SW.pop_60p)}`, val: c ? c.snap.a60p_pct : SW.snap_60p_pct, sw: SW.snap_60p_pct },
      { label: "All Residents", sub: c ? `${fInt(c.snap.ind)} of ${fInt(c.pop.total)}` : `${fInt(SW.snap_ind)} of ${fInt(SW.pop_total)}`, val: c ? c.snap.pop_pct : SW.snap_pop_pct, sw: SW.snap_pop_pct },
    ];

    const W = 540, padL = 155, padR = 58, padT = 18, rowH = 54;
    const H = padT + rows.length * rowH + 28;
    const chartW = W - padL - padR;

    const rawMax = Math.max(0.38, ...rows.map((r) => Math.max(r.val || 0, r.sw || 0)));
    const xMax = Math.max(0.4, Math.ceil((rawMax * 1.12) / 0.1) * 0.1);
    const nTicks = Math.round(xMax / 0.1);
    const gridTicks = Array.from({ length: nTicks + 1 }, (_, i) => i * 0.1);

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="SNAP participation rates by age group for ${esc(focalName)}">`;

    gridTicks.forEach((t) => {
      const x = padL + (t / xMax) * chartW;
      svg += `<line x1="${x}" y1="${padT}" x2="${x}" y2="${H - 22}" stroke="${P.border}" stroke-width="1" />`;
      svg += `<text x="${x}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="${P.muted}" font-family="system-ui,sans-serif">${Math.round(t * 100)}%</text>`;
    });

    rows.forEach((r, i) => {
      const y0 = padT + i * rowH;
      const barH = c ? 14 : 22;
      const valW = Math.max(2, ((r.val || 0) / xMax) * chartW);
      const swW = Math.max(2, ((r.sw || 0) / xMax) * chartW);
      const isTotal = r.label === "All Residents";

      if (isTotal) {
        svg += `<line x1="12" y1="${y0 - 2}" x2="${W - 12}" y2="${y0 - 2}" stroke="${P.border}" stroke-width="1" stroke-dasharray="3 3" />`;
      }

      svg += `<text x="${padL - 10}" y="${y0 + 18}" text-anchor="end" font-size="11.5" font-weight="700" fill="${P.ink}" font-family="system-ui,sans-serif">${esc(r.label)}</text>`;
      svg += `<text x="${padL - 10}" y="${y0 + 32}" text-anchor="end" font-size="9.5" fill="${P.muted}" font-family="system-ui,sans-serif">${esc(r.sub)}</text>`;

      const tip = `<strong>${esc(r.label)} on SNAP</strong><br>${esc(focalName)}: <strong>${fPct(r.val)}</strong> (${esc(r.sub)})` +
        (c ? `<br>Oregon Statewide: <strong>${fPct(r.sw)}</strong>` : "");

      svg += `<g data-tip="${esc(tip)}">`;
      if (c) {
        svg += `<rect x="${padL}" y="${y0 + 6}" width="${valW.toFixed(1)}" height="${barH}" rx="3" fill="${isTotal ? P.navy : P.apricotBar}" fill-opacity="0.92" />`;
        svg += `<text x="${(padL + valW + 6).toFixed(1)}" y="${y0 + 17}" font-size="11" font-weight="700" fill="${isTotal ? P.navy : P.apricot}" font-family="ui-monospace,monospace">${fPct(r.val)}</text>`;
        svg += `<rect x="${padL}" y="${y0 + 23}" width="${swW.toFixed(1)}" height="${barH}" rx="3" fill="${P.slateBar}" fill-opacity="0.88" />`;
        svg += `<text x="${(padL + swW + 6).toFixed(1)}" y="${y0 + 34}" font-size="10.5" font-weight="600" fill="${P.slate}" font-family="ui-monospace,monospace">${fPct(r.sw)}</text>`;
      } else {
        svg += `<rect x="${padL}" y="${y0 + 11}" width="${valW.toFixed(1)}" height="${barH}" rx="3" fill="${isTotal ? P.navy : P.apricotBar}" fill-opacity="0.92" />`;
        svg += `<text x="${(padL + valW + 6).toFixed(1)}" y="${y0 + 26}" font-size="11.5" font-weight="700" fill="${isTotal ? P.navy : P.apricot}" font-family="ui-monospace,monospace">${fPct(r.val)}</text>`;
      }
      svg += `</g>`;
    });

    svg += `</svg>`;
    mount.innerHTML = svg;
    mount.dataset.exportTitle = titleEl.textContent;
    bindTips(mount);
  }

  function renderTab4Trend(c) {
    const mount = document.getElementById("v4-chart-trend");
    const titleEl = document.getElementById("v4-trend-title");
    const subEl = document.getElementById("v4-trend-sub");
    const focalName = c ? `${c.name} County` : "Oregon Statewide";
    titleEl.textContent = c
      ? `${c.name} County SNAP Recipients (2019–2026)`
      : "Oregon Statewide SNAP Recipients (2019–2026)";
    subEl.textContent = c
      ? "Annual July counts from Census SAIPE (2019–2024) and monthly ODHS general caseload (Aug 2025–Nov 2026)."
      : "Monthly USDA FNS totals (Mar 2019–Sep 2026) and ODHS general caseload (Aug 2025–Nov 2026).";

    const W = 540, H = 298, padL = 56, padR = 24, padT = 26, padB = 34;
    const cw = W - padL - padR, ch = H - padT - padB;
    const toTime = (s) => new Date(s + "T00:00:00Z").getTime();
    const tMin = toTime("2019-01-01");
    const tMax = toTime("2027-01-01");
    const xOf = (dt) => padL + ((toTime(dt) - tMin) / (tMax - tMin)) * cw;

    let s1 = [], s2 = [];
    if (c) {
      const cs = DATA.county_series[c.fips];
      s1 = cs.saipe.map((d) => ({ dt: d.dt, lbl: `Jul ${d.yr}`, val: d.ind, src: "Census SAIPE (incl. SSI-SNAP)" }));
      s2 = cs.odhs.map((d) => ({ dt: d.dt, lbl: d.lbl, val: d.ind, src: "Oregon ODHS general caseload" }));
    } else {
      s1 = DATA.fns_monthly
        .filter((d) => d.ym >= 201903)
        .map((d) => ({ dt: d.date, lbl: d.lbl, val: d.ind, src: "USDA FNS (incl. SSI-SNAP)" }));
      s2 = DATA.odhs_sw.map((d) => ({ dt: d.date, lbl: d.lbl, val: d.ind, src: "Oregon ODHS general caseload" }));
    }

    const allVals = s1.concat(s2).map((d) => d.val);
    const vMin = Math.max(0, Math.min(...allVals) * 0.85);
    const vMax = Math.max(...allVals) * 1.1;
    const yOf = (v) => padT + ch - ((v - vMin) / (vMax - vMin)) * ch;

    const pathOf = (arr) =>
      arr.map((d, idx) => `${idx === 0 ? "M" : "L"}${xOf(d.dt).toFixed(1)},${yOf(d.val).toFixed(1)}`).join(" ");

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="SNAP recipient trend 2019 to 2026 for ${esc(focalName)}">`;

    for (let i = 0; i <= 4; i++) {
      const v = vMin + (i / 4) * (vMax - vMin);
      const y = yOf(v);
      svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${P.border}" stroke-width="1" />`;
      const lbl = v >= 1e5 ? `${Math.round(v / 1e3)}k` : v >= 1e4 ? `${(v / 1e3).toFixed(1)}k` : fInt(v);
      svg += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="${P.muted}" font-family="ui-monospace,monospace">${lbl}</text>`;
    }

    [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].forEach((yr) => {
      svg += `<text x="${xOf(`${yr}-01-01`)}" y="${H - 10}" text-anchor="middle" font-size="10.5" fill="${P.muted}" font-family="system-ui,sans-serif">${yr}</text>`;
    });

    const xMar23 = xOf("2023-03-01");
    const xOct25 = xOf("2025-10-01");
    svg += `<line x1="${xMar23}" y1="${padT}" x2="${xMar23}" y2="${padT + ch}" stroke="${P.navy}" stroke-width="1" stroke-dasharray="4 3" opacity="0.55" />`;
    svg += `<text x="${xMar23 - 4}" y="${padT - 8}" text-anchor="end" font-size="9.5" font-weight="700" fill="${P.navy}" font-family="system-ui,sans-serif">Mar 2023 Benefit Drop</text>`;
    svg += `<line x1="${xOct25}" y1="${padT}" x2="${xOct25}" y2="${padT + ch}" stroke="${P.apricot}" stroke-width="1.1" stroke-dasharray="2 3" opacity="0.8" />`;
    svg += `<text x="${xOct25 - 4}" y="${padT + 12}" text-anchor="end" font-size="9.5" font-weight="700" fill="${P.apricot}" font-family="system-ui,sans-serif">Oct 2025+ rules</text>`;

    svg += `<path d="${pathOf(s1)}" fill="none" stroke="${P.slateBar}" stroke-width="2.2" ${c ? 'stroke-dasharray="5 3"' : ""} />`;
    if (c) {
      s1.forEach((d) => {
        svg += `<circle cx="${xOf(d.dt).toFixed(1)}" cy="${yOf(d.val).toFixed(1)}" r="4" fill="${P.slateBar}" stroke="#FFF" stroke-width="1.2" data-tip="${esc(`<strong>${d.lbl}</strong> (${d.src})<br>${fInt(d.val)} recipients`)}" />`;
      });
    }

    svg += `<path d="${pathOf(s2)}" fill="none" stroke="${P.apricot}" stroke-width="2.8" />`;
    s2.forEach((d, idx) => {
      if (idx === 0 || idx === s2.length - 1 || idx % 3 === 0) {
        svg += `<circle cx="${xOf(d.dt).toFixed(1)}" cy="${yOf(d.val).toFixed(1)}" r="${idx === s2.length - 1 ? 4.5 : 3}" fill="${P.apricot}" stroke="#FFF" stroke-width="1.2" data-tip="${esc(`<strong>${d.lbl}</strong> (${d.src})<br>${fInt(d.val)} recipients`)}" />`;
      }
    });

    const last = s2[s2.length - 1];
    svg += `<text x="${xOf(last.dt) - 6}" y="${Math.min(padT + ch - 6, yOf(last.val) + 16)}" text-anchor="end" font-size="10.5" font-weight="700" fill="${P.apricot}" font-family="ui-monospace,monospace">${fInt(last.val)}</text>`;

    svg += `</svg>`;
    mount.innerHTML = svg;
    mount.dataset.exportTitle = titleEl.textContent;
    bindTips(mount);
  }

  function renderTab4Table() {
    const bodyEl = document.getElementById("v4-table-body");
    let rows = COUNTIES.filter((c) => {
      if (state.tierFilter !== "all" && c.peer_tier !== state.tierFilter) return false;
      if (state.searchText) {
        const hay = `${c.name} ${c.region} ${c.peer_tier}`.toLowerCase();
        if (!hay.includes(state.searchText)) return false;
      }
      return true;
    });

    const getVal = (c, col) => {
      switch (col) {
        case "name": return c.name;
        case "peer": return c.peer_tier;
        case "kids_pct": return c.snap.kids_pct;
        case "kids_n": return c.snap.kids;
        case "u5_pct": return c.snap.u5_pct;
        case "pop_pct": return c.snap.pop_pct;
        case "drop_15m": return c.snap.ind_pct_15m;
        case "ben_pc": return c.snap.ben_pc;
        case "avg_hh": return c.snap.ben_avg_hh;
        case "work": return c.acs.working_fam_pct;
        default: return c.snap.kids_pct;
      }
    };

    rows.sort((a, b) => {
      const va = getVal(a, state.sortCol);
      const vb = getVal(b, state.sortCol);
      if (typeof va === "string") return state.sortAsc ? va.localeCompare(vb) : vb.localeCompare(va);
      return state.sortAsc ? va - vb : vb - va;
    });

    bodyEl.innerHTML = rows
      .map((c) => {
        const workCell = c.acs.working_fam_high_moe
          ? `<td class="num" tabindex="0" data-tip="${esc(`<strong>${c.name} County (ACS 2020–2024)</strong><br>Working SNAP families: ${fPct(c.acs.working_fam_pct, 1)} ± ${fPct(c.acs.working_fam_moe, 1)}<br>Wide margin of error due to small county sample.`)}">${fPct(c.acs.working_fam_pct, 0)}<sup class="fs-moe-mark">†</sup></td>`
          : `<td class="num">${fPct(c.acs.working_fam_pct, 0)}</td>`;
        return `
        <tr class="${c.name === state.county ? "is-selected" : ""}">
          <td><button type="button" class="fs-link-btn" data-county-jump="${esc(c.name)}">${esc(c.name)}</button></td>
          <td>${esc(c.peer_tier.replace(" (Metropolitan)", ""))}</td>
          <td class="num"><strong>${fPct(c.snap.kids_pct)}</strong></td>
          <td class="num">${fInt(c.snap.kids)}</td>
          <td class="num">${fPct(c.snap.u5_pct)}</td>
          <td class="num">${fPct(c.snap.pop_pct)}</td>
          <td class="num">${fSPct(c.snap.ind_pct_15m)}</td>
          <td class="num">$${Math.round(c.snap.ben_pc)}</td>
          <td class="num">${fUsdExact(c.snap.ben_avg_hh)}</td>
          ${workCell}
        </tr>
      `;
      })
      .join("");

    bodyEl.querySelectorAll("[data-county-jump]").forEach((btn) => {
      btn.addEventListener("click", () => selectCountyInPlace(btn.getAttribute("data-county-jump"), true));
    });
    bindTips(bodyEl);

    document.querySelectorAll("#v4-table th.sortable").forEach((th) => {
      const col = th.getAttribute("data-sort");
      const base = th.getAttribute("data-label");
      th.textContent = col === state.sortCol ? `${base} ${state.sortAsc ? "▲" : "▼"}` : base;
    });
  }

  function initTableSort() {
    document.querySelectorAll("#v4-table th.sortable").forEach((th) => {
      th.setAttribute("data-label", th.textContent.trim());
      th.addEventListener("click", () => {
        const col = th.getAttribute("data-sort");
        if (state.sortCol === col) state.sortAsc = !state.sortAsc;
        else {
          state.sortCol = col;
          state.sortAsc = col === "name" || col === "peer" || col === "drop_15m";
        }
        renderTab4Table();
      });
    });
  }

  function renderAll() {
    renderTab1Timeline();
    renderTab2();
    renderTab3();
    renderTab4();
  }

  initControls();
  initTableSort();
  renderAll();
})();
