/**
 * Motzkin Park Terrace: lead webhook for Google Sheets.
 *
 * Setup
 * 1. Create a Google Sheet with a tab named "Leads".
 * 2. Extensions → Apps Script, paste this file, and save.
 * 3. Project Settings → Script properties: add
 *      SECRET        a long random string (also set as SHEET_WEBHOOK_SECRET in the site's env).
 *                    Required: the endpoint refuses every secret-based request while it is unset.
 *      LANDING_KEY   a second random string for the static page in landing/ (set as landingKey in
 *                    landing/config.js; it is public, so it only unlocks a validated, rate-limited path)
 *      ALERT_EMAILS  comma-separated sales inboxes
 *      CALLMEBOT_PHONE / CALLMEBOT_KEY   optional, for a WhatsApp ping via CallMeBot
 *      TURNSTILE_SECRET   optional, Cloudflare Turnstile secret; when set, landing leads must carry a
 *                    valid token (put the matching site key in landing/config.js as turnstileSiteKey)
 *      TELECRM_ENTERPRISE_ID / TELECRM_TOKEN   TeleCRM workspace ID and an ASYNC-type API token
 *                    (Settings → Website and API). While either is unset, leads go to the sheet only.
 * 4. Deploy → New deployment → Web app: Execute as "Me", Who has access "Anyone".
 *    Copy the /exec URL into SHEET_WEBHOOK_URL. After editing this file, deploy a NEW VERSION of the
 *    same deployment so the URL does not change.
 * 5. Run `setup` once from the editor to write the header row and the status validation, and to
 *    install the 15-minute trigger that retries leads TeleCRM did not accept.
 * 6. Run `testTelecrm` once and check the test leads in TeleCRM (see the comment on that function).
 *    TeleCRM ignores unknown field names, but a known field with a value of the wrong shape makes it
 *    drop the WHOLE lead later, while the API still answers 200. So "sent" in the crm column means
 *    "accepted for processing", not "created"; test every new field before adding it to CRM_FIELDS.
 *
 * Every lead is written to the sheet first (the backup log), then sent to TeleCRM. The "crm" column
 * records the outcome: created / updated / sent, pending, or error#N with the reason.
 *
 * The same URL can receive Google Ads lead-form webhooks (set "google_key" in Ads to SECRET).
 */

const COLUMNS = [
  "timestamp", "name", "phone", "email", "config", "intent", "visit_date",
  "source", "medium", "campaign", "gclid", "fbclid", "page", "landing_page",
  "status", "owner", "next_follow_up", "notes", "event_id", "crm",
];

/**
 * TeleCRM field API names (Fields Settings → Edit → Information). Names marked "create" are fields
 * that do not exist in the workspace yet; until someone creates them, TeleCRM ignores them.
 */
const CRM_FIELDS = {
  name: "name",
  phone: "phone",
  email: "email",
  config: "configuration",          // Configuration (dropdown)
  visit_date: "site_visit_date",    // Site Visit Date (date)
  campaign: "campaign",             // Campaign (text)
  leadSource: "lead_source",        // Lead Source (dropdown)
  project: "interested_project",    // Interested Project (tag)
  intent: "enquiry_type",           // create: Enquiry Type (dropdown)
  source: "utm_source",             // create: UTM Source (text)
  medium: "utm_medium",             // create: UTM Medium (text)
  gclid: "gclid",                   // create: GCLID (text)
  landing_page: "landing_page",     // create: Landing Page (text)
};
const CRM_PROJECT = "Motzkin Park Terrace";
const CRM_INTENTS = { visit: "Site Visit", brochure: "Brochure", callback: "Call Back", "google-lead-form": "Google Lead Form" };
const CRM_MAX_TRIES = 5;
const STATUSES = ["New", "Contacted", "Site Visit Booked", "Visited", "Negotiation", "Booked", "Lost"];

const LANDING_INTENTS = ["visit", "brochure", "callback"];
const LANDING_CONFIGS = ["", "4 BHK", "5 BHK"];
const MAX_CELL = 300;               // longest value kept in any cell
const MAX_LANDING_PER_10_MIN = 40;  // accepted landing leads per 10 minutes, all visitors together
const MAX_ALERTS_PER_HOUR = 20;     // emails / WhatsApp pings per hour; the sheet row is always written

function setup() {
  const sh = sheet_();
  sh.getRange(1, 1, 1, COLUMNS.length).setValues([COLUMNS]).setFontWeight("bold");
  sh.setFrozenRows(1);
  const statusCol = COLUMNS.indexOf("status") + 1;
  const rule = SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).build();
  sh.getRange(2, statusCol, 5000, 1).setDataValidation(rule);
  if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === "retryCrm")) {
    ScriptApp.newTrigger("retryCrm").timeBased().everyMinutes(15).create();
  }
}

/** Someone opening the /exec URL in a browser: answer instead of logging a failed execution. */
function doGet() {
  return json_({ ok: true, service: "lead webhook", accepts: "POST" });
}

function doPost(e) {
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty("SECRET") || "";

  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: "bad_json" });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json_({ ok: false, error: "bad_json" });

  let landing = false;
  if (body.google_key !== undefined) {
    // Google Ads lead form extension payload
    if (!secret || body.google_key !== secret) return json_({ ok: false, error: "forbidden" });
    body = fromGoogleAds_(body);
  } else if (body.landing_key !== undefined) {
    // Static landing page (landing/): the key sits in public HTML, so this path assumes a hostile
    // caller. It whitelists every field, caps lengths, checks a captcha when configured, rate-limits
    // and de-duplicates. The real SECRET is never shipped to a browser.
    const key = props.getProperty("LANDING_KEY") || "";
    if (!key || body.landing_key !== key) return json_({ ok: false, error: "forbidden" });
    if (body.company) return json_({ ok: true }); // honeypot filled: pretend success
    if (!validLanding_(body)) return json_({ ok: false, error: "invalid" });
    if (!captchaOk_(body.cf_token, props)) return json_({ ok: false, error: "captcha" });
    body = cleanLanding_(body);
    landing = true;
  } else if (!secret || body.secret !== secret) {
    return json_({ ok: false, error: "forbidden" });
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return json_({ ok: false, error: "busy" });
  const cache = CacheService.getScriptCache();
  const dupKey = landing ? "lead:" + body.phone + ":" + body.intent : "";
  const crmOn = crmConfigured_(props);
  let rowNum = 0;
  try {
    if (landing) {
      if (counter_(cache, "rl:" + Math.floor(Date.now() / 600000), 700) > MAX_LANDING_PER_10_MIN) {
        return json_({ ok: false, error: "rate_limited" });
      }
      // Same number asking for the same thing in the last 10 minutes is a double tap. A different
      // request (call back, then visit) is a new row.
      if (cache.get(dupKey)) return json_({ ok: true });
    }
    const row = COLUMNS.map((c) => cell_(body[c]));
    if (!row[0]) row[0] = new Date().toISOString();
    const statusIdx = COLUMNS.indexOf("status");
    if (!row[statusIdx]) row[statusIdx] = "New";
    // "pending" until TeleCRM answers: if this run dies mid-call, retryCrm picks the row up.
    row[COLUMNS.indexOf("crm")] = crmOn ? "pending" : "";
    const sh = sheet_();
    sh.appendRow(row);
    rowNum = sh.getLastRow();
    if (landing) cache.put(dupKey, "1", 600); // only after the row exists, so a failed write can be retried
  } finally {
    lock.releaseLock();
  }

  // Outside the lock: a slow TeleCRM must not block other submissions.
  if (crmOn) {
    body.crm = crmPush_(body, props, 1);
    sheet_().getRange(rowNum, COLUMNS.indexOf("crm") + 1).setValue(cell_(body.crm));
  }

  alert_(body, props, cache);
  return json_({ ok: true });
}

/* ---------------- TeleCRM ---------------- */

function crmConfigured_(props) {
  return !!(props.getProperty("TELECRM_ENTERPRISE_ID") && props.getProperty("TELECRM_TOKEN"));
}

/** Map a sheet row object to TeleCRM fields. Empty values are left out so an update never blanks a field. */
function crmFields_(b) {
  const f = {};
  const put = (key, v) => { if (v !== undefined && v !== null && v !== "" && CRM_FIELDS[key]) f[CRM_FIELDS[key]] = v; };
  put("name", String(b.name || "").trim());
  put("phone", String(b.phone || "").replace(/\D/g, "")); // e.g. 919876543210
  // The team types call notes ("RNR", "not interested") into the sheet's email column; a non-address
  // in TeleCRM's email field could make it drop the whole lead, so send only real addresses.
  const email = String(b.email || "").trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) put("email", email);
  put("config", b.config);
  // TeleCRM date fields take epoch milliseconds; ISO strings can be dropped silently.
  if (/^\d{4}-\d{2}-\d{2}$/.test(b.visit_date || "")) put("visit_date", Date.parse(b.visit_date + "T10:00:00+05:30"));
  put("campaign", b.campaign);
  put("leadSource", leadSource_(b));
  // Tag field: a JSON array made TeleCRM drop the whole lead (test 2026-12-02), so send plain text.
  put("project", CRM_PROJECT);
  put("intent", CRM_INTENTS[b.intent] || b.intent);
  put("source", b.source);
  put("medium", b.medium);
  put("gclid", b.gclid);
  put("landing_page", b.landing_page);
  return f;
}

/** A short, stable Lead Source label (dropdown options are created on first use, so keep the set small). */
function leadSource_(b) {
  const s = String(b.source || "").toLowerCase(), m = String(b.medium || "").toLowerCase();
  if (b.intent === "google-lead-form") return "Google Lead Form";
  if (s === "google" && m === "business_profile") return "Google Business Profile";
  if (b.gclid || (s === "google" && /cpc|paid|ads/.test(m))) return "Google Ads";
  if (b.fbclid || /facebook|instagram|^fb$|^ig$|meta/.test(s)) return "Facebook / Instagram";
  return "Website";
}

/**
 * Send one lead to TeleCRM's create-or-update endpoint (matched on phone, so a repeat enquiry updates
 * the same lead). Returns the text for the "crm" column; never throws.
 */
function crmPush_(b, props, attempt) {
  const id = props.getProperty("TELECRM_ENTERPRISE_ID");
  const url = "https://next-api.telecrm.in/enterprise/" + encodeURIComponent(id) + "/autoupdatelead";
  try {
    const res = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + props.getProperty("TELECRM_TOKEN") },
      payload: JSON.stringify({ fields: crmFields_(b) }),
      muteHttpExceptions: true,
    });
    const code = res.getResponseCode();
    const text = res.getContentText() || "";
    if (code >= 200 && code < 300) {
      let r = null;
      try { r = JSON.parse(text); } catch (e) {} // the docs disagree on whether a body comes back
      if (r && r.status === "Error") return "error#" + attempt + ": " + oneLine_(r.errorMessage || "rejected", 150);
      return r && r.status ? String(r.status).toLowerCase() : "sent";
    }
    return "error#" + attempt + ": HTTP " + code + " " + oneLine_(text, 120);
  } catch (err) {
    return "error#" + attempt + ": " + oneLine_(err && err.message, 140);
  }
}

/** Time-driven (every 15 min, installed by setup): resend rows TeleCRM has not accepted yet. */
function retryCrm() {
  const props = PropertiesService.getScriptProperties();
  if (!crmConfigured_(props)) return;
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) return;
  const first = Math.max(2, last - 499); // recent rows only
  const data = sh.getRange(first, 1, last - first + 1, COLUMNS.length).getValues();
  const crmCol = COLUMNS.indexOf("crm");
  const tsCol = COLUMNS.indexOf("timestamp");
  data.forEach((vals, i) => {
    const state = String(vals[crmCol] || "");
    const pending = state === "pending";
    const m = /^error#(\d+)/.exec(state);
    if (!pending && !m) return;
    if (pending && Date.now() - new Date(vals[tsCol]).getTime() < 5 * 60000) return; // still in flight
    const tries = m ? parseInt(m[1], 10) : 0;
    if (tries >= CRM_MAX_TRIES) return;
    const b = {};
    COLUMNS.forEach((c, j) => { b[c] = vals[j] instanceof Date ? Utilities.formatDate(vals[j], "Asia/Kolkata", "yyyy-MM-dd") : String(vals[j]); });
    b.phone = b.phone.replace(/^'/, ""); // cell_ may have escaped a leading +
    b.timestamp = String(vals[tsCol]);
    sh.getRange(first + i, crmCol + 1).setValue(cell_(crmPush_(b, props, tries + 1)));
  });
}

/**
 * Run from the editor. Sends three fake leads, then wait a minute and search TeleCRM for "9000000":
 *   9000000030  every field EXCEPT Interested Project   → open it: an empty field = wrong API name
 *   9000000031  name + phone + Interested Project as text  (what the live code sends)
 *   9000000032  name + phone + Interested Project as a list (the format that failed; control)
 * The Async API answers before it processes the lead, so "arrived or not" is the only real signal.
 */
function testTelecrm() {
  const props = PropertiesService.getScriptProperties();
  if (!crmConfigured_(props)) throw new Error("Set TELECRM_ENTERPRISE_ID and TELECRM_TOKEN first.");
  const b = {
    name: "API Test", phone: "+919000000030", email: "test@example.com", config: "4 BHK",
    intent: "visit", visit_date: Utilities.formatDate(new Date(Date.now() + 2 * 864e5), "Asia/Kolkata", "yyyy-MM-dd"),
    source: "google", medium: "business_profile", campaign: "api-test", gclid: "test-gclid",
    landing_page: "https://motzkingroup.com/?utm_source=google",
  };
  const all = crmFields_(b);
  const proj = CRM_FIELDS.project;
  const noProject = Object.assign({}, all, { [CRM_FIELDS.name]: "API Test 30 (all but project)" });
  delete noProject[proj];
  const cases = [
    noProject,
    { [CRM_FIELDS.name]: "API Test 31 (project as text)", [CRM_FIELDS.phone]: "919000000031", [proj]: CRM_PROJECT },
    { [CRM_FIELDS.name]: "API Test 32 (project as list)", [CRM_FIELDS.phone]: "919000000032", [proj]: [CRM_PROJECT] },
  ];
  cases.forEach((fields) => {
    const r = crmSendRaw_(fields, props);
    Logger.log(fields[CRM_FIELDS.phone].slice(2) + "  sent " + JSON.stringify(fields) + "\n   →  HTTP " + r.code + "  body: [" + r.text.slice(0, 300) + "]");
  });
}

function crmSendRaw_(fields, props) {
  const id = props.getProperty("TELECRM_ENTERPRISE_ID");
  const res = UrlFetchApp.fetch("https://next-api.telecrm.in/enterprise/" + encodeURIComponent(id) + "/autoupdatelead", {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + props.getProperty("TELECRM_TOKEN") },
    payload: JSON.stringify({ fields: fields }),
    muteHttpExceptions: true,
  });
  return { code: res.getResponseCode(), text: res.getContentText() || "" };
}

/** Old ladder test, kept for diagnosing a future field: each next number adds one more field. */
function testTelecrmLadder() {
  const props = PropertiesService.getScriptProperties();
  if (!crmConfigured_(props)) throw new Error("Set TELECRM_ENTERPRISE_ID and TELECRM_TOKEN first.");
  const b = {
    name: "API Test Lead", phone: "+919000000001", email: "test@example.com", config: "4 BHK",
    intent: "visit", visit_date: Utilities.formatDate(new Date(Date.now() + 2 * 864e5), "Asia/Kolkata", "yyyy-MM-dd"),
    source: "google", medium: "business_profile", campaign: "api-test", gclid: "test-gclid",
    landing_page: "https://motzkingroup.com/?utm_source=google",
  };
  const all = crmFields_(b);
  const extra = Object.keys(all).filter((k) => k !== CRM_FIELDS.name && k !== CRM_FIELDS.phone);
  const id = props.getProperty("TELECRM_ENTERPRISE_ID");
  const url = "https://next-api.telecrm.in/enterprise/" + encodeURIComponent(id) + "/autoupdatelead";
  Logger.log("Enterprise ID: [" + id + "]  token length: " + (props.getProperty("TELECRM_TOKEN") || "").length);

  for (let i = 0; i <= extra.length; i++) {
    const phone = "91" + String(9000000010 + i);
    const fields = { [CRM_FIELDS.name]: "API Test " + (10 + i), [CRM_FIELDS.phone]: phone };
    extra.slice(0, i).forEach((k) => { fields[k] = all[k]; });
    const res = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + props.getProperty("TELECRM_TOKEN") },
      payload: JSON.stringify({ fields: fields }),
      muteHttpExceptions: true,
    });
    Logger.log(phone.slice(2) + (i ? " adds " + extra[i - 1] + "=" + JSON.stringify(all[extra[i - 1]]) : " name+phone only") +
      "  →  HTTP " + res.getResponseCode() + "  body: [" + res.getContentText().slice(0, 300) + "]");
  }
}

/** Landing payload is acceptable only if every field is the shape the page actually sends. */
function validLanding_(b) {
  const str = (v) => typeof v === "string";
  if (!str(b.name) || !/^[\p{L}\p{M}][\p{L}\p{M} .'’-]{1,79}$/u.test(b.name.trim())) return false;
  if (!str(b.phone) || !/^\+\d{8,16}$/.test(b.phone)) return false;
  if (LANDING_INTENTS.indexOf(b.intent) < 0) return false;
  if (LANDING_CONFIGS.indexOf(b.config === undefined ? "" : b.config) < 0) return false;
  if (b.visit_date !== undefined && b.visit_date !== "" && !(str(b.visit_date) && /^\d{4}-\d{2}-\d{2}$/.test(b.visit_date))) return false;
  return true;
}

/** Rebuild the row from scratch: only known keys, server timestamp, control characters removed. */
function cleanLanding_(b) {
  const t = (v) => (typeof v === "string" ? v : "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 200);
  return {
    timestamp: new Date().toISOString(),
    name: t(b.name),
    phone: b.phone,
    email: "",
    config: b.config || "",
    intent: b.intent,
    visit_date: b.visit_date || "",
    source: t(b.source) || "landing",
    medium: t(b.medium),
    campaign: t(b.campaign),
    gclid: t(b.gclid),
    fbclid: t(b.fbclid),
    page: t(b.page),
    landing_page: t(b.landing_page),
    status: "New",
    notes: t(b.notes),
    event_id: t(b.event_id),
  };
}

/** Optional Cloudflare Turnstile check. Skipped while TURNSTILE_SECRET is not set. */
function captchaOk_(token, props) {
  const secret = props.getProperty("TURNSTILE_SECRET");
  if (!secret) return true;
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const res = UrlFetchApp.fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "post",
      payload: { secret: secret, response: token },
      muteHttpExceptions: true,
    });
    return JSON.parse(res.getContentText()).success === true;
  } catch (err) {
    return false;
  }
}

/** Increment a short-lived counter and return the new value. Call inside the script lock. */
function counter_(cache, key, ttl) {
  const n = (parseInt(cache.get(key), 10) || 0) + 1;
  cache.put(key, String(n), ttl);
  return n;
}

/** Spreadsheet-safe cell: capped, and a leading = + - @ can never become a formula. */
function cell_(v) {
  let s = v === undefined || v === null ? "" : String(v);
  if (s.length > MAX_CELL) s = s.slice(0, MAX_CELL);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function fromGoogleAds_(p) {
  const get = (id) => ((p.user_column_data || []).find((c) => c.column_id === id) || {}).string_value || "";
  return {
    timestamp: new Date().toISOString(),
    name: get("FULL_NAME"),
    phone: get("PHONE_NUMBER"),
    email: get("EMAIL"),
    intent: "google-lead-form",
    source: "google",
    medium: "lead-form",
    campaign: String(p.campaign_id || ""),
    gclid: p.gcl_id || "",
    status: "New",
  };
}

function oneLine_(v, max) {
  return String(v === undefined || v === null ? "" : v).replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max || 120);
}

function alert_(b, props, cache) {
  // Cap alerts so a flood of leads cannot exhaust the daily mail quota or bury real ones.
  const sent = counter_(cache, "al:" + Math.floor(Date.now() / 3600000), 3700);
  const to = props.getProperty("ALERT_EMAILS");
  if (sent > MAX_ALERTS_PER_HOUR + 1) return;
  if (sent === MAX_ALERTS_PER_HOUR + 1) {
    if (to) MailApp.sendEmail(to, "Lead alerts paused for this hour", "More than " + MAX_ALERTS_PER_HOUR + " leads arrived in an hour. They are all in the Leads sheet; alerts resume next hour. If this is unexpected, check the sheet for spam.");
    return;
  }

  const subject = `New lead: ${oneLine_(b.name, 60)} (${oneLine_(b.config, 10) || "type not chosen"}, ${oneLine_(b.intent, 20)})`;
  const text = [
    `Name: ${oneLine_(b.name)}`,
    `Phone: ${oneLine_(b.phone, 20)}`,
    `Email: ${oneLine_(b.email) || "-"}`,
    `Wants: ${oneLine_(b.intent, 20)}${b.visit_date ? " on " + oneLine_(b.visit_date, 10) : ""}`,
    `Villa: ${oneLine_(b.config, 10) || "-"}`,
    `Source: ${oneLine_(b.source, 60) || "-"} / ${oneLine_(b.medium, 60) || "-"} / ${oneLine_(b.campaign, 60) || "-"}`,
    `Notes: ${oneLine_(b.notes) || "-"}`,
    `Page: ${oneLine_(b.page) || "-"}`,
    `TeleCRM: ${oneLine_(b.crm, 160) || "not connected"}`,
    "",
    String(b.crm || "").indexOf("error") === 0
      ? "TeleCRM did NOT accept this lead (it will retry every 15 minutes). Call within 5 minutes; the lead is safe in the sheet."
      : "Call within 5 minutes. Then update the status in TeleCRM.",
  ].join("\n");
  if (to) MailApp.sendEmail(to, subject, text);

  const phone = props.getProperty("CALLMEBOT_PHONE");
  const key = props.getProperty("CALLMEBOT_KEY");
  if (phone && key) {
    const msg = encodeURIComponent(`${subject}\n${oneLine_(b.phone, 20)}`);
    UrlFetchApp.fetch(`https://api.callmebot.com/whatsapp.php?phone=${phone}&text=${msg}&apikey=${key}`, { muteHttpExceptions: true });
  }
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName("Leads") || ss.insertSheet("Leads");
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
