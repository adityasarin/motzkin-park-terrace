/* Fill these in before the page goes live.
   webhookUrl  : the /exec URL of the deployed apps-script/lead-sheet.gs web app
   landingKey  : the LANDING_KEY script property in that project (public by design, see lead-sheet.gs)
   gtmId       : Google Tag Manager container (GA4, Google Ads and the Meta Pixel live inside it) */
window.PT_CONFIG = {
  webhookUrl: "https://script.google.com/macros/s/AKfycbzlZnARjwPkkIgBEQRBUBC86abcu2o1WjM5zvNJDhvyIMOA7Id9XWT9X4jA7WgaSfY3/exec",
  landingKey: "553e093ba047b396949893b5dcb7080923b392ac",
  gtmId: "GTM-P9PL5NXN",
  googleAdsId: "AW-18567320761", // Google tag (gtag.js) for Google Ads; loaded from assets/app.js because the CSP blocks inline scripts
  googleAdsConversion: "AW-18567320761/JlTfCOfixrgdELmpy5VF", // "Submit lead form-AK" conversion; fired on thank-you page load
  clarityId: "zha0422nki", // Microsoft Clarity project; loaded from assets/app.js and assets/thank-you.js
  popupDelayMs: 4000, // lead pop-up opens once per session after this delay
  turnstileSiteKey: "", // optional Cloudflare Turnstile site key; pair with TURNSTILE_SECRET in lead-sheet.gs
  phoneTel: "+919315696236",
  whatsapp: "919315696236",
};
