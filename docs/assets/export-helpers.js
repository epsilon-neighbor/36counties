/**
 * Shared chart PNG export, table CSV export, and one-click citation copy
 * for 36 Counties Quarto reports and dashboards.
 *
 * - Charts: adds a subtle "Download PNG" button below every chart container
 *   (.jjis-chart-wrap, .ode-chart-wrap, .aha-chart-wrap, .girafe_container_std,
 *   or [data-export-chart]). Renders high-DPI (2x) PNG with white background,
 *   chart title, legend (if present), and "Source: ... | 36counties.org" footer.
 * - Tables: adds a consistent "Download CSV" button for every brief table
 *   (HTML <table> inside brief cards or .reactable widgets), skipping tables
 *   that already provide a custom CSV download button (.ode-dl-btn / [data-export-csv-btn]).
 * - Citations: wires up [data-copy-citation] buttons inside .citation-box
 *   and populates today's access date if a [data-access-date] span is present.
 */
(function () {
  "use strict";

  var CHART_WRAP_SELECTOR =
    ".jjis-chart-wrap, .ode-chart-wrap, .aha-chart-wrap, .girafe_container_std, [data-export-chart]";

  var DYNAMIC_TABLE_HOST_SELECTOR =
    "#v1-table-race, #v1-demog-table, #v2-table-counties, #v1-table, #v4-table-districts, #v4-table-closures, [data-export-table]";

  var STATIC_TABLE_SELECTOR =
    ".aha-coc-table, .tabwid table, main table.table";

  var FONT_SANS =
    'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  var FONT_SERIF =
    'Georgia, "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, serif';

  function slugify(str, fallback) {
    var s = String(str || "")
      .toLowerCase()
      .replace(/['"]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return s || fallback || "36counties-export";
  }

  function getPageShortSource() {
    var banner = document.querySelector(".source-banner");
    if (banner) {
      var explicit = banner.getAttribute("data-source-short");
      if (explicit && explicit.trim()) return explicit.trim();

      var meta = banner.querySelector(".sb-meta");
      if (meta) {
        var spans = meta.querySelectorAll("span");
        for (var i = 0; i < spans.length; i++) {
          var txt = (spans[i].textContent || "").trim();
          if (/^Source:/i.test(txt)) {
            var cleaned = txt.replace(/^Source:\s*/i, "").replace(/\s+/g, " ").trim();
            if (cleaned.length > 110) {
              cleaned = cleaned.slice(0, 107).replace(/\s+\S*$/, "") + "…";
            }
            return cleaned;
          }
        }
      }
    }
    return "Oregon public data";
  }

  function triggerDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1500);
  }

  // ---------------------------------------------------------------------------
  // 1. CHART PNG EXPORT (2x high-DPI with title, legend, and source footer)
  // ---------------------------------------------------------------------------
  function resolveCssVars(value, rootStyles) {
    if (!value || value.indexOf("var(") === -1) return value;
    return value.replace(/var\(\s*(--[a-zA-Z0-9-_]+)\s*(?:,\s*([^)]+))?\)/g, function (_, varName, fallback) {
      var resolved = rootStyles.getPropertyValue(varName).trim();
      return resolved || (fallback ? fallback.trim() : "");
    });
  }

  function getCardElement(el) {
    return el.closest(".jjis-card, .ode-card, .aha-card, .card, figure") || el.parentElement;
  }

  function getChartTitle(chartWrap) {
    if (chartWrap.dataset && chartWrap.dataset.exportTitle) {
      return chartWrap.dataset.exportTitle.trim();
    }
    var card = getCardElement(chartWrap);
    if (card) {
      var titleEl = card.querySelector(
        ".jjis-card-title, .ode-card-title, .aha-card-title, .card-title, figcaption"
      );
      if (titleEl && titleEl.textContent.trim()) {
        return titleEl.textContent.trim().replace(/\s+/g, " ");
      }
    }
    var svg = chartWrap.querySelector("svg");
    if (svg && svg.getAttribute("aria-label")) {
      return svg.getAttribute("aria-label").trim();
    }
    var h1 = document.querySelector("h1.title, h1");
    return h1 ? h1.textContent.trim() : "36 Counties Chart";
  }

  function getChartContext(chartWrap) {
    // Include active county/district/year/scope if inside an interactive dashboard
    var parts = [];
    var countySel = document.getElementById("jjis-county-select");
    if (countySel && countySel.selectedOptions && countySel.selectedOptions[0]) {
      parts.push(countySel.selectedOptions[0].textContent.trim());
    }
    var yearRadio = document.querySelector('input[name="jjis-year"]:checked');
    if (yearRadio) parts.push(yearRadio.value);
    var scopeRadio = document.querySelector('input[name="jjis-scope"]:checked');
    if (scopeRadio) {
      parts.push(scopeRadio.value === "criminal" ? "Criminal Only" : "All Referrals");
    }

    var distSel = document.getElementById("ode-district-select");
    if (distSel && distSel.selectedOptions && distSel.selectedOptions[0]) {
      // Only attach district context for district-scoped cards (not statewide v4 scatter)
      if (!chartWrap.closest("#panel-v4")) {
        parts.push(distSel.selectedOptions[0].textContent.trim());
      }
    }
    var baseRadio = document.querySelector('input[name="ode-baseline"]:checked');
    if (baseRadio && distSel) {
      parts.push("vs. " + baseRadio.value);
    }

    return parts.join(" · ");
  }

  function extractLegendItems(chartWrap) {
    var card = getCardElement(chartWrap);
    if (!card) return [];
    var legendEl = card.querySelector(".jjis-legend, .ode-legend, .aha-legend");
    if (!legendEl) return [];

    var items = [];
    var nodes = legendEl.querySelectorAll(
      ".jjis-legend-item, .ode-legend-item, .aha-legend-item, span"
    );
    var seen = new Set();
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      // Skip inner swatch spans themselves
      if (
        node.classList.contains("jjis-swatch") ||
        node.classList.contains("ode-swatch") ||
        node.classList.contains("aha-swatch") ||
        node.classList.contains("aha-swatch-dot") ||
        node.classList.contains("jjis-swatch-line")
      ) {
        continue;
      }
      var swatch = node.querySelector(
        ".jjis-swatch, .ode-swatch, .aha-swatch, .aha-swatch-dot, .jjis-swatch-line, [style*='background']"
      );
      if (!swatch) continue;
      var label = (node.textContent || "").trim().replace(/\s+/g, " ");
      if (!label || seen.has(label)) continue;
      seen.add(label);

      var cs = window.getComputedStyle(swatch);
      var color = cs.backgroundColor;
      if (!color || color === "rgba(0, 0, 0, 0)" || color === "transparent") {
        color = cs.borderTopColor || cs.borderColor || "#475569";
      }
      var isDot =
        swatch.classList.contains("aha-swatch-dot") ||
        (cs.borderRadius && parseFloat(cs.borderRadius) >= 4);
      items.push({ label: label, color: color, isDot: isDot });
    }
    return items;
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    var words = String(text || "").split(/\s+/);
    var lines = [];
    var current = "";
    for (var i = 0; i < words.length; i++) {
      var test = current ? current + " " + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = words[i];
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function layoutLegend(ctx, items, maxWidth) {
    if (!items || items.length === 0) return { rows: [], height: 0 };
    ctx.font = "500 12px " + FONT_SANS;
    var rows = [];
    var row = [];
    var x = 0;
    var gap = 16;
    var swatchW = 14;
    for (var i = 0; i < items.length; i++) {
      var itemW = swatchW + ctx.measureText(items[i].label).width + gap;
      if (row.length > 0 && x + itemW > maxWidth) {
        rows.push(row);
        row = [items[i]];
        x = itemW;
      } else {
        row.push(items[i]);
        x += itemW;
      }
    }
    if (row.length > 0) rows.push(row);
    return { rows: rows, height: rows.length * 18 + 6 };
  }

  function exportChartToPng(chartWrap, btn) {
    var svg = chartWrap.querySelector("svg");
    if (!svg) return;

    var origLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Exporting…";

    try {
      var rootStyles = window.getComputedStyle(document.documentElement);
      var clone = svg.cloneNode(true);
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");

      // Determine intrinsic SVG dimensions from viewBox or bounding rect
      var svgW = 800;
      var svgH = 420;
      var vb = svg.getAttribute("viewBox");
      if (vb) {
        var parts = vb.trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
          svgW = parts[2];
          svgH = parts[3];
        }
      } else {
        var rect = svg.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          svgW = Math.round(rect.width);
          svgH = Math.round(rect.height);
          clone.setAttribute("viewBox", "0 0 " + svgW + " " + svgH);
        }
      }
      clone.setAttribute("width", String(svgW));
      clone.setAttribute("height", String(svgH));

      // Resolve any CSS custom properties (var(--...)) inside attributes and styles
      var allEls = clone.querySelectorAll("*");
      var attrs = ["fill", "stroke", "stop-color", "style"];
      for (var i = 0; i < allEls.length; i++) {
        var el = allEls[i];
        for (var j = 0; j < attrs.length; j++) {
          var attrVal = el.getAttribute(attrs[j]);
          if (attrVal && attrVal.indexOf("var(") !== -1) {
            el.setAttribute(attrs[j], resolveCssVars(attrVal, rootStyles));
          }
        }
      }

      // Ensure consistent sans-serif text inside standalone serialized SVG
      var styleEl = document.createElementNS("http://www.w3.org/2000/svg", "style");
      styleEl.textContent = "text { font-family: " + FONT_SANS + "; }";
      clone.insertBefore(styleEl, clone.firstChild);

      var svgString = new XMLSerializer().serializeToString(clone);
      var svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
      var svgUrl = URL.createObjectURL(svgBlob);

      var img = new Image();
      img.onload = function () {
        try {
          var scale = 2; // 2x retina output
          var padX = 28;
          var padTop = 24;
          var padBottom = 18;
          var contentW = Math.max(svgW, 640);
          var canvasW = contentW + padX * 2;

          var title = getChartTitle(chartWrap);
          var context = getChartContext(chartWrap);
          var legendItems = extractLegendItems(chartWrap);
          var sourceLine = "Source: " + getPageShortSource() + "  |  36counties.org";

          // Measure text blocks with a scratch context
          var measureCanvas = document.createElement("canvas");
          var mctx = measureCanvas.getContext("2d");

          mctx.font = "700 18px " + FONT_SERIF;
          var titleLines = wrapCanvasText(mctx, title, contentW);
          var titleBlockH = titleLines.length * 23;

          var contextH = context ? 18 : 0;
          var legendLayout = layoutLegend(mctx, legendItems, contentW);

          mctx.font = "400 11px " + FONT_SANS;
          var footerLines = wrapCanvasText(mctx, sourceLine, contentW);
          var footerBlockH = 14 + footerLines.length * 15;

          var headerGap = 12;
          var chartDrawW = svgW;
          var chartDrawH = svgH;
          if (chartDrawW > contentW) {
            var ratio = contentW / chartDrawW;
            chartDrawW = contentW;
            chartDrawH = Math.round(svgH * ratio);
          }

          var canvasH =
            padTop +
            titleBlockH +
            contextH +
            (legendLayout.height ? legendLayout.height + 4 : 0) +
            headerGap +
            chartDrawH +
            16 +
            footerBlockH +
            padBottom;

          var canvas = document.createElement("canvas");
          canvas.width = Math.round(canvasW * scale);
          canvas.height = Math.round(canvasH * scale);
          var ctx = canvas.getContext("2d");
          ctx.scale(scale, scale);

          // Crisp white background
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, canvasW, canvasH);

          // Subtle top accent rule (36 Counties navy)
          ctx.fillStyle = "#1E293B";
          ctx.fillRect(0, 0, canvasW, 3);

          var y = padTop;

          // Draw title
          ctx.fillStyle = "#18181B";
          ctx.font = "700 18px " + FONT_SERIF;
          ctx.textBaseline = "top";
          for (var t = 0; t < titleLines.length; t++) {
            ctx.fillText(titleLines[t], padX, y);
            y += 23;
          }

          // Draw active filter context (if any)
          if (context) {
            ctx.fillStyle = "#52525B";
            ctx.font = "500 12px " + FONT_SANS;
            ctx.fillText(context, padX, y + 1);
            y += contextH;
          }

          // Draw legend (if present)
          if (legendLayout.rows.length > 0) {
            y += 4;
            ctx.font = "500 12px " + FONT_SANS;
            for (var r = 0; r < legendLayout.rows.length; r++) {
              var lx = padX;
              var rowItems = legendLayout.rows[r];
              for (var k = 0; k < rowItems.length; k++) {
                var it = rowItems[k];
                ctx.fillStyle = it.color;
                if (it.isDot) {
                  ctx.beginPath();
                  ctx.arc(lx + 4.5, y + 6, 4.5, 0, Math.PI * 2);
                  ctx.fill();
                } else {
                  ctx.fillRect(lx, y + 1.5, 10, 10);
                }
                ctx.fillStyle = "#52525B";
                ctx.fillText(it.label, lx + 14, y);
                lx += 14 + ctx.measureText(it.label).width + 16;
              }
              y += 18;
            }
            y += 2;
          }

          y += headerGap;

          // Draw chart SVG centered horizontally
          var chartX = padX + Math.round((contentW - chartDrawW) / 2);
          ctx.drawImage(img, chartX, y, chartDrawW, chartDrawH);
          y += chartDrawH + 16;

          // Draw subtle divider and source footer
          ctx.strokeStyle = "#E4E1DA";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(padX, y);
          ctx.lineTo(canvasW - padX, y);
          ctx.stroke();

          y += 10;
          ctx.fillStyle = "#52525B";
          ctx.font = "400 11px " + FONT_SANS;
          for (var f = 0; f < footerLines.length; f++) {
            ctx.fillText(footerLines[f], padX, y);
            y += 15;
          }

          URL.revokeObjectURL(svgUrl);

          var filename = slugify(title, "36counties-chart") + ".png";
          canvas.toBlob(function (pngBlob) {
            if (pngBlob) {
              triggerDownload(pngBlob, filename);
            }
            btn.disabled = false;
            btn.textContent = origLabel;
          }, "image/png");
        } catch (_) {
          URL.revokeObjectURL(svgUrl);
          btn.disabled = false;
          btn.textContent = origLabel;
        }
      };

      img.onerror = function () {
        URL.revokeObjectURL(svgUrl);
        btn.disabled = false;
        btn.textContent = origLabel;
      };

      img.src = svgUrl;
    } catch (_) {
      btn.disabled = false;
      btn.textContent = origLabel;
    }
  }

  function attachChartExportButtons() {
    var wraps = document.querySelectorAll(CHART_WRAP_SELECTOR);
    for (var i = 0; i < wraps.length; i++) {
      var wrap = wraps[i];
      if (wrap.dataset.pngBound === "1") continue;
      wrap.dataset.pngBound = "1";

      var bar = document.createElement("div");
      bar.className = "export-bar export-chart-bar";

      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "export-btn";
      btn.setAttribute("aria-label", "Download chart as PNG image");
      btn.textContent = "\u2B07 Download PNG";

      (function (targetWrap, button) {
        button.addEventListener("click", function () {
          exportChartToPng(targetWrap, button);
        });
      })(wrap, btn);

      bar.appendChild(btn);
      wrap.insertAdjacentElement("afterend", bar);

      // Keep button visibility synced if dynamic chart clears its SVG
      var syncVisibility = (function (targetWrap, barEl) {
        return function () {
          barEl.style.display = targetWrap.querySelector("svg") ? "" : "none";
        };
      })(wrap, bar);

      syncVisibility();
      if (typeof MutationObserver === "function") {
        var obs = new MutationObserver(syncVisibility);
        obs.observe(wrap, { childList: true, subtree: true });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. TABLE CSV EXPORT (Consistent across all brief tables)
  // ---------------------------------------------------------------------------
  function csvCell(val) {
    var s = String(val == null ? "" : val)
      .replace(/\r?\n+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (/[",]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function cleanHeaderCell(text) {
    return String(text || "")
      .replace(/[▲▼⇅▴▾]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function extractHtmlTableRows(tableEl) {
    var rows = [];
    var headerRows = tableEl.querySelectorAll("thead tr");
    if (headerRows.length > 0) {
      // Use the last header row if multi-row, or all rows if needed
      var ths = headerRows[headerRows.length - 1].querySelectorAll("th, td");
      var hRow = [];
      for (var i = 0; i < ths.length; i++) {
        hRow.push(cleanHeaderCell(ths[i].textContent));
      }
      if (hRow.length > 0) rows.push(hRow);
    }

    var bodyRows = tableEl.querySelectorAll("tbody tr");
    if (bodyRows.length === 0 && headerRows.length === 0) {
      bodyRows = tableEl.querySelectorAll("tr");
    }
    for (var r = 0; r < bodyRows.length; r++) {
      var cells = bodyRows[r].querySelectorAll("td, th");
      if (cells.length === 0) continue;
      // Skip empty-state colspan rows
      if (cells.length === 1 && cells[0].hasAttribute("colspan")) continue;
      var rowArr = [];
      for (var c = 0; c < cells.length; c++) {
        rowArr.push((cells[c].textContent || "").trim().replace(/\s+/g, " "));
      }
      rows.push(rowArr);
    }
    return rows;
  }

  function extractReactableRows(reactableEl) {
    var rows = [];
    var headers = reactableEl.querySelectorAll(".rt-thead .rt-th");
    if (headers.length > 0) {
      var hRow = [];
      for (var i = 0; i < headers.length; i++) {
        hRow.push(cleanHeaderCell(headers[i].textContent));
      }
      rows.push(hRow);
    }
    var bodyRows = reactableEl.querySelectorAll(".rt-tbody .rt-tr-group");
    for (var r = 0; r < bodyRows.length; r++) {
      var cells = bodyRows[r].querySelectorAll(".rt-td");
      if (cells.length === 0) continue;
      var rowArr = [];
      for (var c = 0; c < cells.length; c++) {
        rowArr.push((cells[c].textContent || "").trim().replace(/\s+/g, " "));
      }
      rows.push(rowArr);
    }
    return rows;
  }

  function getTableTitle(targetEl) {
    if (targetEl.dataset && targetEl.dataset.exportTitle) {
      return targetEl.dataset.exportTitle.trim();
    }
    var card = getCardElement(targetEl);
    if (card) {
      var titleEl = card.querySelector(
        ".jjis-card-title, .ode-card-title, .aha-card-title, .card-title"
      );
      if (titleEl && titleEl.textContent.trim()) {
        return titleEl.textContent.trim().replace(/\s+/g, " ");
      }
    }
    var h1 = document.querySelector("h1.title, h1");
    return h1 ? h1.textContent.trim() + "-table" : "36counties-table";
  }

  function exportTableToCsv(hostEl) {
    var rows = [];
    if (hostEl.tagName === "TABLE") {
      rows = extractHtmlTableRows(hostEl);
    } else if (hostEl.classList.contains("reactable")) {
      rows = extractReactableRows(hostEl);
    } else {
      var tbl = hostEl.querySelector("table");
      if (tbl) {
        rows = extractHtmlTableRows(tbl);
      } else {
        var rt = hostEl.querySelector(".reactable");
        if (rt) rows = extractReactableRows(rt);
      }
    }

    if (rows.length === 0) return;

    var csvLines = rows.map(function (row) {
      return row.map(csvCell).join(",");
    });
    var csvText = "\uFEFF" + csvLines.join("\r\n");
    var blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
    var filename = slugify(getTableTitle(hostEl), "36counties-table") + ".csv";
    triggerDownload(blob, filename);
  }

  function mountTableCsvButton(hostEl) {
    if (!hostEl || hostEl.dataset.csvBound === "1") return;
    // Skip if host already renders its own dedicated CSV download button (e.g. ode-dl-btn)
    if (hostEl.querySelector(".ode-dl-btn, [data-export-csv-btn]")) {
      hostEl.dataset.csvBound = "1";
      return;
    }
    hostEl.dataset.csvBound = "1";

    var bar = document.createElement("div");
    bar.className = "export-bar export-table-bar";

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "export-btn";
    btn.setAttribute("aria-label", "Download table data as CSV");
    btn.textContent = "\u2B07 Download CSV";

    btn.addEventListener("click", function () {
      exportTableToCsv(hostEl);
    });

    bar.appendChild(btn);
    hostEl.insertAdjacentElement("afterend", bar);

    if (hostEl.tagName !== "TABLE") {
      var sync = function () {
        var hasData = Boolean(hostEl.querySelector("table, .reactable"));
        var hasCustomBtn = Boolean(hostEl.querySelector(".ode-dl-btn, [data-export-csv-btn]"));
        bar.style.display = hasData && !hasCustomBtn ? "" : "none";
      };
      sync();
      if (typeof MutationObserver === "function") {
        var obs = new MutationObserver(sync);
        obs.observe(hostEl, { childList: true, subtree: true });
      }
    }
  }

  function attachTableExportButtons() {
    var dynamicHosts = document.querySelectorAll(DYNAMIC_TABLE_HOST_SELECTOR);
    for (var i = 0; i < dynamicHosts.length; i++) {
      mountTableCsvButton(dynamicHosts[i]);
    }

    var staticTables = document.querySelectorAll(STATIC_TABLE_SELECTOR);
    for (var j = 0; j < staticTables.length; j++) {
      var tbl = staticTables[j];
      // Skip tables already inside a handled dynamic host
      if (tbl.closest(DYNAMIC_TABLE_HOST_SELECTOR)) continue;
      mountTableCsvButton(tbl);
    }

    var reactables = document.querySelectorAll(".reactable");
    for (var k = 0; k < reactables.length; k++) {
      if (reactables[k].closest(DYNAMIC_TABLE_HOST_SELECTOR)) continue;
      mountTableCsvButton(reactables[k]);
    }
  }

  // ---------------------------------------------------------------------------
  // 3. ONE-CLICK CITATION COPY BOX
  // ---------------------------------------------------------------------------
  function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error("Copy failed"));
      } catch (err) {
        reject(err);
      }
    });
  }

  function initCitationBoxes() {
    var boxes = document.querySelectorAll(".citation-box");
    if (!boxes || boxes.length === 0) return;

    var todayStr = "";
    try {
      todayStr = new Date().toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric"
      });
    } catch (_) {
      todayStr = "";
    }

    for (var i = 0; i < boxes.length; i++) {
      var box = boxes[i];
      if (box.dataset.citeBound === "1") continue;
      box.dataset.citeBound = "1";

      var dateSpan = box.querySelector("[data-access-date]");
      if (dateSpan && todayStr) {
        dateSpan.textContent = " (Accessed " + todayStr + ").";
      }

      var btn = box.querySelector("[data-copy-citation]");
      var textEl = box.querySelector(".cite-text");
      if (!btn || !textEl) continue;

      (function (button, citationNode) {
        var origLabel = button.textContent;
        var timer = null;
        button.addEventListener("click", function () {
          var txt = (citationNode.textContent || "").trim().replace(/\s+/g, " ");
          copyTextToClipboard(txt).then(function () {
            button.textContent = "\u2713 Copied";
            button.classList.add("is-copied");
            if (timer) clearTimeout(timer);
            timer = setTimeout(function () {
              button.textContent = origLabel;
              button.classList.remove("is-copied");
            }, 2200);
          });
        });
      })(btn, textEl);
    }
  }

  function boot() {
    try {
      attachChartExportButtons();
      attachTableExportButtons();
      initCitationBoxes();
    } catch (_) {
      // Fail silently
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
