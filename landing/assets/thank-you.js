(function () {
  var $ = function (s) { return document.querySelector(s); };
  var last = {}; try { last = JSON.parse(sessionStorage.getItem("pt_last") || "{}"); } catch (e) {}
  if (last.name) $("#ty-name").textContent = ", " + last.name;
  var msg = {
    brochure: "We will send the brochure, floor plans and price sheet to your WhatsApp shortly, and call if you have questions.",
    callback: "We have your number and will call you back shortly.",
  };
  if (msg[last.intent]) $("#ty-msg").textContent = msg[last.intent];
  if (last.intent === "visit" && last.day) {
    var d = new Date(last.day + "T00:00:00");
    var s = $("#ty-slot"); s.hidden = false;
    s.textContent = "Your preferred day: " + d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" }) + (last.slot ? ", " + last.slot.toLowerCase() : "") + ".";
  }
  if (new URLSearchParams(location.search).get("queued")) {
    $("#ty-msg").textContent = "We could not reach our system just now, so your details are held on this phone for up to 24 hours and will be sent again when you next open the page. To be sure, please call or message us.";
  }
  window.dataLayer = window.dataLayer || [];
  var cfg = window.PT_CONFIG || {};
  function addScript(src) { var g = document.createElement("script"); g.async = true; g.src = src; document.head.appendChild(g); }
  if (cfg.gtmId) { window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" }); addScript("https://www.googletagmanager.com/gtm.js?id=" + encodeURIComponent(cfg.gtmId)); }
  if (cfg.googleAdsId) {
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", cfg.googleAdsId);
    addScript("https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(cfg.googleAdsId));
    /* Google Ads conversion "Submit lead form-AK": same snippet Google gave, kept here because the CSP blocks inline scripts.
       transaction_id lets Google drop duplicates if the thank-you page is reloaded. */
    if (cfg.googleAdsConversion) {
      var conv = { send_to: cfg.googleAdsConversion, value: 1.0, currency: "INR" };
      if (last.event_id) conv.transaction_id = last.event_id;
      window.gtag("event", "conversion", conv);
    }
  }
  if (cfg.clarityId) {
    window.clarity = window.clarity || function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
    addScript("https://www.clarity.ms/tag/" + encodeURIComponent(cfg.clarityId));
  }
  /* The Meta Pixel Lead event fires from GTM on this event; event_id matches the one sent with the lead. */
  window.dataLayer.push({ event: "lead_thankyou", event_id: last.event_id || "", lead_intent: last.intent || "" });
})();
