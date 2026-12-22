/* Passenger-form rules, shared by the browser (live validation) and the server (final check). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KQRules = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var TITLES = { adult: ["Mr", "Mrs", "Ms", "Miss", "Dr"], child: ["Master", "Miss"], infant: ["Master", "Miss"] };
  var TITLE_GENDER = { Mr: "M", Master: "M", Mrs: "F", Ms: "F", Miss: "F" };
  var PROGRAMS = [
    { id: "asante", n: "Asante Rewards (Kenya Airways)" }, { id: "flyingblue", n: "Flying Blue (Air France - KLM)" },
    { id: "skymiles", n: "Delta SkyMiles" }, { id: "virgin", n: "Virgin Atlantic Flying Club" },
    { id: "alfursan", n: "Saudia Alfursan" }, { id: "skypass", n: "Korean Air SKYPASS" },
    { id: "dynasty", n: "China Airlines Dynasty Flyer" }, { id: "lotusmiles", n: "Vietnam Airlines Lotusmiles" },
    { id: "garudamiles", n: "Garuda Indonesia GarudaMiles" }, { id: "cedar", n: "MEA Cedar Miles" },
    { id: "clubpremier", n: "Aeroméxico Club Premier" }, { id: "volare", n: "ITA Airways Volare" },
  ];

  var NAME = /^[\p{L}][\p{L} '.\-]*$/u;
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function typesOf(pax) {
    var t = [], i;
    for (i = 0; i < pax.a; i++) t.push("adult");
    for (i = 0; i < pax.c; i++) t.push("child");
    for (i = 0; i < pax.i; i++) t.push("infant");
    return t;
  }
  function pdate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
  }
  function ageOn(dob, on) {
    var a = on.getFullYear() - dob.getFullYear(), m = on.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && on.getDate() < dob.getDate())) a--;
    return a;
  }
  function digits(s) { return String(s || "").replace(/[\s\-().]/g, ""); }

  /* d = { passengers:[...], contact:{...} }   ctx = { legs, pax, today:"YYYY-MM-DD", countries:Set, programs:Set } */
  function validate(d, ctx) {
    var errs = [];
    function E(path, msg) { errs.push({ path: path, msg: msg }); }
    d = d || {};
    var types = typesOf(ctx.pax), ps = d.passengers || [], c = d.contact || {};
    var first = pdate(ctx.legs[0].date), last = pdate(ctx.legs[ctx.legs.length - 1].date), today = pdate(ctx.today);
    if (ps.length !== types.length) E("form", "Passenger details are incomplete.");

    types.forEach(function (t, i) {
      var p = ps[i] || {}, k = "p" + i + ".";
      if (!p.title) E(k + "title", "Please select a title.");
      else if (TITLES[t].indexOf(p.title) < 0) E(k + "title", "Please choose a valid title.");

      [["first", "first name"], ["last", "last name"]].forEach(function (f) {
        var s = String(p[f[0]] || "").trim();
        if (!s) E(k + f[0], "Please enter the " + f[1] + ".");
        else if (!NAME.test(s)) E(k + f[0], "Use letters only, as shown in the passport.");
        else if (s.length > 28) E(k + f[0], "Maximum 28 characters.");
      });

      if (p.gender !== "M" && p.gender !== "F") E(k + "gender", "Please select a gender.");
      else if (TITLE_GENDER[p.title] && TITLE_GENDER[p.title] !== p.gender) E(k + "gender", "The gender doesn\u2019t match the title.");

      if (!p.dob) E(k + "dob", "Please enter the date of birth.");
      else {
        var dob = p.dob === "invalid" ? null : pdate(p.dob);
        if (!dob || dob.getFullYear() < 1900) E(k + "dob", "Enter a valid date (DD/MM/YYYY).");
        else if (dob > today) E(k + "dob", "The date of birth can\u2019t be in the future.");
        else if (t === "adult" && ageOn(dob, first) < 12) E(k + "dob", "Adults must be 12 or older on the travel date.");
        else if (t === "child" && (ageOn(dob, first) < 2 || ageOn(dob, last) > 11)) E(k + "dob", "Children must be aged 2 to 11 on the travel dates.");
        else if (t === "infant" && (ageOn(dob, last) >= 2 || dob > first)) E(k + "dob", "Infants must be under 2 on the last flight date.");
      }

      if (!p.nationality) E(k + "nationality", "Please select a nationality.");
      else if (!ctx.countries.has(p.nationality)) E(k + "nationality", "Please choose a nationality from the list.");

      if (t !== "infant") {
        var prog = p.ffProgram || "", num = String(p.ffNumber || "").trim();
        if (prog && !ctx.programs.has(prog)) E(k + "ffProgram", "Please choose a program from the list.");
        else if (num && !prog) E(k + "ffProgram", "Select the frequent flyer program.");
        if (prog && !num) E(k + "ffNumber", "Enter the card number.");
        else if (num && !/^[A-Za-z0-9]{5,15}$/.test(num)) E(k + "ffNumber", "Use 5 to 15 letters or digits.");
      }
    });

    var email = String(c.email || "").trim();
    if (!email) E("contact.email", "Please enter an email address.");
    else if (!EMAIL.test(email) || email.length > 80) E("contact.email", "Enter a valid email address.");
    if (!c.dialIso) E("contact.dial", "Please select a calling code.");
    else if (!ctx.countries.has(c.dialIso)) E("contact.dial", "Please choose a calling code from the list.");
    var ph = digits(c.phone);
    if (!ph) E("contact.phone", "Please enter a phone number.");
    else if (!/^\d{6,14}$/.test(ph)) E("contact.phone", "Enter 6 to 14 digits.");

    if (c.emergency) {
      var e = c.emergency, en = String(e.name || "").trim(), ep = digits(e.phone);
      if (!en) E("emergency.name", "Please enter the contact\u2019s name.");
      else if (!NAME.test(en) || en.length > 40) E("emergency.name", "Use letters only (max 40 characters).");
      if (!e.dialIso || !ctx.countries.has(e.dialIso)) E("emergency.dial", "Please select a calling code.");
      if (!ep) E("emergency.phone", "Please enter a phone number.");
      else if (!/^\d{6,14}$/.test(ep)) E("emergency.phone", "Enter 6 to 14 digits.");
    }
    if (!c.privacy) E("contact.privacy", "Please accept the privacy policy to continue.");
    return errs;
  }

  /* keep only known fields, trimmed */
  function clean(d) {
    var s = function (v, n) { return String(v == null ? "" : v).trim().slice(0, n || 80); };
    var c = (d && d.contact) || {};
    return {
      passengers: ((d && d.passengers) || []).map(function (p) {
        p = p || {};
        return { title: s(p.title, 10), first: s(p.first, 28), last: s(p.last, 28), gender: s(p.gender, 1), dob: s(p.dob, 10),
                 nationality: s(p.nationality, 2), ffProgram: s(p.ffProgram, 20), ffNumber: s(p.ffNumber, 15) };
      }),
      contact: {
        email: s(c.email, 80), dialIso: s(c.dialIso, 2), phone: digits(s(c.phone, 30)),
        newsletter: !!c.newsletter, privacy: !!c.privacy,
        emergency: c.emergency ? { name: s(c.emergency.name, 40), dialIso: s(c.emergency.dialIso, 2), phone: digits(s(c.emergency.phone, 30)) } : null,
      },
    };
  }
  return { TITLES: TITLES, TITLE_GENDER: TITLE_GENDER, PROGRAMS: PROGRAMS, typesOf: typesOf, validate: validate, clean: clean, pdate: pdate, ageOn: ageOn };
});
