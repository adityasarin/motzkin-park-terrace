/* Motzkin Park Terrace landing: tracking, attribution, header and dock, floor-plan tabs, video,
   lead forms (main form and pop-up share one submit path). No dependencies. */
(function () {
  "use strict";
  var CFG = window.PT_CONFIG || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var QUEUE_TTL = 24 * 3600 * 1000;
  var store = {
    get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} },
    lget: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    lset: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    ldel: function (k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  function addScript(src) { var s = document.createElement("script"); s.async = true; s.src = src; document.head.appendChild(s); }

  /* ---------- analytics (loaded from here because the CSP blocks inline scripts) ---------- */
  window.dataLayer = window.dataLayer || [];
  function track(name, extra) { window.dataLayer.push(Object.assign({ event: name }, extra || {})); }
  if (CFG.gtmId) {
    window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    addScript("https://www.googletagmanager.com/gtm.js?id=" + encodeURIComponent(CFG.gtmId));
  }
  if (CFG.googleAdsId) {
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", CFG.googleAdsId);
    addScript("https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(CFG.googleAdsId));
  }
  if (CFG.clarityId) { /* Microsoft Clarity, same loader as Microsoft's snippet */
    window.clarity = window.clarity || function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
    addScript("https://www.clarity.ms/tag/" + encodeURIComponent(CFG.clarityId));
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-track]");
    if (a) track(a.getAttribute("data-track"));
  });

  /* ---------- attribution: first touch wins for the session ---------- */
  var params = new URLSearchParams(location.search);
  var KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "fbclid"];
  var attr = {};
  try { attr = JSON.parse(store.get("pt_attr") || "{}"); } catch (e) {}
  if (!attr.landing_page) {
    attr.landing_page = location.origin + location.pathname;
    try { attr.referrer = document.referrer ? new URL(document.referrer).hostname : ""; } catch (e) { attr.referrer = ""; }
  }
  KEYS.forEach(function (k) { if (params.get(k)) attr[k] = params.get(k).slice(0, 200); });
  store.set("pt_attr", JSON.stringify(attr));

  /* ---------- header goes solid after the hero; dock steps aside while the booking form is on screen ---------- */
  var top = $("#top-bar"), dock = $("#dock"), visitForm = $("#lead");
  var ticking = false;
  function frame() {
    ticking = false;
    var y = window.scrollY, vh = window.innerHeight;
    var fr = visitForm ? visitForm.getBoundingClientRect() : null;
    if (top) top.classList.toggle("solid", y > 40);
    if (dock) dock.classList.toggle("away", !!(fr && fr.top < vh * 0.85 && fr.bottom > vh * 0.15));
  }
  function schedule() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  frame();

  /* ---------- floor-plan tabs (WAI-ARIA tabs: arrows move, Enter/click selects) ---------- */
  var tabs = $$(".tab");
  function selectTab(t) {
    tabs.forEach(function (x) {
      var on = x === t;
      x.setAttribute("aria-selected", on ? "true" : "false");
      x.tabIndex = on ? 0 : -1;
      var p = document.getElementById(x.getAttribute("aria-controls"));
      if (p) p.hidden = !on;
    });
    track("plan_tab", { plan: t.textContent });
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { selectTab(t); });
    t.addEventListener("keydown", function (e) {
      var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      var n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); selectTab(n);
    });
  });

  /* ---------- video: the YouTube player loads only when asked for ---------- */
  /* YouTube refuses embeds that arrive without a referrer (player "Error 153"). A page opened
     from disk (file://) cannot send one, so there the play button just opens YouTube instead. */
  var canEmbed = /^https?:$/.test(location.protocol);
  function playerFor(id, title) {
    var f = document.createElement("iframe");
    f.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id) + "?autoplay=1&rel=0&modestbranding=1&playsinline=1&origin=" + encodeURIComponent(location.origin);
    f.title = title || "Video";
    f.allow = "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen";
    f.referrerPolicy = "strict-origin-when-cross-origin";
    f.allowFullscreen = true;
    return f;
  }
  $$("[data-yt]").forEach(function (box) {
    var btn = $(".player__btn", box);
    if (!btn) return;
    btn.addEventListener("click", function (e) {
      if (!canEmbed) return; /* let the link open the video on YouTube */
      e.preventDefault();
      box.appendChild(playerFor(box.getAttribute("data-yt"), box.getAttribute("data-title")));
      btn.remove();
    });
  });
  /* "How it stands today": when a status video ID is set, it replaces the photographs */
  var statusBox = $("[data-status-video]");
  if (statusBox && statusBox.getAttribute("data-status-video")) {
    var sid = statusBox.getAttribute("data-status-video");
    var pl = document.createElement("div");
    pl.className = "player"; pl.setAttribute("data-yt", sid);
    pl.innerHTML = '<a class="player__btn" href="https://youtu.be/' + encodeURIComponent(sid) + '" target="_blank" rel="noopener"><span class="player__icon"><svg class="ico"><use href="#i-play"/></svg></span><span>Play the site video</span></a>';
    var first = $("img", statusBox);
    if (first) { var poster = first.cloneNode(); pl.insertBefore(poster, pl.firstChild); }
    statusBox.innerHTML = ""; statusBox.appendChild(pl);
    $(".player__btn", pl).addEventListener("click", function (e) { if (!canEmbed) return; e.preventDefault(); pl.appendChild(playerFor(sid, "Motzkin Park Terrace site video")); this.remove(); });
  }

  /* ---------- construction reel: cross-fade every 2 s; only while on screen; pausable;
     still image for reduced motion ---------- */
  $$("[data-reel]").forEach(function (reel) {
    var frames = $$(".reel__frames img", reel), btn = $("[data-reel-toggle]", reel);
    if (frames.length < 2 || !btn) return;
    var i = 0, timer = null, visible = false, paused = reduce.matches;
    frames.forEach(function (f, k) { if (k) f.setAttribute("aria-hidden", "true"); });
    function show(n) {
      frames[i].classList.remove("is-on"); frames[i].setAttribute("aria-hidden", "true");
      i = n; frames[i].classList.add("is-on"); frames[i].removeAttribute("aria-hidden");
    }
    function sync() {
      var run = visible && !paused && !document.hidden;
      if (run && !timer) {
        frames.forEach(function (f) { f.loading = "eager"; }); /* fetch the rest once the reel is near */
        timer = setInterval(function () { show((i + 1) % frames.length); }, 2000);
      } else if (!run && timer) { clearInterval(timer); timer = null; }
      btn.setAttribute("aria-pressed", paused ? "true" : "false");
      $("use", btn).setAttribute("href", paused ? "#i-play" : "#i-pause");
      $(".sr", btn).textContent = paused ? "Play slideshow" : "Pause slideshow";
    }
    btn.hidden = false;
    btn.addEventListener("click", function () { paused = !paused; sync(); });
    document.addEventListener("visibilitychange", sync);
    if (reduce.addEventListener) reduce.addEventListener("change", function () { paused = reduce.matches; sync(); });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) { visible = es[0].isIntersecting; sync(); }, { rootMargin: "200px 0px" }).observe(reel);
    } else { visible = true; }
    sync();
  });

  /* ---------- drag row: mouse drag with momentum (touch scrolls natively) ---------- */
  $$("[data-drag]").forEach(function (row) {
    var down = false, sx = 0, sl = 0, lastX = 0, lastT = 0, v = 0;
    row.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      if (e.target.closest("[data-yt]")) return; /* let clicks reach the video card's play button */
      down = true; sx = lastX = e.clientX; sl = row.scrollLeft; lastT = e.timeStamp; v = 0;
      row.setPointerCapture(e.pointerId);
    });
    row.addEventListener("pointermove", function (e) {
      if (!down) return;
      var dx = e.clientX - sx;
      if (Math.abs(dx) > 4) row.classList.add("drag");
      row.scrollLeft = sl - dx;
      var dt = e.timeStamp - lastT;
      if (dt > 0) v = 0.8 * v + 0.2 * ((e.clientX - lastX) / dt);
      lastX = e.clientX; lastT = e.timeStamp;
    });
    function release() {
      if (!down) return;
      down = false; row.classList.remove("drag");
      if (Math.abs(v) > 0.11 && !reduce.matches) row.scrollBy({ left: -v * 420, behavior: "smooth" });
    }
    row.addEventListener("pointerup", release);
    row.addEventListener("pointercancel", release);
    row.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight") row.scrollBy({ left: row.clientWidth * 0.6, behavior: "smooth" });
      if (e.key === "ArrowLeft") row.scrollBy({ left: -row.clientWidth * 0.6, behavior: "smooth" });
    });
  });

  /* ---------- sending, shared by both forms ---------- */
  function send(payload) {
    var ctl = new AbortController(); var to = setTimeout(function () { ctl.abort(); }, 8000);
    /* Apps Script web apps send no CORS headers: text/plain avoids the preflight and no-cors lets the POST through. */
    return fetch(CFG.webhookUrl, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload), keepalive: true, signal: ctl.signal })
      .then(function (r) { clearTimeout(to); return r; }, function (e) { clearTimeout(to); throw e; });
  }
  function readQueue() {
    var q = []; try { q = JSON.parse(store.lget("pt_queue") || "[]"); } catch (e) {}
    var now = Date.now();
    return q.filter(function (x) { return x && x.t && now - x.t < QUEUE_TTL && x.p; });
  }
  function writeQueue(q) { if (q.length) store.lset("pt_queue", JSON.stringify(q.slice(-10))); else store.ldel("pt_queue"); }
  function queue(payload) { var q = readQueue(); q.push({ t: Date.now(), p: payload }); writeQueue(q); }
  function flush() {
    if (!CFG.webhookUrl || !navigator.onLine) return;
    var q = readQueue(); if (!q.length) { writeQueue([]); return; }
    writeQueue([]);
    q.forEach(function (x) { send(x.p).catch(function () { queue(x.p); }); });
  }
  window.addEventListener("online", flush); flush();

  var intentLabels = { visit: "Confirm my visit", brochure: "Send me the brochure", callback: "Call me back" };
  var forms = [];

  function setupForm(form) {
    var submit = $("button[type=submit]", form), status = $(".status", form), label = $(".lbl", submit);
    var visitOnly = $("[data-visit-only]", form);
    var api = { form: form, token: "", jsReady: false };

    function setLabel(text) {
      if (label.textContent === text) return;
      submit.classList.add("swap");
      setTimeout(function () { label.textContent = text; submit.classList.remove("swap"); }, 120);
    }
    api.setLabel = setLabel;
    function intent() { return form.intent.value || "brochure"; }
    function syncIntent() {
      var v = intent();
      if (visitOnly) { var closed = v !== "visit"; visitOnly.toggleAttribute("data-closed", closed); visitOnly.inert = closed; }
      setLabel(has(intentLabels, v) ? intentLabels[v] : "Send");
    }
    api.syncIntent = syncIntent;
    $$("input[type=radio][name=intent]", form).forEach(function (r) { r.addEventListener("change", syncIntent); });

    function gate() { submit.disabled = !(api.jsReady && (!CFG.turnstileSiteKey || api.token)); }
    api.gate = gate;

    function setErr(name, msg) {
      var f = $('[data-field="' + name + '"]', form), e = $('[data-err="' + name + '"]', form);
      if (f) { if (msg) f.setAttribute("data-bad", ""); else f.removeAttribute("data-bad"); }
      if (e) e.textContent = msg || "";
    }
    function normPhone() {
      var cc = form.cc.value, digits = form.phone.value.replace(/[^\d]/g, "");
      if (cc === "+91") { digits = digits.replace(/^0+/, ""); if (digits.length === 12 && digits.indexOf("91") === 0) digits = digits.slice(2); }
      return { cc: cc, digits: digits, full: cc + digits };
    }
    function validate() {
      var ok = true, first = null;
      var name = form.name.value.trim();
      if (!/^[\p{L}\p{M}][\p{L}\p{M} .'’-]{1,79}$/u.test(name)) { setErr("name", "Please enter your name using letters only."); ok = false; first = first || form.name; } else setErr("name");
      var p = normPhone();
      var good = p.cc === "+91" ? /^[6-9]\d{9}$/.test(p.digits) : /^\d{7,14}$/.test(p.digits);
      if (!good) { setErr("phone", p.cc === "+91" ? "Enter a 10-digit mobile number." : "Enter your number without the country code."); ok = false; first = first || form.phone; } else setErr("phone");
      if (!form.consent.checked) { setErr("consent", "Please tick to let us contact you."); ok = false; first = first || form.consent; } else setErr("consent");
      if (first) first.focus();
      return ok;
    }
    ["name", "phone"].forEach(function (n) { form[n].addEventListener("blur", function () { if (form[n].value) validate(); }); });

    var sending = false;
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (sending || submit.disabled) return;
      status.textContent = "";
      if (form.company.value) { location.href = "thank-you.html"; return; } /* honeypot: pretend success */
      if (!validate()) return;
      if (!CFG.webhookUrl) { status.textContent = "Booking is not available right now. Please call +91 93156 96236."; return; }

      var p = normPhone(), it = intent();
      var day = it === "visit" ? (($("input[name=day]:checked", form) || {}).value || "") : "";
      var slot = it === "visit" ? (($("input[name=slot]:checked", form) || {}).value || "") : "";
      var cfgEl = $("input[name=config]:checked", form) || $("input[type=hidden][name=config]", form) || {};
      var eventId = "pt-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      var payload = {
        landing_key: CFG.landingKey || "",
        cf_token: api.token,
        name: form.name.value.trim(),
        phone: p.full,
        config: cfgEl.value || "",
        intent: it,
        visit_date: day,
        source: attr.utm_source || attr.referrer || "landing",
        medium: attr.utm_medium || "",
        campaign: attr.utm_campaign || "",
        gclid: attr.gclid || "",
        fbclid: attr.fbclid || "",
        page: location.pathname,
        landing_page: attr.landing_page,
        notes: [form.id === "lead-pop" && "Pop-up form", slot && "Prefers " + slot.toLowerCase(), attr.utm_content && "content: " + attr.utm_content].filter(Boolean).join("; "),
        event_id: eventId,
        company: "",
      };

      sending = true; submit.disabled = true; setLabel("Sending…"); submit.setAttribute("aria-busy", "true");
      track("lead_submit", { event_id: eventId, lead_intent: it, lead_config: payload.config, lead_form: form.id });
      store.set("pt_last", JSON.stringify({ event_id: eventId, name: payload.name.split(" ")[0], intent: it, day: day, slot: slot }));
      send(payload).then(function () { go(false); }, function () { queue(payload); go(true); });
      function go(queued) { location.href = "thank-you.html" + (queued ? "?queued=1" : ""); }
    });

    syncIntent();
    forms.push(api);
    return api;
  }

  var main = visitForm ? setupForm(visitForm) : null;
  var popForm = $("#lead-pop"), pop = $("#pop");
  var popApi = popForm ? setupForm(popForm) : null;

  if (main) {
    var daysEl = $("#days");
    var iso = function (d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); };
    var wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], mo = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    for (var i = 1; i <= 8; i++) {
      var d = new Date(); d.setDate(d.getDate() + i);
      var l = document.createElement("label"); l.className = "chip";
      var inp = document.createElement("input"); inp.type = "radio"; inp.name = "day"; inp.value = iso(d);
      var sp = document.createElement("span");
      var b = document.createElement("b"); b.textContent = wd[d.getDay()];
      var s = document.createElement("small"); s.textContent = d.getDate() + " " + mo[d.getMonth()];
      sp.appendChild(b); sp.appendChild(s); l.appendChild(inp); l.appendChild(sp); daysEl.appendChild(l);
    }
    var pick = function (want) {
      var pre = want && has(intentLabels, want) && $("input[name=intent][value=" + want + "]", visitForm);
      if (pre && !pre.checked) { pre.checked = true; main.syncIntent(); }
    };
    pick(params.get("intent"));
    /* "Book a visit" buttons open the form on "Visit the site"; the form's own default is a call back */
    $$("a[href='#visit'][data-intent]").forEach(function (a) {
      a.addEventListener("click", function () { pick(a.getAttribute("data-intent")); });
    });
  }

  /* ---------- pop-up: brochure / price buttons, plus one timed prompt per session ---------- */
  var popCopy = {
    brochure: ["Get the brochure and price sheet", "Floor plans, specifications and the price sheet, sent to your WhatsApp."],
    callback: ["Get a call back", "Leave your number and our team will call you."],
  };
  function openPop(intent, config, why) {
    if (!pop || !popForm || pop.open || typeof pop.showModal !== "function") return false;
    var c = popCopy[intent] || popCopy.brochure;
    $("[data-pop-title]", pop).textContent = c[0];
    $("[data-pop-sub]", pop).textContent = c[1];
    popForm.intent.value = has(popCopy, intent) ? intent : "brochure";
    popForm.config.value = config || "";
    popApi.syncIntent();
    pop.showModal();
    track("popup_open", { popup_reason: why || intent });
    return true;
  }
  $$("[data-pop]").forEach(function (b) {
    b.addEventListener("click", function () { openPop(b.getAttribute("data-pop"), b.getAttribute("data-config"), "button"); });
  });
  if (pop) {
    pop.addEventListener("click", function (e) { if (e.target === pop || e.target.closest("[data-close]")) pop.close("dismiss"); });
    pop.addEventListener("close", function () { store.set("pt_pop_seen", "1"); track("popup_close"); });
  }
  /* Timed prompt (to-do 1.1): after 4 s, once per session, never after a lead, never over the booking form. */
  setTimeout(function () {
    if (store.get("pt_pop_seen") || store.get("pt_last")) return;
    var fr = visitForm && visitForm.getBoundingClientRect();
    if (fr && fr.top < window.innerHeight && fr.bottom > 0) return;
    if (document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (openPop("brochure", "", "timer")) store.set("pt_pop_seen", "1");
  }, Number(CFG.popupDelayMs) || 4000);

  /* ---------- optional Turnstile (set turnstileSiteKey in config.js and TURNSTILE_SECRET in the script) ---------- */
  if (CFG.turnstileSiteKey) {
    window.__tsLoaded = function () {
      forms.forEach(function (api) {
        var slot = $(".ts", api.form); if (!slot) return; slot.hidden = false;
        window.turnstile.render(slot, {
          sitekey: CFG.turnstileSiteKey, theme: "light", size: "flexible",
          callback: function (t) { api.token = t; api.gate(); },
          "expired-callback": function () { api.token = ""; api.gate(); },
          "error-callback": function () { api.token = ""; api.gate(); },
        });
      });
    };
    addScript("https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__tsLoaded");
  }

  forms.forEach(function (api) { api.jsReady = true; api.gate(); });
})();
