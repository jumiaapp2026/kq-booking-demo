"use strict";
/*
  Kenya Airways booking demo – tiny Node server (no npm dependencies).

    node server.js            -> http://localhost:3000
    PORT=4000 node server.js  -> another port

  Flow:  booking page  --POST /api/search-->  server stores the search
         --redirect-->  /flight-selection?id=...  (server fills the page with that search's flights)
*/
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const zlib = require("zlib");
const engine = require("./lib/flights");
const PORT = +process.env.PORT || 3000;
const ROOT = __dirname;
const Rules = require("./public/rules.js");           /* same validation rules the browser uses */
const COUNTRIES = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "countries.json"), "utf8"));
const COUNTRY_SET = new Set(COUNTRIES.map((c) => c.c));
const PROGRAM_SET = new Set(Rules.PROGRAMS.map((p) => p.id));
const PUBLIC = path.join(ROOT, "public");
const VIEWS = path.join(ROOT, "views");
const LOG = path.join(ROOT, "data", "search-log.jsonl");
const TTL = 24 * 60 * 60 * 1000;

/* ---------- in-memory search store ---------- */
const searches = new Map();
setInterval(() => { const now = Date.now(); for (const [id, s] of searches) if (now - s.created > TTL) searches.delete(id); }, 60 * 60 * 1000).unref();

function createSearch(value) {
  const id = crypto.randomBytes(6).toString("hex");
  const s = { id, created: Date.now(), ...value, selections: [] };
  searches.set(id, s);
  fs.appendFile(LOG, JSON.stringify({ at: new Date().toISOString(), id, trip: s.trip, legs: s.legs, pax: s.pax, cabin: s.cabin }) + "\n", () => {});
  return s;
}

/* ---------- helpers ---------- */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };
const viewCache = {};
function view(name) {
  const file = path.join(VIEWS, name), m = fs.statSync(file).mtimeMs;
  if (!viewCache[name] || viewCache[name].m !== m) viewCache[name] = { m, html: fs.readFileSync(file, "utf8") };
  return viewCache[name].html;
}
/* ---------- compression ---------- */
const packedCache = new Map();               /* only for content that rarely changes */
function pack(body, enc, key) {
  const hit = key && packedCache.get(key + enc);
  if (hit && hit.body === body) return hit.out;
  const out = enc === "br"
    ? zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })
    : zlib.gzipSync(body, { level: 6 });
  if (key) packedCache.set(key + enc, { body, out });
  return out;
}
function send(res, code, body, type, extra, key) {
  const headers = Object.assign({ "Content-Type": type || "text/plain; charset=utf-8", "Cache-Control": "no-store" }, extra || {});
  const accepts = String(res.req.headers["accept-encoding"] || "");
  const enc = /\bbr\b/.test(accepts) ? "br" : /\bgzip\b/.test(accepts) ? "gzip" : "";
  if (enc && body && body.length > 1024 && /text|javascript|json|svg/.test(headers["Content-Type"])) {
    body = pack(body, enc, key);
    headers["Content-Encoding"] = enc;
    headers["Vary"] = "Accept-Encoding";
  }
  res.writeHead(code, headers);
  res.end(body);
}
const json = (res, code, obj) => send(res, code, JSON.stringify(obj), MIME[".json"]);
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > 64 * 1024) { reject(new Error("Body too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); } catch (e) { reject(new Error("Invalid JSON")); } });
    req.on("error", reject);
  });
}
const scriptJson = (o) => JSON.stringify(o).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

function selectionsFor(s) {
  return s.legs.map((l, i) => {
    const sel = s.selections[i]; if (!sel) return null;
    const f = engine.flightsFor(l.from, l.to, sel.date)[sel.idx];
    return { f, k: sel.cabin, price: sel.cabin === "business" ? f.biz : f.eco };
  });
}

/* ---------- pages ---------- */
function flightSelectionPage(res, s) {
  const sels = selectionsFor(s);
  let cur = sels.findIndex((x) => !x); if (cur < 0) cur = s.legs.length - 1;
  const state = {
    id: s.id, trip: s.trip, legs: s.legs, pax: s.pax, cabin: s.cabin,
    airports: engine.airportsFor(s.legs.flatMap((l) => [l.from, l.to])),
    cur, selections: sels, initial: engine.legData(s, cur),
  };
  const html = view("flight-selection.html")
    .replace("<!--KQ_HEAD-->", '<style>html:not(.kq-ready) app{visibility:hidden}</style><link rel="stylesheet" href="/assets/results.css">')
    .replace("<!--KQ_BODY-->", "<script>window.__KQ__=" + scriptJson(state) + ";</script><script src=\"/assets/results.js\"></script>");
  send(res, 200, html, MIME[".html"]);
}

function travelerPage(res, s) {
  const state = {
    id: s.id, trip: s.trip, legs: s.legs, pax: s.pax,
    airports: engine.airportsFor(s.legs.flatMap((l) => [l.from, l.to])),
    countries: COUNTRIES, today: engine.iso(engine.today()),
    saved: s.travelers || null, booking: s.booking || null,
  };
  const html = view("traveler.html")
    .replace("<!--KQ_HEAD-->", '<style>html:not(.kq-ready) app{visibility:hidden}</style><link rel="stylesheet" href="/assets/results.css"><link rel="stylesheet" href="/assets/traveler.css">')
    .replace("<!--KQ_BODY-->", "<script>window.__KQT__=" + scriptJson(state) + ";</script><script src=\"/assets/rules.js\"></script><script src=\"/assets/traveler.js\"></script>");
  send(res, 200, html, MIME[".html"]);
}
const REF_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function makeReference() {
  const b = crypto.randomBytes(6); let r = "";
  for (let i = 0; i < 6; i++) r += REF_CHARS[b[i] % REF_CHARS.length];
  return r;
}

/* ---------- API ---------- */
async function api(req, res, url) {
  const p = url.pathname, m = req.method;

  if (p === "/api/airports" && m === "GET")
    return json(res, 200, engine.AIRPORTS.map(({ c, city, n, co }) => ({ c, city, n, co })));

  if (p === "/api/search" && m === "POST") {
    const v = engine.validateSearch(await readBody(req));
    if (v.error) return json(res, 400, { error: v.error });
    const s = createSearch(v.value);
    return json(res, 201, { id: s.id, url: "/flight-selection?id=" + s.id });
  }

  const mm = p.match(/^\/api\/search\/([0-9a-f]{12})(?:\/(.+))?$/);
  if (mm) {
    const s = searches.get(mm[1]);
    if (!s) return json(res, 404, { error: "Search not found (the server may have restarted). Please search again." });
    const rest = mm[2] || "";

    if (rest === "" && m === "GET") return json(res, 200, { id: s.id, trip: s.trip, legs: s.legs, pax: s.pax, cabin: s.cabin });

    const lm = rest.match(/^legs\/(\d)$/);
    if (lm && m === "GET") {
      const i = +lm[1]; if (i >= s.legs.length) return json(res, 404, { error: "No such flight." });
      return json(res, 200, engine.legData(s, i));
    }

    if (rest === "date" && m === "POST") {
      const b = await readBody(req), i = Math.floor(+b.leg);
      if (!(i >= 0 && i < s.legs.length) || typeof b.date !== "string") return json(res, 400, { error: "Invalid request." });
      const min = i > 0 && s.trip !== "oneway" ? engine.pd(s.legs[i - 1].date) : engine.today();
      const d = /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? engine.pd(b.date) : null;
      if (!d || engine.iso(d) !== b.date || d < min) return json(res, 400, { error: "That date isn\u2019t available." });
      const cleared = [i]; s.legs[i].date = b.date; s.selections[i] = null;
      for (let k = i + 1; k < s.legs.length && s.trip !== "oneway"; k++) {
        if (engine.pd(s.legs[k].date) < engine.pd(s.legs[k - 1].date)) { s.legs[k].date = s.legs[k - 1].date; s.selections[k] = null; cleared.push(k); }
      }
      return json(res, 200, { legs: s.legs, cleared });
    }

    if (rest === "select" && m === "POST") {
      const b = await readBody(req), i = Math.floor(+b.leg), idx = Math.floor(+b.idx);
      if (!(i >= 0 && i < s.legs.length) || !["eco", "business"].includes(b.cabin)) return json(res, 400, { error: "Invalid request." });
      const flights = engine.flightsFor(s.legs[i].from, s.legs[i].to, s.legs[i].date);
      if (!flights[idx]) return json(res, 400, { error: "No such flight." });
      s.selections[i] = { idx, cabin: b.cabin, date: s.legs[i].date };
      const f = flights[idx];
      return json(res, 200, { ok: true, price: b.cabin === "business" ? f.biz : f.eco });
    }

    if (rest === "travelers" && m === "POST") {
      if (!engine.summary(s)) return json(res, 409, { error: "Please select a flight for every part of your trip first." });
      const body = await readBody(req);
      const ctx = { legs: s.legs, pax: s.pax, today: engine.iso(engine.today()), countries: COUNTRY_SET, programs: PROGRAM_SET };
      const errors = Rules.validate(body, ctx);
      if (errors.length) return json(res, 400, { error: "Please correct the highlighted fields.", errors });
      s.travelers = Rules.clean(body);                 /* kept in memory only – never written to the log */
      if (!s.booking) s.booking = { reference: makeReference(), createdAt: new Date().toISOString() };
      return json(res, 200, { ok: true, reference: s.booking.reference });
    }

    if (rest === "summary" && m === "GET") {
      const sum = engine.summary(s);
      if (!sum) return json(res, 409, { error: "Please select a flight for every part of your trip." });
      return json(res, 200, sum);
    }
  }
  return json(res, 404, { error: "Not found." });
}

/* ---------- router ---------- */
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const p = url.pathname;

    if (p.startsWith("/api/")) return await api(req, res, url);

    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed");

    if (p === "/" || p === "/index.html") return send(res, 200, view("index.html"), MIME[".html"], null, "index");

    if (p === "/flight-selection") {
      const s = searches.get(url.searchParams.get("id") || "");
      if (!s) return send(res, 302, "", "text/plain", { Location: "/" });
      return flightSelectionPage(res, s);
    }

    if (p === "/traveler") {
      const id = url.searchParams.get("id") || "", s = searches.get(id);
      if (!s) return send(res, 302, "", "text/plain", { Location: "/" });
      if (!engine.summary(s)) return send(res, 302, "", "text/plain", { Location: "/flight-selection?id=" + id });
      return travelerPage(res, s);
    }

    if (p.startsWith("/assets/")) {
      const file = path.normalize(path.join(PUBLIC, p.slice("/assets/".length)));
      if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, "Not found");
      /* let the browser keep a copy and only re-download when the file changes */
      const st = fs.statSync(file), tag = 'W/"' + st.size + "-" + Math.floor(st.mtimeMs) + '"';
      const cache = { "Cache-Control": "no-cache", ETag: tag };
      if (req.headers["if-none-match"] === tag) { res.writeHead(304, cache); return res.end(); }
      return send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] || "application/octet-stream", cache);
    }

    if (p === "/health") return json(res, 200, { ok: true, searches: searches.size });
    send(res, 404, "Not found");
  } catch (e) {
    const code = /too large/i.test(e.message) ? 413 : /JSON/i.test(e.message) ? 400 : 500;
    if (code === 500) console.error(e);
    if (!res.headersSent) json(res, code, { error: code === 500 ? "Something went wrong." : e.message });
  }
});

/* 0.0.0.0 = reachable from outside the machine (required by Render and most hosts) */
server.listen(PORT, "0.0.0.0", () => {
  console.log("Kenya Airways booking demo listening on port " + PORT + "  (locally: http://localhost:" + PORT + ")");
});
