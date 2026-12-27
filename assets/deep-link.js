/**
 * Shared URL deep-linking for 36 Counties Quarto dashboards & reports.
 * - Syncs active tabs (Quarto/Bootstrap .nav-link/.tab-pane and custom [data-tab]) with URL hash (#tab-id).
 * - Syncs <select> and crosstalk/selectize filter inputs with URL query params (?county=Clackamas).
 * - Fails silently on pages without matching tabs or filters.
 */
(function () {
  "use strict";

  var DEFAULTS = {
    observerTimeoutMs: 5000,
    selectizePollMs: 50,
    selectizeTimeoutMs: 5000
  };

  function cssEscape(val) {
    if (window.CSS && typeof window.CSS.escape === "function") {
      return window.CSS.escape(val);
    }
    return String(val).replace(/["\\]/g, "\\$&");
  }

  function replaceUrl(mutateFn) {
    try {
      var url = new URL(window.location.href);
      mutateFn(url);
      var next = url.pathname + url.search + url.hash;
      var curr = window.location.pathname + window.location.search + window.location.hash;
      if (next !== curr && window.history && typeof window.history.replaceState === "function") {
        window.history.replaceState(null, "", next);
      }
    } catch (_) {
      // Fail silently
    }
  }

  function setHash(tabId) {
    if (!tabId) return;
    replaceUrl(function (url) {
      url.hash = "#" + tabId;
    });
  }

  function setQueryParam(key, value) {
    if (!key) return;
    replaceUrl(function (url) {
      var str = Array.isArray(value) ? value.filter(Boolean).join(",") : (value == null ? "" : String(value));
      if (str === "") {
        url.searchParams.delete(key);
      } else {
        url.searchParams.set(key, str);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // 1. TABS (Quarto/Bootstrap .nav-link/.tab-pane + custom [data-tab]/[data-goto])
  // ---------------------------------------------------------------------------
  function getBsTabId(el) {
    if (!el) return "";
    var target = el.getAttribute("data-bs-target") || el.getAttribute("href") || "";
    if (target.charAt(0) === "#") return target.slice(1);
    return el.getAttribute("aria-controls") || "";
  }

  function activateTabFromHash() {
    var raw = (window.location.hash || "").replace(/^#/, "");
    if (!raw) return;

    // A) Custom [data-tab] buttons (used across 36 Counties dashboards)
    var candidate = raw;
    var customBtn = document.querySelector('[data-tab="' + cssEscape(candidate) + '"]');
    if (!customBtn && candidate.indexOf("panel-") === 0) {
      candidate = candidate.slice(6);
      customBtn = document.querySelector('[data-tab="' + cssEscape(candidate) + '"]');
    }
    if (customBtn) {
      if (!customBtn.classList.contains("active")) {
        customBtn.click();
      }
      return;
    }

    // B) Standard Quarto / Bootstrap tabs (.nav-link / .tab-pane)
    var escaped = cssEscape(raw);
    var bsBtn =
      document.querySelector('.nav-link[data-bs-target="#' + escaped + '"]') ||
      document.querySelector('.nav-link[href="#' + escaped + '"]') ||
      document.querySelector('.nav-link[aria-controls="' + escaped + '"]');

    if (bsBtn) {
      if (window.bootstrap && window.bootstrap.Tab) {
        window.bootstrap.Tab.getOrCreateInstance(bsBtn).show();
      } else {
        bsBtn.click();
      }
    }
  }

  function initTabs() {
    // Listen to Bootstrap tab switches
    document.addEventListener("shown.bs.tab", function (e) {
      var id = getBsTabId(e.target);
      if (id) setHash(id);
    });

    // Listen to custom [data-tab] and [data-goto] clicks
    document.addEventListener("click", function (e) {
      var tabBtn = e.target && e.target.closest ? e.target.closest("[data-tab]") : null;
      if (tabBtn) {
        var tabId = tabBtn.getAttribute("data-tab");
        if (tabId) setHash(tabId);
        return;
      }
      var gotoBtn = e.target && e.target.closest ? e.target.closest("[data-goto]") : null;
      if (gotoBtn) {
        var gotoId = gotoBtn.getAttribute("data-goto");
        if (gotoId) setHash(gotoId);
      }
    });

    activateTabFromHash();
    window.addEventListener("hashchange", activateTabFromHash);
  }

  // ---------------------------------------------------------------------------
  // 2. FILTERS (Plain <select> + crosstalk/selectize dropdowns)
  // ---------------------------------------------------------------------------
  function inferParamName(el, usedNames) {
    if (el.dataset && el.dataset.param) {
      return el.dataset.param;
    }

    var ctWrap = el.closest ? el.closest(".crosstalk-input") : null;
    var rawId = el.id || el.name || (ctWrap && ctWrap.id) || "";
    if (!rawId) return "";

    var semantic = null;
    if (/county/i.test(rawId)) semantic = "county";
    else if (/district/i.test(rawId)) semantic = "district";
    else if (/location/i.test(rawId)) semantic = "location";
    else if (/region/i.test(rawId)) semantic = "region";
    else if (/min[-_]?size/i.test(rawId)) semantic = "min_size";

    if (semantic && !usedNames[semantic]) {
      usedNames[semantic] = true;
      return semantic;
    }

    var cleaned = rawId
      .replace(/^(?:jjis|ode|aha|v\d+)-/i, "")
      .replace(/-(?:select|filter|input)$/i, "")
      .replace(/-/g, "_");

    if (!cleaned) return "";
    if (!usedNames[cleaned]) {
      usedNames[cleaned] = true;
      return cleaned;
    }
    return rawId.replace(/-/g, "_");
  }

  function matchSelectOption(selectEl, targetVal) {
    if (!selectEl || !selectEl.options || targetVal == null) return null;
    var needle = String(targetVal).trim();
    if (!needle) return null;
    var lower = needle.toLowerCase();

    var i, opt;
    for (i = 0; i < selectEl.options.length; i++) {
      opt = selectEl.options[i];
      if (opt.value === needle) return opt.value;
    }
    for (i = 0; i < selectEl.options.length; i++) {
      opt = selectEl.options[i];
      if (opt.value.toLowerCase() === lower) return opt.value;
    }
    for (i = 0; i < selectEl.options.length; i++) {
      opt = selectEl.options[i];
      if (opt.textContent.trim().toLowerCase() === lower) return opt.value;
    }
    // Fuzzy prefix/substring match (e.g. ?district=Bend-La Pine or ?district=Portland)
    var normNeedle = lower.replace(/[^a-z0-9]/g, "");
    if (normNeedle.length >= 3) {
      for (i = 0; i < selectEl.options.length; i++) {
        opt = selectEl.options[i];
        var optText = opt.textContent.trim().toLowerCase();
        if (optText.indexOf(lower) === 0) return opt.value;
      }
      for (i = 0; i < selectEl.options.length; i++) {
        opt = selectEl.options[i];
        var normText = opt.textContent.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
        if (normText.indexOf(normNeedle) !== -1) return opt.value;
      }
    }
    return null;
  }

  function matchSelectizeValue(instance, targetVal) {
    if (!instance || !instance.options || targetVal == null) return null;
    var needle = String(targetVal).trim();
    if (!needle) return null;
    var lower = needle.toLowerCase();

    var keys = Object.keys(instance.options);
    var i, k, item, label;
    for (i = 0; i < keys.length; i++) {
      k = keys[i];
      if (k === needle) return k;
    }
    for (i = 0; i < keys.length; i++) {
      k = keys[i];
      if (k.toLowerCase() === lower) return k;
    }
    for (i = 0; i < keys.length; i++) {
      k = keys[i];
      item = instance.options[k];
      label = item && (item.label || item.text || item.name || "");
      if (String(label).trim().toLowerCase() === lower) return k;
    }
    return null;
  }

  function applyPlainSelect(selectEl, paramName, urlParams) {
    var applyValue = function () {
      if (!urlParams.has(paramName)) return false;
      var target = urlParams.get(paramName);
      var matched = matchSelectOption(selectEl, target);
      if (matched === null) return false;
      if (selectEl.value !== matched) {
        selectEl.value = matched;
        selectEl.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return true;
    };

    if (!applyValue() && urlParams.has(paramName) && typeof MutationObserver === "function") {
      var observer = new MutationObserver(function () {
        if (applyValue()) {
          observer.disconnect();
        }
      });
      observer.observe(selectEl, { childList: true });
      setTimeout(function () {
        observer.disconnect();
      }, DEFAULTS.observerTimeoutMs);
    }

    selectEl.addEventListener("change", function () {
      setQueryParam(paramName, selectEl.value);
    });
  }

  function applySelectize(selectEl, paramName, urlParams) {
    var startedAt = Date.now();

    function bindSelectize(instance) {
      if (urlParams.has(paramName)) {
        var raw = urlParams.get(paramName) || "";
        if (selectEl.multiple) {
          var parts = raw.split(",").map(function (s) {
            return matchSelectizeValue(instance, s);
          }).filter(function (v) {
            return v !== null;
          });
          if (parts.length > 0) {
            instance.setValue(parts, false);
          }
        } else {
          var matched = matchSelectizeValue(instance, raw);
          if (matched !== null) {
            instance.setValue(matched, false);
          }
        }
      }

      instance.on("change", function (val) {
        setQueryParam(paramName, val);
      });
    }

    function poll() {
      if (selectEl.selectize) {
        bindSelectize(selectEl.selectize);
        return;
      }
      if (Date.now() - startedAt < DEFAULTS.selectizeTimeoutMs) {
        setTimeout(poll, DEFAULTS.selectizePollMs);
      }
    }

    poll();
  }

  function initFilters() {
    var selects = document.querySelectorAll("select");
    if (!selects || selects.length === 0) return;

    var urlParams = new URLSearchParams(window.location.search);
    var usedNames = Object.create(null);

    for (var i = 0; i < selects.length; i++) {
      var sel = selects[i];
      if (
        sel.classList.contains("ch-select") ||
        (sel.dataset && sel.dataset.noDeeplink === "1") ||
        (sel.closest && sel.closest("#ch-dir-root, #ch-profile-root"))
      ) {
        continue;
      }
      var paramName = inferParamName(sel, usedNames);
      if (!paramName) continue;

      var isCrosstalkOrSelectize =
        Boolean(sel.selectize) ||
        sel.classList.contains("selectized") ||
        Boolean(sel.closest && sel.closest(".crosstalk-input"));

      if (isCrosstalkOrSelectize) {
        applySelectize(sel, paramName, urlParams);
      } else {
        applyPlainSelect(sel, paramName, urlParams);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 3. RADIOS & CHECKBOXES (year, scope, baseline, school type toggles)
  // ---------------------------------------------------------------------------
  var RADIO_PARAM_MAP = {
    "jjis-year": "year",
    "jjis-scope": "scope",
    "ode-baseline": "baseline"
  };

  var CHECKBOX_PARAM_MAP = {
    "ode-inc-charter": "charter",
    "ode-inc-virtual": "virtual",
    "ode-inc-programs": "programs"
  };

  function initRadiosAndCheckboxes() {
    var urlParams = new URLSearchParams(window.location.search);

    Object.keys(RADIO_PARAM_MAP).forEach(function (groupName) {
      var param = RADIO_PARAM_MAP[groupName];
      var radios = document.querySelectorAll('input[type="radio"][name="' + cssEscape(groupName) + '"]');
      if (!radios || radios.length === 0) return;

      if (urlParams.has(param)) {
        var target = (urlParams.get(param) || "").trim().toLowerCase();
        for (var i = 0; i < radios.length; i++) {
          if (radios[i].value.toLowerCase() === target && !radios[i].checked) {
            radios[i].checked = true;
            radios[i].dispatchEvent(new Event("change", { bubbles: true }));
            break;
          }
        }
      }

      for (var j = 0; j < radios.length; j++) {
        radios[j].addEventListener("change", function (e) {
          if (e.target.checked) {
            setQueryParam(param, e.target.value);
          }
        });
      }
    });

    Object.keys(CHECKBOX_PARAM_MAP).forEach(function (elId) {
      var param = CHECKBOX_PARAM_MAP[elId];
      var cb = document.getElementById(elId);
      if (!cb) return;

      if (urlParams.has(param)) {
        var raw = (urlParams.get(param) || "").trim().toLowerCase();
        var desired = raw === "1" || raw === "true" || raw === "yes";
        if (cb.checked !== desired) {
          cb.checked = desired;
          cb.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }

      cb.addEventListener("change", function () {
        setQueryParam(param, cb.checked ? "1" : "");
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 4. "COPY LINK TO THIS VIEW" BUTTON ON INTERACTIVE DASHBOARDS
  // ---------------------------------------------------------------------------
  function copyText(text) {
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

  function initCopyLinkButtons() {
    var controls = document.querySelectorAll(".jjis-controls, .ode-controls, [data-deep-link-controls]");
    if (!controls || controls.length === 0) return;

    for (var i = 0; i < controls.length; i++) {
      var ctrl = controls[i];
      if (ctrl.dataset.copyLinkBound === "1") continue;
      ctrl.dataset.copyLinkBound = "1";

      var bar = document.createElement("div");
      bar.className = "dl-share-bar";

      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "export-btn dl-copy-btn";
      btn.setAttribute("aria-label", "Copy direct link to this view");
      btn.textContent = "\uD83D\uDD17 Copy link to this view";

      (function (button) {
        var timer = null;
        button.addEventListener("click", function () {
          var orig = "\uD83D\uDD17 Copy link to this view";
          copyText(window.location.href).then(function () {
            button.textContent = "\u2713 Link copied";
            button.classList.add("is-copied");
            if (timer) clearTimeout(timer);
            timer = setTimeout(function () {
              button.textContent = orig;
              button.classList.remove("is-copied");
            }, 2200);
          });
        });
      })(btn);

      bar.appendChild(btn);
      ctrl.insertAdjacentElement("afterend", bar);
    }
  }

  function boot() {
    try {
      initTabs();
      initFilters();
      initRadiosAndCheckboxes();
      initCopyLinkButtons();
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
