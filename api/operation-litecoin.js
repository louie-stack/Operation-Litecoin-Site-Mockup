// Operation Litecoin: Core v24 testing reports.
// Validates the form and forwards one row to a Google Sheet through an Apps Script web app.
// Setup and the Apps Script code: features/operation-litecoin/SUBMISSIONS.md.
//
// Environment (Vercel, Production):
//   OPLTC_WEBHOOK_URL  Apps Script web app URL (ends in /exec)
//   OPLTC_SECRET       shared secret, must match SECRET in the Apps Script
// Without both, the endpoint fails closed with a 503 so nothing is silently lost.


const HANDLE = /^@?[A-Za-z0-9_]{1,32}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GH = /^https:\/\/(www\.)?github\.com\/litecoin-project\/litecoin\/(issues|pull)\/\d+(\/?)([#?].*)?$/i;
const AREAS = [
  "Installation, upgrades and compatibility",
  "Wallet functionality and migration",
  "MWEB functionality",
  "Full-node operation and synchronization",
  "RPC and advanced developer testing",
  "Security research, including AI-assisted analysis",
];
const OS = ["Windows", "macOS", "Linux", "Other"];
const OUTCOMES = ["Everything worked as expected", "Some unexpected behavior", "I encountered a bug or failure"];
const YN = ["Yes", "No"];
const ORIGINS = /^https:\/\/(www\.)?litvm\.com$|^https:\/\/[a-z0-9-]+\.vercel\.app$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const LIMIT = { windowMs: 10 * 60 * 1000, max: 5 };
const hits = new Map(); // best effort per warm instance

/* ---------- Litecoin reward address ----------
   Format is deliberately NOT enforced: some valid LTC addresses use unusual formats, and the team
   checks every address on chain before paying (and DMs the participant if it's wrong).
   We only refuse things that would hurt the participant: a recovery phrase or a private key. */
function ltcProblem(v) {
  if (!v) return "Add the Litecoin address you want a reward sent to.";
  if (/\s/.test(v) && v.split(/\s+/).length >= 6) return "That looks like a recovery phrase. Never enter it anywhere. Use a receiving address instead.";
  if (/^[T6][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(v)) return "That looks like a private key. Never share it. Use a receiving address instead.";
  return "";
}

/* ---------- helpers ---------- */
function text(value, max) {
  // strip control characters except newlines/tabs in long text; the Apps Script escapes formula-looking cells
  return String(value == null ? "" : value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, " ").trim().slice(0, max);
}
function line(value, max) {
  return text(value, max).replace(/\s+/g, " ");
}
function handle(value) {
  const v = line(value, 120).replace(/^https?:\/\/(www\.)?(x\.com|twitter\.com|t\.me)\//i, "").replace(/[/?#].*$/, "").replace(/^@/, "");
  return v ? "@" + v : "";
}
function limited(ip, now) {
  const recent = (hits.get(ip) || []).filter((t) => now - t < LIMIT.windowMs);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > LIMIT.max;
}
function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  try { return JSON.parse(req.body || "{}"); } catch { return null; }
}

async function handler(req, res, { fetchImpl = fetch, env = process.env, now = Date.now } = {}) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed." });
  }
  const origin = req.headers.origin;
  if (origin && !ORIGINS.test(origin)) return res.status(403).json({ ok: false, error: "Forbidden." });

  const body = readBody(req);
  if (!body) return res.status(400).json({ ok: false, error: "Invalid request." });

  // honeypot: bots fill the hidden field; pretend success and drop it
  if (line(body.website, 200)) return res.status(200).json({ ok: true });

  const areas = Array.isArray(body.areas) ? body.areas.map((a) => line(a, 80)).filter((a) => AREAS.includes(a)) : [];
  const r = {
    handle: handle(body.handle),
    email: line(body.email, 160),
    ltcAddress: line(body.ltcAddress, 100),
    areas: [...new Set(areas)],
    os: line(body.os, 20),
    osDetail: line(body.osDetail, 120),
    version: line(body.version, 40),
    testing: text(body.testing, 5000),
    outcome: line(body.outcome, 60),
    results: text(body.results, 5000),
    githubReported: line(body.githubReported, 3),
    githubUrl: line(body.githubUrl, 300),
    securityReported: line(body.securityReported, 3),
    securityEmail: line(body.securityEmail, 160),
    links: text(body.links, 2000),
  };
  if (r.githubReported !== "Yes") r.githubUrl = "";
  if (r.securityReported !== "Yes") r.securityEmail = "";

  const bad = (error) => res.status(400).json({ ok: false, error });
  if (!HANDLE.test(r.handle)) return bad("Add your X or Telegram username, like @yourusername.");
  if (r.email && !EMAIL.test(r.email)) return bad("That email address doesn't look right.");
  const ltc = ltcProblem(r.ltcAddress);
  if (ltc) return bad(ltc);
  if (!r.areas.length) return bad("Select at least one area you tested.");
  if (!OS.includes(r.os)) return bad("Choose your operating system.");
  if (r.osDetail.length < 2) return bad("Add your OS version and hardware architecture, or \"Not sure.\"");
  if (!r.version) return bad("Add the Litecoin Core version you tested.");
  if (r.testing.length < 20) return bad("Describe the testing you performed in a little more detail.");
  if (!OUTCOMES.includes(r.outcome)) return bad("Choose the outcome of your testing.");
  if (r.results.length < 20) return bad("Describe your results in a little more detail.");
  if (!YN.includes(r.githubReported)) return bad("Tell us whether you reported a bug on GitHub.");
  if (r.githubReported === "Yes" && !GH.test(r.githubUrl)) return bad("Add the link to your issue in the litecoin-project/litecoin GitHub repository.");
  if (!YN.includes(r.securityReported)) return bad("Tell us whether you privately reported a security vulnerability.");
  if (r.securityReported === "Yes" && !EMAIL.test(r.securityEmail)) return bad("Add the email address you used for your private report.");
  if (body.confirm !== true) return bad("Please confirm the statement at the end of the form.");

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "local";
  if (limited(ip, now())) return res.status(429).json({ ok: false, error: "Too many reports from this connection. Please try again later." });

  const url = env.OPLTC_WEBHOOK_URL;
  const secret = env.OPLTC_SECRET;
  if (!url || !secret) return res.status(503).json({ ok: false, error: "Report submissions are temporarily unavailable. Please try again shortly." });

  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, form: "operation-litecoin", submittedAt: new Date(now()).toISOString(), ...r, areas: r.areas.join("; "), confirmed: "Yes" }),
      redirect: "follow",
      signal: AbortSignal.timeout(10000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok !== true || result.form !== "operation-litecoin") throw new Error("sheet_rejected");
  } catch {
    return res.status(502).json({ ok: false, error: "We could not send your report. Please try again shortly." });
  }
  return res.status(200).json({ ok: true });
}

module.exports = (req, res) => handler(req, res);
module.exports.handler = handler;
module.exports.ltcProblem = ltcProblem;
