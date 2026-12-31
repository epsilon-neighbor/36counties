// -----------------------------------------------------------------------------
// dashboard.js — Kindergarten Immunization County Explorer
// Thin display layer over R-computed ki_bundle.js (window.KI_DATA).
// -----------------------------------------------------------------------------
(function () {
  // Tab switching (synced with assets/deep-link.js via [data-tab] & URL hash)
  const tabBtns = document.querySelectorAll(".ki-tab-btn");
  const tabPanels = document.querySelectorAll(".ki-tab-panel");
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-tab");
      tabBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", active ? "true" : "false");
      });
      tabPanels.forEach((p) => {
        p.classList.toggle("active", p.id === `panel-${target}`);
      });
    });
  });

  // Propagate report chart card titles to nested ggiraph containers for clean PNG filenames
  document.querySelectorAll(".ki-chart-card[data-export-title]").forEach((card) => {
    const title = card.getAttribute("data-export-title");
    const wrap = card.querySelector(".girafe_container_std");
    if (title && wrap) {
      wrap.dataset.exportTitle = title;
    }
  });

  const DATA = window.KI_DATA;
  if (!DATA) return;

  const rootStyle = window.getComputedStyle(document.documentElement);
  const cssToken = (name, fallback) => rootStyle.getPropertyValue(name).trim() || fallback;
  const PAL = {
    ink: cssToken("--c-ink", "#18181B"),
    muted: cssToken("--c-ink-muted", "#52525B"),
    border: cssToken("--c-border", "#E4E1DA"),
    slate: cssToken("--c-slate", "#475569"),
    slateBar: cssToken("--c-slate-bar", "#94A3B8"),
    apricotBar: cssToken("--c-apricot-bar", "#E2875E"),
    apricotText: cssToken("--c-apricot", "#C05621"),
    context: cssToken("--c-context", "#D4D4D8")
  };

  const countySel = document.getElementById("ki-county-select");
  const yearSel = document.getElementById("ki-year-select");
  const contextPill = document.getElementById("ki-context-pill");
  const kpiWrap = document.getElementById("ki-kpis");
  const calloutEl = document.getElementById("ki-callout");
  const vaxChartEl = document.getElementById("ki-vaccine-chart");
  const vaxTitleEl = document.getElementById("ki-vax-title");
  const vaxSubEl = document.getElementById("ki-vax-sub");
  const trendChartEl = document.getElementById("ki-trend-chart");
  const trendSubEl = document.getElementById("ki-trend-sub");
  const vaxTableWrapEl = document.getElementById("ki-vax-table-wrap");
  const vaxTableTitleEl = document.getElementById("ki-vax-table-title");
  const vaxTableSubEl = document.getElementById("ki-vax-table-sub");
  const vaxBodyEl = document.getElementById("ki-vax-body");
  const trendTableWrapEl = document.getElementById("ki-trend-table-wrap");
  const trendTableTitleEl = document.getElementById("ki-trend-table-title");
  const trendTableSubEl = document.getElementById("ki-trend-table-sub");
  const trendBodyEl = document.getElementById("ki-trend-body");

  const fmtInt = (v) => (v === null || v === undefined ? "—" : Math.round(v).toLocaleString("en-US"));
  const fmtPct = (v) => (v === null || v === undefined ? "Suppressed" : (Number(v) * 100).toFixed(1) + "%");
  const fmtPctBorder = (v) => {
    if (v === null || v === undefined) return "Suppressed";
    const num = Number(v);
    const nearCut = Math.abs(num - 0.95) < 0.0005 || Math.abs(num - 0.85) < 0.0005;
    return (num * 100).toFixed(nearCut ? 2 : 1) + "%";
  };
  const fmtPts = (v) => {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    const num = Number(v);
    const sign = num >= 0 ? "+" : "";
    const digits = Math.abs(num) > 1e-6 && Math.abs(num) < 0.05 ? 2 : 1;
    return `${sign}${num.toFixed(digits)} pts`;
  };
  const fmtPctPoints = (v) => {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    const num = Number(v);
    const sign = num >= 0 ? "+" : "";
    const digits = Math.abs(num) > 1e-6 && Math.abs(num) < 0.05 ? 2 : 1;
    return `${sign}${num.toFixed(digits)} percentage points`;
  };
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  function initControls() {
    const optSw = document.createElement("option");
    optSw.value = "Statewide";
    optSw.textContent = "Oregon Statewide (All 36 Counties)";
    countySel.appendChild(optSw);

    DATA.county_list.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.county_name;
      const suffix = c.is_combined_lpha
        ? " (NCPHD)"
        : c.small_cohort_flag
        ? " (<50 students)"
        : "";
      opt.textContent = `${c.county_name} County${suffix}`;
      countySel.appendChild(opt);
    });

    const yearsDesc = [...DATA.years].reverse();
    yearsDesc.forEach((yr) => {
      const opt = document.createElement("option");
      opt.value = yr;
      opt.textContent = yr;
      yearSel.appendChild(opt);
    });

    const params = new URLSearchParams(window.location.search);
    const qCounty = params.get("county");
    const qYear = params.get("year");

    const hasValidCounty = Boolean(
      qCounty && (qCounty === "Statewide" || DATA.county_list.some((c) => c.county_name === qCounty))
    );
    if (hasValidCounty) {
      countySel.value = qCounty;
      if (!window.location.hash) {
        const dashBtn = document.querySelector('.ki-tab-btn[data-tab="dashboard"]');
        if (dashBtn && !dashBtn.classList.contains("active")) {
          dashBtn.click();
        }
      }
    } else {
      countySel.value = "Multnomah";
    }

    if (qYear && DATA.years.includes(qYear)) {
      yearSel.value = qYear;
    } else {
      yearSel.value = DATA.years[DATA.years.length - 1];
    }
  }

  function syncUrl() {
    const params = new URLSearchParams(window.location.search);
    params.set("county", countySel.value);
    params.set("year", yearSel.value);
    const nextUrl = window.location.pathname + "?" + params.toString() + window.location.hash;
    window.history.replaceState({}, "", nextUrl);
  }

  function getSelection() {
    const countyName = countySel.value;
    const schoolYear = yearSel.value;
    const isStatewide = countyName === "Statewide";

    const c26 = isStatewide ? null : DATA.counties_2026.find((c) => c.county_name === countyName);
    const swYr = DATA.statewide_annual.find((a) => a.school_year === schoolYear);
    const series = isStatewide
      ? DATA.statewide_annual
      : DATA.county_annual
          .filter((a) => a.county_name === countyName)
          .sort((a, b) => a.school_year_end - b.school_year_end);
    const yrRow = series.find((a) => a.school_year === schoolYear);

    return { countyName, schoolYear, isStatewide, c26, swYr, series, yrRow };
  }

  function renderKPIs(sel) {
    const { countyName, schoolYear, isStatewide, c26, swYr, series, yrRow } = sel;
    const sw26 = DATA.statewide_2026;

    contextPill.innerHTML = isStatewide
      ? `<strong>Oregon Statewide</strong> · 2025-26 Enrollment: ${fmtInt(sw26.enrollment_2026)} across ${fmtInt(sw26.n_sites_2026)} sites`
      : `<strong>${esc(c26.county_name)} County</strong> (FIPS ${c26.fips}) · ${esc(c26.county_tier)} · ${
          c26.is_combined_lpha ? "Combined NCPHD Cohort" : "2025-26 Cohort"
        }: ${fmtInt(c26.enrollment_2026)} (${fmtInt(c26.n_sites_2026)} sites)`;

    const suppressed = yrRow && yrRow.suppressed_flag;
    const nmeDiff = suppressed ? null : (yrRow.nme_any_pct - swYr.nme_any_pct) * 100;
    const nmeMatchesDisp =
      !suppressed &&
      Math.round(yrRow.nme_any_pct * 1000) === Math.round(swYr.nme_any_pct * 1000);
    const mmrGap95 = suppressed ? null : (yrRow.mmr2_pct - 0.95) * 100;
    const mmrGap95Str =
      mmrGap95 === null
        ? ""
        : Math.abs(mmrGap95) > 1e-6 && Math.abs(mmrGap95) < 0.05
        ? Math.abs(mmrGap95).toFixed(2)
        : Math.abs(mmrGap95).toFixed(1);

    const cards = [
      {
        focal: true,
        label: `Any Non-Medical Exemption · ${schoolYear}`,
        val: suppressed ? "Suppressed" : fmtPct(yrRow.nme_any_pct),
        sub: isStatewide
          ? schoolYear === "2019-20"
            ? `In 2019-20, ${fmtPct(yrRow.nme_mmr2_pct)} of kindergarteners exempted the second MMR dose.`
            : `Compared with ${fmtPct(DATA.statewide_annual[0].nme_any_pct)} in 2019-20; ${fmtPct(yrRow.nme_mmr2_pct)} exempted the second MMR dose.`
          : suppressed
          ? "Suppressed by OHA because fewer than 10 kindergarteners were enrolled."
          : nmeMatchesDisp
          ? `Matches Oregon's ${fmtPct(swYr.nme_any_pct)} average, ranking #${c26.rank_nme_high} of 36 counties in 2025-26.`
          : `${Math.abs(nmeDiff).toFixed(1)} points ${nmeDiff > 0 ? "above" : "below"} Oregon's ${fmtPct(swYr.nme_any_pct)} average, ranking #${c26.rank_nme_high} of 36 in 2025-26.`
      },
      {
        focal: true,
        label: `MMR 2-Dose Coverage · ${schoolYear}`,
        val: suppressed ? "Suppressed" : fmtPctBorder(yrRow.mmr2_pct),
        sub: isStatewide
          ? mmrGap95 >= 0
            ? `Meets the 95% measles protection benchmark by ${mmrGap95Str} points.`
            : `Sits ${mmrGap95Str} points below the 95% measles protection benchmark.`
          : suppressed
          ? "Suppressed by OHA because fewer than 10 kindergarteners were enrolled."
          : mmrGap95 >= 0
          ? `Meets the 95% measles benchmark; Oregon's average is ${fmtPct(swYr.mmr2_pct)}.`
          : `Sits ${mmrGap95Str} points below the 95% benchmark, compared with ${fmtPct(swYr.mmr2_pct)} statewide.`
      },
      {
        focal: false,
        label: `Complete All Vaccines · ${schoolYear}`,
        val: suppressed ? "Suppressed" : fmtPct(yrRow.complete_pct),
        sub: isStatewide
          ? `Another ${fmtPct(yrRow.non_nme_gap_pct)} had incomplete records, catch-up schedules, or medical exemptions.`
          : suppressed
          ? "Suppressed by OHA because fewer than 10 kindergarteners were enrolled."
          : `Oregon's average is ${fmtPct(swYr.complete_pct)}; ${fmtPct(yrRow.non_nme_gap_pct)} here had incomplete or other non-exempt records.`
      },
      {
        focal: false,
        label: !isStatewide && c26.is_combined_lpha ? "2025-26 NCPHD Cohort" : "2025-26 Kindergarten Cohort",
        val: isStatewide ? fmtInt(sw26.enrollment_2026) : fmtInt(c26.enrollment_2026),
        sub: isStatewide
          ? `Enrolled across ${fmtInt(sw26.n_sites_2026)} reporting schools and sites statewide.`
          : c26.est_exempt_2026 === 0 && c26.est_unvax_mmr2_2026 === 0
          ? `No students held a non-medical exemption, and all ${fmtInt(c26.enrollment_2026)} had two MMR doses.`
          : c26.is_combined_lpha
          ? `Combined Wasco & Sherman cohort: about ${fmtInt(c26.est_exempt_2026)} students held an exemption and ${fmtInt(c26.est_unvax_mmr2_2026)} lacked two MMR doses.`
          : `About ${fmtInt(c26.est_exempt_2026)} students held an exemption and ${fmtInt(c26.est_unvax_mmr2_2026)} lacked two MMR doses.`
      }
    ];

    kpiWrap.innerHTML = cards
      .map(
        (c) => `
      <div class="ki-kpi ${c.focal ? "is-focal" : ""}">
        <div class="ki-kpi-label">${esc(c.label)}</div>
        <div class="ki-kpi-val">${esc(c.val)}</div>
        <div class="ki-kpi-sub">${esc(c.sub)}</div>
      </div>`
      )
      .join("");

    // Callout message
    if (isStatewide) {
      calloutEl.className = "ki-callout";
      calloutEl.innerHTML = `<strong>Statewide picture (${esc(schoolYear)}):</strong> Oregon kindergarteners posted a <strong>${fmtPct(
        yrRow.nme_any_pct
      )}</strong> non-medical exemption rate and <strong>${fmtPct(
        yrRow.mmr2_pct
      )}</strong> two-dose MMR coverage (${fmtPctPoints(mmrGap95)} vs. the 95% community-protection benchmark). Select any county above to compare local coverage.`;
    } else {
      const notes = [];
      if (c26.is_combined_lpha) {
        notes.push(
          `<strong>Joint reporting (NCPHD):</strong> Wasco and Sherman counties report together through North Central Public Health District (${fmtInt(
            c26.enrollment_2026
          )} combined kindergarteners across ${fmtInt(c26.n_sites_2026)} sites in 2025-26).`
        );
      }
      if (c26.small_cohort_flag) {
        notes.push(
          `<strong>Small cohort (${fmtInt(c26.enrollment_2026)} kindergarteners in 2025-26):</strong> With fewer than 50 students, a single family can move county percentages by several points.`
        );
      }
      if (countyName === "Gilliam") {
        const g23 = series.find((a) => a.school_year === "2022-23");
        const g23Txt = g23
          ? ` Since reporting independently, Gilliam's NME rate moved from ${fmtPct(g23.nme_any_pct)} in 2022-23 to ${fmtPct(c26.nme_any_pct)} in 2025-26.`
          : "";
        notes.push(
          `<strong>Historical LPHA change:</strong> Gilliam County reported jointly under North Central Public Health District (Wasco, Sherman, and Gilliam) through 2021-22 before operating its own local health authority starting in 2022-23.${g23Txt}`
        );
      }
      if (suppressed) {
        notes.push(
          `<strong>Suppressed year (${esc(schoolYear)}):</strong> OHA suppressed ${esc(
            countyName
          )} County's figures for ${esc(schoolYear)} because cohort enrollment was below 10 students.`
        );
      } else {
        const threshTxt =
          yrRow.mmr2_pct >= 0.95
            ? `meets or exceeds the 95% MMR benchmark (${fmtPctBorder(yrRow.mmr2_pct)})`
            : Math.abs(mmrGap95) < 0.05
            ? `sits just shy of the 95% MMR benchmark at ${fmtPctBorder(yrRow.mmr2_pct)} (${mmrGap95Str} percentage points below)`
            : `sits ${mmrGap95Str} percentage points below the 95% MMR benchmark (${fmtPctBorder(yrRow.mmr2_pct)})`;
        const chgTxt =
          countyName === "Gilliam"
            ? ""
            : ` From 2019-20 to 2025-26, non-medical exemptions shifted ${fmtPctPoints(
                c26.nme_change_2020_2026_pp
              )} (${fmtPct(c26.nme_any_2020)} to ${fmtPct(c26.nme_any_pct)}).`;
        notes.push(
          `<strong>${esc(countyName)} County (${esc(schoolYear)}):</strong> Two-dose MMR coverage ${threshTxt}, and non-medical exemptions stand at <strong>${fmtPct(
            yrRow.nme_any_pct
          )}</strong> (${fmtPctPoints(nmeDiff)} vs. Oregon).${chgTxt}`
        );
      }
      calloutEl.className = !suppressed && yrRow.mmr2_pct >= 0.95 && !c26.small_cohort_flag ? "ki-callout is-neutral" : "ki-callout";
      calloutEl.innerHTML = notes.join("<br>");
    }
  }

  function renderVaccineChart(sel) {
    const { countyName, schoolYear, isStatewide, swYr, yrRow } = sel;
    if (vaxTitleEl) {
      vaxTitleEl.textContent = isStatewide
        ? "Vaccine-by-Vaccine Coverage"
        : "Vaccine-by-Vaccine Coverage vs. Oregon";
    }
    const vaxTitle = isStatewide
      ? `Oregon Statewide — Vaccine-by-Vaccine Coverage (${schoolYear})`
      : `${countyName} County — Vaccine-by-Vaccine Coverage vs. Oregon (${schoolYear})`;
    vaxChartEl.dataset.exportTitle = vaxTitle;
    vaxSubEl.textContent = isStatewide
      ? `Oregon statewide coverage across required vaccines (${schoolYear}) vs. 95% benchmark`
      : `${countyName} County (${schoolYear}) in apricot vs. Oregon average (slate marker) and 95% benchmark`;

    if (yrRow && yrRow.suppressed_flag) {
      vaxChartEl.innerHTML = `<p style="padding:1.5rem 0.5rem;color:${PAL.muted};">Data for ${esc(
        countyName
      )} County in ${esc(schoolYear)} is suppressed by OHA (cohort under 10 students). Switch school year to inspect other years.</p>`;
      return;
    }

    const W = 540;
    const H = 310;
    const pad = { l: 155, r: 58, t: 28, b: 36 };
    const rows = DATA.vaccine_meta;
    const minCov = Math.min(
      ...rows.map((vm) => yrRow[vm.cov_col]).filter((v) => v !== null && v !== undefined)
    );
    const xMin = minCov < 0.65 ? Math.max(0.5, Math.floor((minCov - 0.03) * 20) / 20) : 0.65;
    const xMax = 1.02;
    const xScale = (v) => pad.l + ((Math.max(xMin, Math.min(xMax, v)) - xMin) / (xMax - xMin)) * (W - pad.l - pad.r);
    const rowH = (H - pad.t - pad.b) / rows.length;

    const parts = [];
    parts.push(`<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(vaxTitle)}">`);

    // Gridlines (dynamic step if xMin < 0.65)
    const ticks = [];
    const firstTick = Math.ceil((xMin + 1e-6) * 20) / 20;
    const tickStep = xMin < 0.6 ? 0.1 : 0.05;
    if (tickStep === 0.1) {
      [0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 1.0].forEach((t) => {
        if (t >= xMin - 1e-6) ticks.push(t);
      });
    } else {
      for (let t = firstTick; t <= 1.0001; t += 0.05) {
        ticks.push(Math.round(t * 100) / 100);
      }
    }
    ticks.forEach((t) => {
      const x = xScale(t);
      const is95 = Math.abs(t - 0.95) < 1e-6;
      parts.push(
        `<line x1="${x.toFixed(1)}" y1="${pad.t - 4}" x2="${x.toFixed(1)}" y2="${H - pad.b}" stroke="${
          is95 ? PAL.ink : "#ECECEE"
        }" stroke-width="${is95 ? 1.3 : 1}" ${is95 ? 'stroke-dasharray="4 3"' : ""}/>`
      );
      parts.push(
        `<text x="${x.toFixed(1)}" y="${H - pad.b + 15}" text-anchor="middle" font-size="10.5" fill="${
          is95 ? PAL.ink : PAL.muted
        }" font-weight="${is95 ? "700" : "400"}">${Math.round(t * 100)}%</text>`
      );
    });
    parts.push(
      `<text x="${xScale(0.95).toFixed(1)}" y="${pad.t - 10}" text-anchor="middle" font-size="10" font-weight="700" fill="${PAL.ink}">95% target</text>`
    );

    rows.forEach((vm, i) => {
      const yMid = pad.t + i * rowH + rowH / 2;
      const barH = Math.min(16, rowH * 0.56);
      const val = yrRow[vm.cov_col];
      const swVal = swYr[vm.cov_col];
      const barW = Math.max(2, xScale(val) - xScale(xMin));
      const fillCol = isStatewide ? PAL.slateBar : PAL.apricotBar;
      const valTxt = vm.key === "mmr2" ? fmtPctBorder(val) : fmtPct(val);

      parts.push(
        `<text x="${pad.l - 8}" y="${(yMid + 4).toFixed(1)}" text-anchor="end" font-size="11.2" font-weight="${
          vm.key === "mmr2" || vm.key === "complete" ? "700" : "500"
        }" fill="${PAL.ink}">${esc(vm.label)}</text>`
      );

      parts.push(
        `<rect x="${xScale(xMin).toFixed(1)}" y="${(yMid - barH / 2).toFixed(1)}" width="${barW.toFixed(
          1
        )}" height="${barH.toFixed(1)}" rx="2" fill="${fillCol}" fill-opacity="0.9"><title>${esc(
          vm.label
        )}: ${valTxt} (Oregon: ${fmtPct(swVal)})</title></rect>`
      );

      if (!isStatewide && swVal !== null && swVal !== undefined) {
        const sx = xScale(swVal);
        parts.push(
          `<line x1="${sx.toFixed(1)}" y1="${(yMid - barH / 2 - 3).toFixed(1)}" x2="${sx.toFixed(1)}" y2="${(
            yMid +
            barH / 2 +
            3
          ).toFixed(1)}" stroke="${PAL.slate}" stroke-width="2.2"/>`
        );
        parts.push(`<circle cx="${sx.toFixed(1)}" cy="${yMid.toFixed(1)}" r="3" fill="${PAL.slate}"/>`);
      }

      parts.push(
        `<text x="${(xScale(val) + 5).toFixed(1)}" y="${(yMid + 4).toFixed(1)}" font-size="10.8" font-weight="600" fill="${
          PAL.ink
        }">${valTxt}</text>`
      );
    });

    // Legend
    const legY = H - 6;
    parts.push(`<rect x="${pad.l}" y="${legY - 8}" width="10" height="8" rx="1" fill="${isStatewide ? PAL.slateBar : PAL.apricotBar}" fill-opacity="0.9"/>`);
    parts.push(`<text x="${pad.l + 14}" y="${legY - 1}" font-size="10" fill="${PAL.muted}">${esc(isStatewide ? "Oregon Statewide" : countyName + " County")}</text>`);
    if (!isStatewide) {
      const lx = pad.l + 145;
      parts.push(`<line x1="${lx}" y1="${legY - 9}" x2="${lx}" y2="${legY + 1}" stroke="${PAL.slate}" stroke-width="2.2"/>`);
      parts.push(`<circle cx="${lx}" cy="${legY - 4}" r="2.6" fill="${PAL.slate}"/>`);
      parts.push(`<text x="${lx + 8}" y="${legY - 1}" font-size="10" fill="${PAL.muted}">Oregon Average</text>`);
    }

    parts.push("</svg>");
    vaxChartEl.innerHTML = parts.join("");
  }

  function renderTrendChart(sel) {
    const { countyName, isStatewide, series } = sel;
    const trendTitle = `${isStatewide ? "Oregon Statewide" : countyName + " County"} — 7-Year Trajectory (2019-20 to 2025-26)`;
    trendChartEl.dataset.exportTitle = trendTitle;
    trendSubEl.textContent = isStatewide
      ? "Oregon statewide 2-dose MMR coverage (top) and Any NME rate (bottom), 2019-20 to 2025-26"
      : `${countyName} County (apricot) vs. Oregon average (slate dashed), 2019-20 to 2025-26`;

    const W = 540;
    const H = 330;
    const pad = { l: 48, r: 22, t: 24, b: 44 };
    const midGap = 28;
    const panelH = (H - pad.t - pad.b - midGap) / 2;

    const years = DATA.years;
    const xPos = (idx) => pad.l + (idx / (years.length - 1)) * (W - pad.l - pad.r);

    // Panel 1 (top): MMR2 coverage (dynamic floor so low small-cohort years like Wheeler 2024-25 never clamp)
    const p1Top = pad.t;
    const p1Bot = p1Top + panelH;
    const minMmr = Math.min(
      ...series.map((r) => r.mmr2_pct).filter((v) => v !== null && v !== undefined)
    );
    const y1Min = minMmr < 0.68 ? Math.max(0.5, Math.floor((minMmr - 0.03) * 20) / 20) : 0.68;
    const y1Max = 1.01;
    const y1 = (v) => p1Bot - ((Math.max(y1Min, Math.min(y1Max, v)) - y1Min) / (y1Max - y1Min)) * panelH;

    // Panel 2 (bottom): Any NME (0 to max(0.32, county max + 0.03))
    const p2Top = p1Bot + midGap;
    const p2Bot = p2Top + panelH;
    const maxNme = Math.max(0.26, ...series.map((r) => r.nme_any_pct || 0)) + 0.03;
    const y2Max = Math.min(0.45, Math.ceil(maxNme * 20) / 20);
    const y2 = (v) => p2Bot - (Math.max(0, Math.min(y2Max, v)) / y2Max) * panelH;

    const buildPath = (rows, col, yFn) => {
      let d = "";
      let open = false;
      rows.forEach((r, idx) => {
        const val = r[col];
        if (val === null || val === undefined || r.suppressed_flag) {
          open = false;
          return;
        }
        d += (open ? "L" : "M") + `${xPos(idx).toFixed(1)},${yFn(val).toFixed(1)} `;
        open = true;
      });
      return d.trim();
    };

    const parts = [];
    parts.push(`<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(trendTitle)}">`);

    // Panel 1 grid & labels
    parts.push(`<text x="${pad.l}" y="${p1Top - 8}" font-size="11" font-weight="700" fill="${PAL.ink}">MMR (2-Dose) Coverage</text>`);
    parts.push(`<text x="${W - pad.r}" y="${p1Top - 8}" text-anchor="end" font-size="9.5" font-weight="600" fill="${PAL.ink}">Dashed line: 95% target</text>`);
    const y1Ticks = y1Min < 0.68 ? [0.6, 0.7, 0.8, 0.9, 0.95, 1.0] : [0.7, 0.8, 0.9, 0.95, 1.0];
    y1Ticks.forEach((t) => {
      if (t < y1Min - 1e-6) return;
      const yy = y1(t);
      const is95 = Math.abs(t - 0.95) < 1e-6;
      parts.push(`<line x1="${pad.l}" y1="${yy.toFixed(1)}" x2="${W - pad.r}" y2="${yy.toFixed(1)}" stroke="${is95 ? PAL.ink : "#ECECEE"}" stroke-width="${is95 ? 1 : 1}" ${is95 ? 'stroke-dasharray="3 3"' : ""}/>`);
      parts.push(`<text x="${pad.l - 6}" y="${(yy + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${is95 ? PAL.ink : PAL.muted}">${Math.round(t * 100)}%</text>`);
    });

    const swMmrPath = buildPath(DATA.statewide_annual, "mmr2_pct", y1);
    parts.push(`<path d="${swMmrPath}" fill="none" stroke="${PAL.slate}" stroke-width="2" ${isStatewide ? "" : 'stroke-dasharray="5 3"'}/>`);
    if (!isStatewide) {
      const cMmrPath = buildPath(series, "mmr2_pct", y1);
      parts.push(`<path d="${cMmrPath}" fill="none" stroke="${PAL.apricotBar}" stroke-width="2.4"/>`);
    }
    series.forEach((r, idx) => {
      if (r.mmr2_pct === null || r.suppressed_flag) return;
      parts.push(
        `<circle cx="${xPos(idx).toFixed(1)}" cy="${y1(r.mmr2_pct).toFixed(1)}" r="3.2" fill="${
          isStatewide ? PAL.slate : PAL.apricotBar
        }"><title>${esc(r.school_year)} MMR2: ${fmtPctBorder(r.mmr2_pct)}</title></circle>`
      );
    });

    // Panel 2 grid & labels
    parts.push(`<text x="${pad.l}" y="${p2Top - 8}" font-size="11" font-weight="700" fill="${PAL.ink}">Any Non-Medical Exemption Rate</text>`);
    [0, 0.1, 0.2, 0.3, 0.4].filter((t) => t <= y2Max + 1e-6).forEach((t) => {
      const yy = y2(t);
      parts.push(`<line x1="${pad.l}" y1="${yy.toFixed(1)}" x2="${W - pad.r}" y2="${yy.toFixed(1)}" stroke="#ECECEE" stroke-width="1"/>`);
      parts.push(`<text x="${pad.l - 6}" y="${(yy + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${PAL.muted}">${Math.round(t * 100)}%</text>`);
    });

    const swNmePath = buildPath(DATA.statewide_annual, "nme_any_pct", y2);
    parts.push(`<path d="${swNmePath}" fill="none" stroke="${PAL.slate}" stroke-width="2" ${isStatewide ? "" : 'stroke-dasharray="5 3"'}/>`);
    if (!isStatewide) {
      const cNmePath = buildPath(series, "nme_any_pct", y2);
      parts.push(`<path d="${cNmePath}" fill="none" stroke="${PAL.apricotBar}" stroke-width="2.4"/>`);
    }
    series.forEach((r, idx) => {
      if (r.nme_any_pct === null || r.suppressed_flag) return;
      parts.push(
        `<circle cx="${xPos(idx).toFixed(1)}" cy="${y2(r.nme_any_pct).toFixed(1)}" r="3.2" fill="${
          isStatewide ? PAL.slate : PAL.apricotBar
        }"><title>${esc(r.school_year)} Any NME: ${fmtPct(r.nme_any_pct)}</title></circle>`
      );
    });

    // Shared X axis labels
    years.forEach((yr, idx) => {
      parts.push(`<text x="${xPos(idx).toFixed(1)}" y="${(p2Bot + 16).toFixed(1)}" text-anchor="middle" font-size="10" fill="${PAL.muted}">${esc(yr)}</text>`);
    });

    // Inline SVG Legend (preserved in Download PNG exports)
    const legY = H - 8;
    if (isStatewide) {
      parts.push(`<line x1="${pad.l}" y1="${legY - 3}" x2="${pad.l + 18}" y2="${legY - 3}" stroke="${PAL.slate}" stroke-width="2.2"/>`);
      parts.push(`<circle cx="${pad.l + 9}" cy="${legY - 3}" r="2.8" fill="${PAL.slate}"/>`);
      parts.push(`<text x="${pad.l + 24}" y="${legY}" font-size="10" fill="${PAL.muted}">Oregon Statewide</text>`);
    } else {
      parts.push(`<line x1="${pad.l}" y1="${legY - 3}" x2="${pad.l + 18}" y2="${legY - 3}" stroke="${PAL.apricotBar}" stroke-width="2.4"/>`);
      parts.push(`<circle cx="${pad.l + 9}" cy="${legY - 3}" r="2.8" fill="${PAL.apricotBar}"/>`);
      parts.push(`<text x="${pad.l + 24}" y="${legY}" font-size="10" fill="${PAL.muted}">${esc(countyName)} County</text>`);
      const lx = pad.l + 165;
      parts.push(`<line x1="${lx}" y1="${legY - 3}" x2="${lx + 18}" y2="${legY - 3}" stroke="${PAL.slate}" stroke-width="2" stroke-dasharray="5 3"/>`);
      parts.push(`<text x="${lx + 24}" y="${legY}" font-size="10" fill="${PAL.muted}">Oregon Average</text>`);
    }

    parts.push("</svg>");
    trendChartEl.innerHTML = parts.join("");
  }

  function renderTables(sel) {
    const { countyName, schoolYear, isStatewide, swYr, yrRow, series } = sel;

    const vaxTableTitle = `${isStatewide ? "Oregon Statewide" : countyName + " County"} — Vaccine-by-Vaccine Breakdown (${schoolYear})`;
    vaxTableTitleEl.textContent = vaxTableTitle;
    if (vaxTableWrapEl) vaxTableWrapEl.dataset.exportTitle = vaxTableTitle;
    vaxTableSubEl.innerHTML =
      "Coverage and non-medical exemption <strong>(NME)</strong> rates for every required kindergarten vaccine series. On the <strong>All Required (Complete)</strong> row, NME columns show <strong>Any NME</strong> (exempt from at least one vaccine).";

    if (yrRow && yrRow.suppressed_flag) {
      vaxBodyEl.innerHTML = `<tr><td colspan="6" style="color:${PAL.muted};">Suppressed by OHA for ${esc(schoolYear)} (cohort <10 students).</td></tr>`;
    } else {
      vaxBodyEl.innerHTML = DATA.vaccine_meta
        .map((vm) => {
          const cov = yrRow[vm.cov_col];
          const swCov = swYr[vm.cov_col];
          const gap = isStatewide ? 0 : (cov - swCov) * 100;
          const nme = yrRow[vm.nme_col];
          const swNme = swYr[vm.nme_col];
          const gapCls = gap < -2 ? "ki-pos" : gap > 2 ? "ki-neg" : "";
          const covDisp = vm.key === "mmr2" ? fmtPctBorder(cov) : fmtPct(cov);
          return `
            <tr>
              <td><strong>${esc(vm.label)}</strong></td>
              <td class="ki-num">${covDisp}</td>
              <td class="ki-num">${fmtPct(swCov)}</td>
              <td class="ki-num ${gapCls}">${isStatewide ? "—" : fmtPts(gap)}</td>
              <td class="ki-num">${fmtPct(nme)}</td>
              <td class="ki-num">${fmtPct(swNme)}</td>
            </tr>`;
        })
        .join("");
    }

    const trendTableTitle = `${isStatewide ? "Oregon Statewide" : countyName + " County"} — 7-Year Log (2019-20 to 2025-26)`;
    trendTableTitleEl.textContent = trendTableTitle;
    if (trendTableWrapEl) trendTableWrapEl.dataset.exportTitle = trendTableTitle;
    trendTableSubEl.innerHTML = "Annual coverage, non-medical exemption <strong>(NME)</strong> rates, and comparison to the Oregon average (in percentage points).";

    trendBodyEl.innerHTML = series
      .map((r) => {
        const sw = DATA.statewide_annual.find((a) => a.school_year === r.school_year);
        if (r.suppressed_flag) {
          return `
            <tr>
              <td><strong>${esc(r.school_year)}</strong></td>
              <td colspan="8" style="color:${PAL.muted};">Suppressed by OHA (cohort <10 students)</td>
            </tr>`;
        }
        const diff = isStatewide ? 0 : (r.nme_any_pct - sw.nme_any_pct) * 100;
        const diffCls = diff > 2 ? "ki-pos" : diff < -2 ? "ki-neg" : "";
        const yrSuffix = r.historical_ncphd_flag ? ' <span style="font-weight:400;color:' + PAL.muted + ';">(NCPHD)</span>' : "";
        return `
          <tr>
            <td><strong>${esc(r.school_year)}</strong>${yrSuffix}</td>
            <td class="ki-num">${fmtPct(r.complete_pct)}</td>
            <td class="ki-num">${fmtPctBorder(r.mmr2_pct)}</td>
            <td class="ki-num">${fmtPct(r.dtap_pct)}</td>
            <td class="ki-num">${fmtPct(r.polio_pct)}</td>
            <td class="ki-num">${fmtPct(r.varicella_pct)}</td>
            <td class="ki-num">${fmtPct(r.nme_any_pct)}</td>
            <td class="ki-num">${fmtPct(r.nme_all_pct)}</td>
            <td class="ki-num ${diffCls}">${isStatewide ? "—" : fmtPts(diff)}</td>
          </tr>`;
      })
      .join("");
  }

  function update(shouldSyncUrl) {
    if (shouldSyncUrl) syncUrl();
    const sel = getSelection();
    renderKPIs(sel);
    renderVaccineChart(sel);
    renderTrendChart(sel);
    renderTables(sel);
  }

  initControls();
  countySel.addEventListener("change", () => update(true));
  yearSel.addEventListener("change", () => update(true));
  update(false);
})();
