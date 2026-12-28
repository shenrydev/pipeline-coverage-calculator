// Turns numbers and dates into the words shown on the page and in the
// downloads. Pure: no DOM and no network. Dates are whole day numbers, counted
// from 1 January 1970, so no time zone can move one.
(function (root) {
  "use strict";

  // The currencies the page offers. The code picks the symbol and nothing else.
  var CURRENCIES = { USD: "$", EUR: "\u20ac", GBP: "\u00a3", CAD: "CA$", AUD: "A$" };
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var DAY_MS = 86400000;

  function isNumber(value) {
    return typeof value === "number" && isFinite(value);
  }

  function symbol(currency) {
    return Object.prototype.hasOwnProperty.call(CURRENCIES, currency) ? CURRENCIES[currency] : CURRENCIES.USD;
  }

  // A whole number with commas between the thousands.
  function count(value) {
    if (!isNumber(value)) return "";
    var whole = Math.round(Math.abs(value));
    var text = String(whole);
    // A number too large to write out in digits is left as it is.
    if (/^\d+$/.test(text)) text = text.replace(/\B(?=(\d{3})+$)/g, ",");
    return (value < 0 && whole > 0 ? "-" : "") + text;
  }

  // An amount of money, rounded to the whole unit.
  function money(value, currency) {
    if (!isNumber(value)) return "";
    var text = count(value);
    return text.charAt(0) === "-" ? "-" + symbol(currency) + text.slice(1) : symbol(currency) + text;
  }

  // A coverage ratio, such as "4.0x".
  function ratio(value) {
    if (!isNumber(value)) return "";
    return (Math.round(value * 10) / 10).toFixed(1) + "x";
  }

  // A percent with at most one decimal place, such as "25%" or "33.3%".
  function percent(value) {
    if (!isNumber(value)) return "";
    return String(Math.round(value * 10) / 10) + "%";
  }

  function two(value) {
    return value < 10 ? "0" + value : String(value);
  }

  function parts(day) {
    var date = new Date(day * DAY_MS);
    return { year: date.getUTCFullYear(), month: date.getUTCMonth(), day: date.getUTCDate() };
  }

  // A day number as "Feb 19, 2027".
  function date(day) {
    if (!isNumber(day)) return "";
    var p = parts(day);
    return MONTHS[p.month] + " " + p.day + ", " + p.year;
  }

  // A day number as "2027-02-19".
  function isoDate(day) {
    if (!isNumber(day)) return "";
    var p = parts(day);
    return p.year + "-" + two(p.month + 1) + "-" + two(p.day);
  }

  // The day number of a calendar date.
  function dayNumber(year, month, dayOfMonth) {
    return Math.round(Date.UTC(year, month - 1, dayOfMonth) / DAY_MS);
  }

  // A count with its noun: "1 deal", "2 deals".
  function plural(value, one, many) {
    return count(value) + " " + (value === 1 ? one : many);
  }

  var api = {
    CURRENCIES: CURRENCIES,
    MONTHS: MONTHS,
    symbol: symbol,
    count: count,
    money: money,
    ratio: ratio,
    percent: percent,
    date: date,
    isoDate: isoDate,
    dayNumber: dayNumber,
    plural: plural,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PipelineCoverageFormat = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
