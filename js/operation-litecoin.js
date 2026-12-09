/* Operation Litecoin page: reveals, testing-area index, nav tuck, and the report form.
   Field rules here are mirrored in api/operation-litecoin.js (the API is the authority). */
(function () {
  "use strict";
  var doc = document.documentElement;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  doc.classList.add("ol-js");

  /* ---------- reveals ---------- */
  var revealables = document.querySelectorAll(".rv, .ol-timeline");
  if ("IntersectionObserver" in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    revealables.forEach(function (el) { io.observe(el); });
  } else {
    revealables.forEach(function (el) { el.classList.add("in"); });
  }

  /* ---------- nav tucks away on scroll down, returns on scroll up ---------- */
  var nav = document.querySelector(".nav-wrap");
  var lastY = window.scrollY, ticking = false;
  window.addEventListener("scroll", function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      var y = window.scrollY;
      if (nav && !document.querySelector(".w-nav-overlay[style*='block']")) {
        nav.classList.toggle("ol-nav-tucked", y > 120 && y > lastY);
      }
      lastY = y;
      ticking = false;
    });
  }, { passive: true });

  /* ---------- testing areas: tabs (all panels stay visible without JS) ---------- */
  var tablist = document.querySelector(".ol-tabs");
  if (tablist) {
    var tabs = Array.prototype.slice.call(tablist.querySelectorAll("[role='tab']"));
    var panels = tabs.map(function (t) { return document.getElementById(t.getAttribute("aria-controls")); });
    var ink = tablist.querySelector(".ol-tab-ink");
    function placeInk(t) {
      if (!ink || !t) return;
      ink.style.width = t.offsetWidth + "px";
      ink.style.transform = "translateX(" + t.offsetLeft + "px)";
    }
    function select(i, focus) {
      tabs.forEach(function (t, k) {
        var on = k === i;
        t.setAttribute("aria-selected", on ? "true" : "false");
        t.tabIndex = on ? 0 : -1;
        panels[k].hidden = !on;
        panels[k].classList.toggle("is-on", on);
      });
      placeInk(tabs[i]);
      if (focus) tabs[i].focus();
      if (tabs[i].scrollIntoView && tablist.scrollWidth > tablist.clientWidth) {
        tablist.scrollTo({ left: tabs[i].offsetLeft - 16, behavior: "smooth" });
      }
    }
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { select(i); });
      t.addEventListener("keydown", function (e) {
        var n = tabs.length, k = -1;
        if (e.key === "ArrowRight" || e.key === "ArrowDown") k = (i + 1) % n;
        else if (e.key === "ArrowLeft" || e.key === "ArrowUp") k = (i - 1 + n) % n;
        else if (e.key === "Home") k = 0;
        else if (e.key === "End") k = n - 1;
        if (k > -1) { e.preventDefault(); select(k, true); }
      });
    });
    document.documentElement.classList.add("ol-tabs-on");
    function edge() { tablist.classList.toggle("is-end", tablist.scrollLeft + tablist.clientWidth >= tablist.scrollWidth - 4); tablist.classList.toggle("is-mid", tablist.scrollLeft > 4); }
    tablist.addEventListener("scroll", edge, { passive: true });
    window.addEventListener("resize", edge);
    setTimeout(edge, 50);
    select(0);
    window.addEventListener("resize", function () {
      placeInk(tabs.filter(function (t) { return t.getAttribute("aria-selected") === "true"; })[0]);
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { select(tabs.findIndex(function (t) { return t.getAttribute("aria-selected") === "true"; })); });
  }

  /* ---------- download picker: every "Download" link opens a per-OS dialog (link stays as the no-JS fallback) ---------- */
  var dl = document.getElementById("ol-dl");
  if (dl && typeof dl.showModal === "function") {
    var ua = navigator.userAgent || "";
    var plat = ((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "").toLowerCase();
    var mobile = /Android|iPhone|iPad|iPod/i.test(ua) || (/mac/.test(plat) && navigator.maxTouchPoints > 1);
    var os = mobile ? "" : /win/.test(plat) ? "win" : /mac/.test(plat) ? "mac" : /linux|x11|cros/.test(plat) ? "linux" : "";
    if (os) {
      var mine = dl.querySelector('.ol-dl-os[data-os="' + os + '"]');
      if (mine) mine.classList.add("is-yours");
      dl.classList.add("has-yours");
    }
    var opener = null;
    var lenisStop = function (on) { var l = window.olLenis; if (l) { if (on) l.stop(); else l.start(); } };
    var closeDl = function () { if (dl.open) dl.close(); };
    document.querySelectorAll("[data-ol-dl]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
        e.preventDefault();
        opener = a;
        dl.showModal();
        doc.classList.add("ol-dl-open");
        lenisStop(true);
        var first = dl.querySelector(".ol-dl-os.is-yours .ol-dl-file") || dl.querySelector(".ol-dl-close");
        if (first) first.focus({ preventScroll: true });
      });
    });
    dl.addEventListener("close", function () {
      doc.classList.remove("ol-dl-open");
      lenisStop(false);
      if (opener) opener.focus({ preventScroll: true });
    });
    dl.querySelector(".ol-dl-close").addEventListener("click", closeDl);
    dl.addEventListener("click", function (e) { if (e.target === dl) closeDl(); });
  }

  /* ---------- form ---------- */
  var form = document.getElementById("ol-form");
  if (!form) return;
  var done = document.getElementById("ol-done");
  var status = form.querySelector(".ol-form-status");
  var button = form.querySelector(".ol-btn-submit");
  var endpoint = "/api/operation-litecoin";
  var tried = false;

  var HANDLE = /^@?[A-Za-z0-9_]{1,32}$/;
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var GH = /^https:\/\/(www\.)?github\.com\/litecoin-project\/litecoin\/(issues|pull)\/\d+(\/?)([#?].*)?$/i;

  function val(name) {
    var el = form.elements[name];
    if (!el) return "";
    if (el instanceof RadioNodeList) return el.value || "";
    return (el.value || "").trim();
  }
  function areasChosen() {
    return Array.prototype.slice.call(form.querySelectorAll("input[name='areas']:checked")).map(function (i) { return i.value; });
  }
  function cleanHandle(v) {
    return v.replace(/^https?:\/\/(www\.)?(x\.com|twitter\.com|t\.me)\//i, "").replace(/[/?#].*$/, "").replace(/^@/, "");
  }

  /* Address format is deliberately not enforced (some valid LTC addresses look unusual; the team
     checks each one on chain before paying). Only block a recovery phrase or a private key. */
  function ltcProblem(raw) {
    var v = raw.trim();
    if (!v) return "Add the Litecoin address you want a reward sent to.";
    if (/\s/.test(v) && v.split(/\s+/).length >= 6) return "That looks like a recovery phrase. Never enter it anywhere. Use a receiving address instead.";
    if (/^[T6][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(v)) return "That looks like a private key. Never share it. Use a receiving address instead.";
    return "";
  }

  var checks = [
    { field: "ol-handle", test: function () { var h = cleanHandle(val("handle")); return HANDLE.test(h) ? "" : "Add your X or Telegram username, like @yourusername."; } },
    { field: "ol-email", test: function () { var e = val("email"); return !e || EMAIL.test(e) ? "" : "That email address doesn't look right."; } },
    { field: "ol-ltc", test: function () { return ltcProblem(val("ltcAddress")); } },
    { field: "ol-areas-field", test: function () { return areasChosen().length ? "" : "Select at least one area you tested."; } },
    { field: "ol-os-field", test: function () { return val("os") ? "" : "Choose your operating system."; } },
    { field: "ol-osdetail", test: function () { return val("osDetail").length >= 2 ? "" : "Add your OS version and hardware architecture, or \"Not sure.\""; } },
    { field: "ol-version", test: function () { return val("version") ? "" : "Add the Litecoin Core version you tested."; } },
    { field: "ol-testing", test: function () { return val("testing").length >= 20 ? "" : "Describe the testing you performed in a little more detail."; } },
    { field: "ol-outcome-field", test: function () { return val("outcome") ? "" : "Choose the outcome of your testing."; } },
    { field: "ol-results", test: function () { return val("results").length >= 20 ? "" : "Describe your results in a little more detail."; } },
    { field: "ol-gh-field", test: function () {
      var r = val("githubReported");
      if (!r) return "Choose Yes or No.";
      if (r === "Yes" && !GH.test(val("githubUrl"))) return "Add the link to your issue in the litecoin-project/litecoin GitHub repository.";
      return "";
    } },
    { field: "ol-sec-field", test: function () {
      var r = val("securityReported");
      if (!r) return "Choose Yes or No.";
      if (r === "Yes" && !EMAIL.test(val("securityEmail"))) return "Add the email address you used for your private report.";
      return "";
    } },
    { field: "ol-confirm-field", test: function () { return form.elements.confirm.checked ? "" : "Please confirm the statement above to submit."; } }
  ];

  function setError(id, msg) {
    var box = document.getElementById(id);
    if (!box) return;
    if (box.matches("input, textarea")) box = box.closest(".ol-field");
    var err = box.querySelector(":scope > .ol-err");
    box.classList.toggle("is-bad", !!msg);
    var reveal = box.querySelector(".ol-reveal:not([hidden])");
    if (reveal) reveal.classList.toggle("is-bad", !!msg && /link|email address you used/.test(msg));
    if (msg) {
      if (!err) { err = document.createElement("span"); err.className = "ol-err"; box.appendChild(err); }
      err.textContent = msg;
    } else if (err) {
      err.remove();
    }
    var input = box.querySelector("input:not([type='checkbox']):not([type='radio']), textarea");
    if (input) input.setAttribute("aria-invalid", msg ? "true" : "false");
  }

  function validate() {
    var first = null;
    checks.forEach(function (c) {
      var msg = c.test();
      setError(c.field, msg);
      if (msg && !first) first = c.field;
    });
    return first;
  }

  /* conditional follow-ups */
  function syncReveals() {
    form.querySelectorAll(".ol-reveal[data-when]").forEach(function (r) {
      var parts = r.getAttribute("data-when").split("=");
      var show = val(parts[0]) === parts[1];
      r.hidden = !show;
      var input = r.querySelector("input");
      if (input) input.required = show;
    });
  }
  form.addEventListener("change", function () { syncReveals(); if (tried) validate(); });
  form.addEventListener("input", function () { if (tried) validate(); });
  syncReveals();

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    tried = true;
    status.textContent = "";
    var first = validate();
    if (first) {
      status.textContent = "Please check the highlighted fields.";
      var el = document.getElementById(first);
      if (window.olScrollTo) window.olScrollTo(el, -window.innerHeight / 3);
      else el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      var focusable = el.matches("input, textarea") ? el : el.querySelector("input, textarea");
      if (focusable) setTimeout(function () { focusable.focus({ preventScroll: true }); }, reduce ? 0 : 450);
      return;
    }

    var payload = {
      website: val("website"),
      handle: "@" + cleanHandle(val("handle")),
      email: val("email"),
      ltcAddress: val("ltcAddress"),
      areas: areasChosen(),
      os: val("os"),
      osDetail: val("osDetail"),
      version: val("version"),
      testing: val("testing"),
      outcome: val("outcome"),
      results: val("results"),
      githubReported: val("githubReported"),
      githubUrl: val("githubReported") === "Yes" ? val("githubUrl") : "",
      securityReported: val("securityReported"),
      securityEmail: val("securityReported") === "Yes" ? val("securityEmail") : "",
      links: val("links"),
      confirm: form.elements.confirm.checked
    };

    button.disabled = true;
    form.classList.add("is-sending");
    button.querySelector(".ol-btn-label").textContent = "Submitting…";

    fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (res) { return res.json().catch(function () { return {}; }).then(function (data) { return { ok: res.ok && data.ok === true, data: data }; }); })
      .then(function (r) {
        if (!r.ok) throw new Error((r.data && r.data.error) || "We could not send your report. Please try again shortly.");
        form.hidden = true;
        done.hidden = false;
        if (window.olScrollTo) window.olScrollTo(done, -140);
        else window.scrollTo({ top: done.getBoundingClientRect().top + window.scrollY - 140, behavior: reduce ? "auto" : "smooth" });
        done.focus({ preventScroll: true });
      })
      .catch(function (err) {
        status.textContent = err && err.message ? err.message : "We could not send your report. Please try again shortly.";
      })
      .then(function () {
        button.disabled = false;
        form.classList.remove("is-sending");
        button.querySelector(".ol-btn-label").textContent = "Submit Testing Report";
      });
  });
})();
