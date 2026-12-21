"use strict";
/* Flight engine: builds realistic, deterministic flight options for any route.
   (Mock data – the same route + date always returns the same flights.) */
const fs = require("fs");
const path = require("path");

const AIRPORTS = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "airports.json"), "utf8"));
const AP = {};
AIRPORTS.forEach((a) => { AP[a.c] = a; });

const HUBS = {
  NBO: ["Kenya Airways"], JNB: ["Kenya Airways"], DXB: ["Kenya Airways"], BKK: ["Kenya Airways"],
  CDG: ["Kenya Airways", "Air France"], AMS: ["Kenya Airways", "KLM"], LHR: ["Kenya Airways", "Virgin Atlantic"],
};

/* ---------- small helpers ---------- */
const pad = (n) => (n < 10 ? "0" : "") + n;
const pd = (s) => { const p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); };
const iso = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const round10 = (n) => Math.round(n / 10) * 10;
function today() { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); }

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function km(a, b) {
  const R = 6371, t = Math.PI / 180, dLa = (b.lat - a.lat) * t, dLo = (b.lon - a.lon) * t;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const dur = (a, b) => Math.round((km(a, b) / 820 * 60 + 32) / 5) * 5;

/* ---------- route schedules (depend on the route only) ---------- */
const routeCache = {};
function routeItins(from, to) {
  const key = from + to;
  if (routeCache[key]) return routeCache[key];
  const A = AP[from], B = AP[to], d = km(A, B), r = rng(hash("R" + key)), list = [];
  const slots = [395, 495, 615, 800, 965, 1180, 1439, 90];
  const take = () => slots.splice(Math.floor(r() * slots.length), 1)[0];
  const nbo = from === "NBO" || to === "NBO";
  const direct = (nbo && (d <= 8800 || from === "JFK" || to === "JFK")) || d < 1800;
  if (direct) {
    const n = d < 3500 ? 3 : 2;
    for (let i = 0; i < n; i++) list.push({ stops: 0, hub: null, ops: ["Kenya Airways"], dep: take(), segs: [dur(A, B)], pf: 0.94 + r() * 0.1, bf: 3.7 + r() * 0.7 });
  }
  const cands = [];
  Object.keys(HUBS).forEach((h) => {
    if (h === from || h === to) return;
    cands.push({ h, det: km(A, AP[h]) + km(AP[h], B) - d });
  });
  cands.sort((a, b) => a.det - b.det);
  const limit = Math.max(3000, d * 0.6), chosen = [];
  if (!nbo && cands.some((c) => c.h === "NBO")) { chosen.push("NBO"); chosen.push("NBO"); }
  cands.forEach((c) => { if (c.h !== "NBO" && c.det <= limit && chosen.length < 4) chosen.push(c.h); });
  if (chosen.length < 2) cands.slice(0, 2).forEach((c) => chosen.push(c.h));
  chosen.slice(0, 4).forEach((h) => {
    const H = AP[h], lay = (h === "NBO" ? 75 : 80) + Math.floor(r() * 200);
    list.push({ stops: 1, hub: h, ops: HUBS[h].slice(), dep: take(), segs: [dur(A, H), lay, dur(H, B)], pf: 1.04 + r() * 0.2, bf: 3.7 + r() * 0.7 });
  });
  if (chosen.length) {
    const h2 = chosen[0], H2 = AP[h2];
    list.push({ stops: 1, hub: h2, ops: HUBS[h2].slice(), dep: take(), segs: [dur(A, H2), 480 + Math.floor(r() * 420), dur(H2, B)], pf: 0.9 + r() * 0.08, bf: 3.7 + r() * 0.5 });
  }
  return (routeCache[key] = list.slice(0, 8));
}

function dateFactor(key, dateISO) {
  const d = pd(dateISO);
  let f = 0.88 + (hash(key + dateISO) % 1000) / 1000 * 0.3;
  if (d.getDay() === 5 || d.getDay() === 0) f += 0.08;
  return f;
}

/* ---------- flights for one leg on one day ---------- */
const flightCache = {};
function flightsFor(from, to, dateISO) {
  const k = from + to + dateISO;
  if (flightCache[k]) return flightCache[k];
  const A = AP[from], B = AP[to], d = km(A, B), base = 6500 + d * 9.2, df = dateFactor(from + to, dateISO);
  const out = routeItins(from, to).map((it, idx) => {
    const total = it.segs.reduce((s, x) => s + x, 0);
    const arrLocal = it.dep - A.tz * 60 + total + B.tz * 60;
    const eco = Math.max(5990, round10(base * (it.stops ? 1.08 : 1) * it.pf * df));
    const biz = round10(eco * it.bf);
    const sh = hash(k + idx);
    return {
      idx, from, to, day: dateISO, stops: it.stops, hub: it.hub, ops: it.ops, segs: it.segs,
      depMin: it.dep, arrMin: ((arrLocal % 1440) + 1440) % 1440, dayDelta: Math.floor(arrLocal / 1440), dur: total,
      eco, biz, seatsEco: 2 + (sh % 8), seatsBiz: 2 + ((sh >>> 5) % 4),
    };
  });
  return (flightCache[k] = out);
}
const minEco = (from, to, dateISO) => Math.min(...flightsFor(from, to, dateISO).map((f) => f.eco));

/* ---------- search objects ---------- */
const CABINS = ["Economy", "Premium Economy", "Business"];
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(pd(s)) === s;

function validateSearch(b) {
  if (!b || typeof b !== "object") return { error: "Invalid request." };
  const trip = b.trip;
  if (!["return", "oneway", "multi"].includes(trip)) return { error: "Unknown trip type." };
  if (!Array.isArray(b.legs) || !b.legs.length || b.legs.length > 4) return { error: "A search needs between 1 and 4 flights." };
  const legs = [];
  let prev = today();
  for (let i = 0; i < b.legs.length; i++) {
    const l = b.legs[i] || {};
    if (!AP[l.from] || !AP[l.to]) return { error: "Flight " + (i + 1) + ": please choose valid airports." };
    if (l.from === l.to) return { error: "Flight " + (i + 1) + ": origin and destination must differ." };
    if (!isDate(l.date)) return { error: "Flight " + (i + 1) + ": please choose a date." };
    if (pd(l.date) < prev) return { error: "Flight " + (i + 1) + ": the date can\u2019t be earlier than the previous one (or in the past)." };
    prev = pd(l.date);
    legs.push({ from: l.from, to: l.to, date: l.date });
  }
  if (trip === "return" && legs.length !== 2) return { error: "A return trip needs an outbound and a return flight." };
  if (trip === "oneway" && legs.length !== 1) return { error: "A one-way trip has a single flight." };
  const p = b.pax || {};
  const pax = { a: Math.floor(+p.a), c: Math.floor(+p.c || 0), i: Math.floor(+p.i || 0) };
  if (!(pax.a >= 1) || pax.c < 0 || pax.i < 0 || pax.a + pax.c > 9 || pax.i > pax.a) return { error: "Invalid passenger numbers." };
  const cabin = CABINS.includes(b.cabin) ? b.cabin : "Economy";
  return { value: { trip, legs, pax, cabin } };
}

/* Data the results page needs for one leg: the day's flights + a 15-day price strip. */
function legData(search, i) {
  const l = search.legs[i];
  const minD = i > 0 && search.trip !== "oneway" ? (pd(search.legs[i - 1].date) > today() ? pd(search.legs[i - 1].date) : today()) : today();
  let start = addDays(pd(l.date), -7);
  if (start < minD) start = minD;
  const strip = [];
  for (let k = 0; k < 15; k++) {
    const d = iso(addDays(start, k));
    strip.push({ date: d, price: minEco(l.from, l.to, d) });
  }
  return { leg: i, from: l.from, to: l.to, date: l.date, flights: flightsFor(l.from, l.to, l.date), strip };
}

const fareFor = (f, cabinKey) => (cabinKey === "business" ? f.biz : f.eco);
const paxFare = (pax, p) => pax.a * p + pax.c * p * 0.75 + pax.i * p * 0.1;

function summary(search) {
  const out = [];
  let total = 0;
  for (let i = 0; i < search.legs.length; i++) {
    const s = search.selections[i];
    if (!s) return null;
    const f = flightsFor(search.legs[i].from, search.legs[i].to, s.date)[s.idx];
    const perAdult = fareFor(f, s.cabin);
    const subtotal = Math.round(paxFare(search.pax, perAdult));
    total += subtotal;
    out.push({ leg: i, flight: f, cabin: s.cabin, perAdult, subtotal });
  }
  return { trip: search.trip, pax: search.pax, legs: out, total };
}

const airportsFor = (codes) => {
  const m = {};
  new Set([...codes, ...Object.keys(HUBS)]).forEach((c) => { if (AP[c]) m[c] = { city: AP[c].city, n: AP[c].n, co: AP[c].co }; });
  return m;
};

module.exports = { AIRPORTS, AP, validateSearch, legData, flightsFor, summary, airportsFor, today, iso, pd, addDays };
