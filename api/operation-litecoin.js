// Operation Litecoin: Core v24 testing reports.
// Validates the form and forwards one row to a Google Sheet through an Apps Script web app.
// Setup and the Apps Script code: features/operation-litecoin/SUBMISSIONS.md.
//
// Environment (Vercel, Production):
//   OPLTC_WEBHOOK_URL  Apps Script web app URL (ends in /exec)
//   OPLTC_SECRET       shared secret, must match SECRET in the Apps Script
// Without both, the endpoint fails closed with a 503 so nothing is silently lost.

const { createHash } = require("node:crypto");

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

/* ---------- Litecoin mainnet address checks (transparent only) ---------- */
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58check(addr) {
  let n = 0n;
  for (const ch of addr) {
    const i = B58.indexOf(ch);
    if (i < 0) return null;
    n = n * 58n + BigInt(i);
  }
  let hex = n.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  let bytes = Buffer.from(hex, "hex");
  const zeros = addr.match(/^1*/)[0].length;
  bytes = Buffer.concat([Buffer.alloc(zeros), bytes]);
  if (bytes.length !== 25) return null;
  const body = bytes.subarray(0, 21);
  const sum = createHash("sha256").update(createHash("sha256").update(body).digest()).digest().subarray(0, 4);
  return sum.equals(bytes.subarray(21)) ? body[0] : null;
}
const BECH = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
function polymod(values) {
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= G[i];
  }
  return chk >>> 0;
}
function bech32ok(addr) {
  const a = addr.toLowerCase();
  if (addr !== a && addr !== addr.toUpperCase()) return false;
  const pos = a.lastIndexOf("1");
  const hrp = a.slice(0, pos);
  if (hrp !== "ltc") return false;
  const data = [...a.slice(pos + 1)].map((c) => BECH.indexOf(c));
  if (data.length < 7 || data.some((d) => d < 0)) return false;
  const expand = [...hrp].map((c) => c.charCodeAt(0) >> 5).concat([0], [...hrp].map((c) => c.charCodeAt(0) & 31));
  const check = polymod(expand.concat(data));
  const version = data[0];
  // witness v0 uses bech32 (const 1), v1+ uses bech32m
  if (version === 0 && check !== 1) return false;
  if (version !== 0 && check !== 0x2bc830a3) return false;
  const progLen = Math.floor(((data.length - 7) * 5) / 8);
  if (version === 0 && progLen !== 20 && progLen !== 32) return false;
  if (version > 16 || progLen < 2 || progLen > 40) return false;
  return true;
}
function ltcProblem(v) {
  if (!v) return "Add the Litecoin address you want a reward sent to.";
  if (/^ltcmweb1/i.test(v)) return "MWEB addresses are not accepted. Use a standard, transparent Litecoin address.";
  if (/^tltc1|^tmweb1|^[mnQ2]/.test(v)) return "That looks like a testnet address. Use a Litecoin mainnet receiving address.";
  if (/^ltc1/i.test(v)) return bech32ok(v) ? "" : "That Litecoin address doesn't check out. Copy it again from your wallet.";
  if (/^[LM3]/.test(v)) {
    const version = base58check(v);
    // 0x30 = L (P2PKH), 0x32 = M (P2SH), 0x05 = legacy 3 (P2SH)
    return version === 0x30 || version === 0x32 || version === 0x05 ? "" : "That Litecoin address doesn't check out. Copy it again from your wallet.";
  }
  return "Enter a Litecoin mainnet receiving address (starting ltc1, L or M).";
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
