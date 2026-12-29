// Packs the quick numbers into the part of a link after the "#", and reads
// them back. Browsers never send that part of an address to a server.
// Pure text in, pure data out: no DOM and no network.
//
// Only the quick numbers travel. Deals from a file, stage win rates, stage
// push out rates and owner targets are never put in a link.
//
// The format is "v=1" followed by "&key=value" pairs from a fixed list:
//   cur  the currency code      on  the as of date, as 2027-02-15
//   t    target                 c   closed won      o  open pipeline
//   w    win rate percent       s   sales cycle days
//   d    days left              a   average deal size
//   sl   percent expected to push out of the period
//   pd   days in a full period  nt  target for the next period
// The last three are newer. A link made before them simply leaves them out.
// Every number is plain digits with at most four decimal places. Anything
// that is not exactly that is ignored whole.
(function (root) {
  "use strict";

  var VERSION = "v=1";
  // A fragment longer than this is not even looked at.
  var MAX_LENGTH = 240;
  var CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD"];
  // The key in the link, the name of the value, and the most it may be.
  var NUMBERS = [
    ["t", "target", 1e12],
    ["c", "closed", 1e12],
    ["o", "open", 1e12],
    ["w", "winRate", 100],
    ["s", "cycleDays", 3660],
    ["d", "daysLeft", 3660],
    ["a", "avgDeal", 1e12],
    ["sl", "slip", 100],
    ["pd", "periodDays", 3660],
    ["nt", "nextTarget", 1e12],
  ];
  var NUMBER = /^\d{1,13}(\.\d{1,4})?$/;
  var DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

  function validDate(text) {
    var m = typeof text === "string" ? text.match(DATE) : null;
    if (!m) return false;
    var year = Number(m[1]);
    var month = Number(m[2]);
    var day = Number(m[3]);
    if (year < 1990 || year > 2100) return false;
    var check = new Date(Date.UTC(year, month - 1, day));
    return check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
  }

  // A number as the link writes it, or "" when it cannot be written safely.
  function numberText(value, max) {
    if (typeof value !== "number" || !isFinite(value) || value < 0 || value > max) return "";
    var text = String(Math.round(value * 10000) / 10000);
    return NUMBER.test(text) ? text : "";
  }

  // values: { currency, asOf, target, closed, open, winRate, cycleDays, daysLeft, avgDeal,
  //           slip, periodDays, nextTarget }
  // A value that is missing or not valid is left out of the link.
  function encode(values) {
    var source = values || {};
    var parts = [VERSION];
    if (CURRENCIES.indexOf(source.currency) !== -1) parts.push("cur=" + source.currency);
    if (validDate(source.asOf)) parts.push("on=" + source.asOf);
    NUMBERS.forEach(function (entry) {
      var text = numberText(source[entry[1]], entry[2]);
      if (text !== "") parts.push(entry[0] + "=" + text);
    });
    return parts.join("&");
  }

  // Returns the values, with null for each one the link leaves out, or null
  // when the text is not a well formed link. A leading "#" is allowed. Each
  // number is turned into a number and each other value is checked against a
  // fixed list or pattern, so no text from the link is ever passed on.
  function decode(fragment) {
    if (typeof fragment !== "string" || fragment.length > MAX_LENGTH) return null;
    var text = fragment.charAt(0) === "#" ? fragment.slice(1) : fragment;
    if (!/^[a-zA-Z0-9=&.\-]+$/.test(text)) return null;
    var parts = text.split("&");
    if (parts[0] !== VERSION || parts.length < 2) return null;
    var values = { currency: null, asOf: null };
    NUMBERS.forEach(function (entry) {
      values[entry[1]] = null;
    });
    var seen = [];
    for (var i = 1; i < parts.length; i++) {
      var at = parts[i].indexOf("=");
      if (at < 1) return null;
      var key = parts[i].slice(0, at);
      var value = parts[i].slice(at + 1);
      if (seen.indexOf(key) !== -1) return null;
      seen.push(key);
      if (key === "cur") {
        if (CURRENCIES.indexOf(value) === -1) return null;
        values.currency = value;
        continue;
      }
      if (key === "on") {
        if (!validDate(value)) return null;
        values.asOf = value;
        continue;
      }
      var entry = null;
      for (var n = 0; n < NUMBERS.length; n++) if (NUMBERS[n][0] === key) entry = NUMBERS[n];
      if (!entry || !NUMBER.test(value)) return null;
      var number = Number(value);
      if (!isFinite(number) || number > entry[2]) return null;
      values[entry[1]] = number;
    }
    return values;
  }

  var api = { VERSION: VERSION, MAX_LENGTH: MAX_LENGTH, CURRENCIES: CURRENCIES, encode: encode, decode: decode };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PipelineCoverageShare = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
