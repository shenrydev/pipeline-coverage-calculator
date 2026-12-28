// Tests for the words numbers and dates are written in, in format.js.
const test = require("node:test");
const assert = require("node:assert/strict");

const F = require("../format.js");

for (const [value, code, expected] of [
  [0, "USD", "$0"],
  [999, "USD", "$999"],
  [1000, "USD", "$1,000"],
  [1234567.49, "USD", "$1,234,567"],
  [1234567.5, "USD", "$1,234,568"],
  [-88600, "USD", "-$88,600"],
  [-0.2, "USD", "$0"],
  [25000, "EUR", "\u20ac25,000"],
  [25000, "GBP", "\u00a325,000"],
  [25000, "CAD", "CA$25,000"],
  [25000, "AUD", "A$25,000"],
  [1e12, "USD", "$1,000,000,000,000"],
]) {
  test(`money writes ${value} in ${code} as ${expected}`, () => {
    assert.equal(F.money(value, code), expected);
  });
}

test("an unknown currency code falls back to the dollar sign, never to the text given", () => {
  assert.equal(F.money(5, "<script>"), "$5");
  assert.equal(F.money(5, "__proto__"), "$5");
  assert.equal(F.money(5, "constructor"), "$5");
  assert.equal(F.symbol(undefined), "$");
});

test("money, count, ratio, percent and the dates write nothing for a value that is not a number", () => {
  for (const bad of [null, undefined, NaN, Infinity, -Infinity, "12", {}, []]) {
    assert.equal(F.money(bad, "USD"), "");
    assert.equal(F.count(bad), "");
    assert.equal(F.ratio(bad), "");
    assert.equal(F.percent(bad), "");
    assert.equal(F.date(bad), "");
    assert.equal(F.isoDate(bad), "");
  }
});

test("a number too large to write in digits is still written without throwing", () => {
  assert.equal(F.count(1e21), "1e+21");
  assert.equal(F.money(1e300, "USD"), "$1e+300");
});

for (const [value, expected] of [
  [4, "4.0x"],
  [1.9354, "1.9x"],
  [2.05, "2.1x"],
  [0, "0.0x"],
  [100, "100.0x"],
]) {
  test(`ratio writes ${value} as ${expected}`, () => {
    assert.equal(F.ratio(value), expected);
  });
}

for (const [value, expected] of [
  [25, "25%"],
  [33.3333, "33.3%"],
  [0, "0%"],
  [100, "100%"],
  [12.25, "12.3%"],
]) {
  test(`percent writes ${value} as ${expected}`, () => {
    assert.equal(F.percent(value), expected);
  });
}

test("a day number becomes a readable date and an ISO date", () => {
  const day = F.dayNumber(2027, 2, 19);
  assert.equal(day, 20868);
  assert.equal(F.date(day), "Feb 19, 2027");
  assert.equal(F.isoDate(day), "2027-02-19");
  assert.equal(F.date(0), "Jan 1, 1970");
  assert.equal(F.isoDate(F.dayNumber(2028, 2, 29)), "2028-02-29");
});

test("adding days crosses month and year ends correctly", () => {
  assert.equal(F.isoDate(F.dayNumber(2027, 2, 15) + 44), "2027-03-31");
  assert.equal(F.isoDate(F.dayNumber(2026, 12, 20) + 30), "2027-01-19");
  assert.equal(F.isoDate(F.dayNumber(2028, 2, 28) + 1), "2028-02-29");
});

test("every month name is three letters and there are twelve", () => {
  assert.equal(F.MONTHS.length, 12);
  F.MONTHS.forEach((name) => assert.match(name, /^[A-Z][a-z]{2}$/));
});

test("plural picks the noun by the count", () => {
  assert.equal(F.plural(1, "deal", "deals"), "1 deal");
  assert.equal(F.plural(0, "deal", "deals"), "0 deals");
  assert.equal(F.plural(26, "deal", "deals"), "26 deals");
  assert.equal(F.plural(20000, "row", "rows"), "20,000 rows");
});

test("the five currencies are the ones the page offers", () => {
  assert.deepEqual(Object.keys(F.CURRENCIES), ["USD", "EUR", "GBP", "CAD", "AUD"]);
});
