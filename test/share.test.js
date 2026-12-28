// Tests for the link that carries the quick numbers, in share.js.
const test = require("node:test");
const assert = require("node:assert/strict");

const Share = require("../share.js");
const C = require("../coverage.js");
const D = require("../deals.js");

const example = { currency: "USD", asOf: "2027-02-15", target: 1000000, closed: 380000, open: 1469000, winRate: 25, cycleDays: 40, daysLeft: 44, avgDeal: 35000 };
const LINK = "v=1&cur=USD&on=2027-02-15&t=1000000&c=380000&o=1469000&w=25&s=40&d=44&a=35000";
const blank = { currency: null, asOf: null, target: null, closed: null, open: null, winRate: null, cycleDays: null, daysLeft: null, avgDeal: null };

test("the example's quick numbers become one short line", () => {
  assert.equal(Share.encode(example), LINK);
});

test("the example survives the round trip", () => {
  assert.deepEqual(Share.decode(Share.encode(example)), example);
  assert.deepEqual(Share.decode("#" + LINK), example);
});

test("a round trip gives the same results", () => {
  const run = (values) => C.calculate(Object.assign({}, values, { asOfDay: D.parseDate(values.asOf, false) }), null);
  const before = run(example);
  const after = run(Share.decode(Share.encode(example)));
  assert.deepEqual(after, before);
});

test("values that are missing are left out and come back as missing", () => {
  const some = Object.assign({}, blank, { target: 500000, winRate: 20 });
  assert.equal(Share.encode(some), "v=1&t=500000&w=20");
  assert.deepEqual(Share.decode("v=1&t=500000&w=20"), some);
});

test("decimals survive to four places", () => {
  const values = Object.assign({}, blank, { winRate: 33.3333, target: 1234.5 });
  assert.deepEqual(Share.decode(Share.encode(values)), values);
  assert.equal(Share.encode({ winRate: 33.33333333 }), "v=1&w=33.3333");
});

test("zero is a value, not a blank", () => {
  const values = Object.assign({}, blank, { closed: 0, winRate: 0 });
  assert.deepEqual(Share.decode(Share.encode(values)), values);
});

test("each currency survives, and one that is not on the list is left out", () => {
  Share.CURRENCIES.forEach((currency) => {
    assert.equal(Share.decode(Share.encode({ currency, target: 1 })).currency, currency);
  });
  assert.equal(Share.encode({ currency: "XYZ", target: 1 }), "v=1&t=1");
  assert.equal(Share.encode({ currency: "<script>", target: 1 }), "v=1&t=1");
});

test("a value that is not a plain number in range is written as missing, never as its own text", () => {
  const encoded = Share.encode({ target: "<script>", closed: -5, open: NaN, winRate: 101, cycleDays: Infinity, daysLeft: {}, avgDeal: 1e21, asOf: "tomorrow" });
  assert.equal(encoded, "v=1");
  assert.match(Share.encode({ target: 1e-9, closed: 0.00004 }), /^v=1&t=0&c=0$/);
});

test("a link with nothing in it is not a link", () => {
  assert.equal(Share.decode("v=1"), null);
  assert.equal(Share.decode("#v=1"), null);
  assert.equal(Share.decode(Share.encode({})), null);
});

test("the longest link the page can make fits inside the length limit", () => {
  const longest = Share.encode({ currency: "USD", asOf: "2027-02-15", target: 999999999999.1234, closed: 999999999999.1234, open: 999999999999.1234, winRate: 99.9999, cycleDays: 3659.9999, daysLeft: 3659.9999, avgDeal: 999999999999.1234 });
  assert.ok(longest.length + 1 <= Share.MAX_LENGTH, String(longest.length));
  assert.notEqual(Share.decode("#" + longest), null);
});

test("the link holds only letters, digits and the marks = & . -", () => {
  assert.match(Share.encode(example), /^[a-zA-Z0-9=&.\-]+$/);
});

for (const [name, fragment] of [
  ["a script tag", "#<script>alert(1)</script>"],
  ["a script tag as a value", "#v=1&t=<script>alert(1)</script>"],
  ["an image with a handler", "#v=1&t=1&cur=<img src=x onerror=alert(1)>"],
  ["a javascript address", "#javascript:alert(1)"],
  ["a prototype key", "#v=1&__proto__=1"],
  ["a constructor key", "#v=1&constructor=1&t=5"],
  ["a key that is not on the list", "#v=1&t=5&x=1"],
  ["the same key twice", "#v=1&t=5&t=6"],
  ["no version", "#t=5&w=20"],
  ["another version", "#v=2&t=5"],
  ["the version not first", "#t=5&v=1"],
  ["a negative number", "#v=1&t=-5"],
  ["an exponent", "#v=1&t=1e9"],
  ["a hex number", "#v=1&t=0x10"],
  ["a number with a comma", "#v=1&t=1,000"],
  ["a number with five decimals", "#v=1&t=1.00001"],
  ["a number of 14 digits", "#v=1&t=12345678901234"],
  ["a number over the cap", "#v=1&t=1000000000001"],
  ["a win rate over 100", "#v=1&w=101"],
  ["more days than ten years", "#v=1&d=3661"],
  ["an empty value", "#v=1&t="],
  ["an empty key", "#v=1&=5"],
  ["a pair with no equals sign", "#v=1&t5"],
  ["a percent-encoded value", "#v=1&t=%35"],
  ["a space", "#v=1&t=5 "],
  ["a line break", "#v=1&t=5\n"],
  ["a currency in lower case", "#v=1&cur=usd"],
  ["a currency that is not offered", "#v=1&cur=JPY"],
  ["a date that does not exist", "#v=1&on=2027-02-30"],
  ["a date in the wrong shape", "#v=1&on=15-02-2027"],
  ["a date far in the past", "#v=1&on=1850-01-01"],
  ["a megabyte of text", "#v=1&t=" + "1".repeat(1000000)],
  ["an ordinary anchor", "#results"],
  ["an empty fragment", "#"],
  ["nothing", ""],
]) {
  test(`a link with ${name} is ignored whole`, () => {
    assert.equal(Share.decode(fragment), null);
  });
}

test("something that is not text is ignored", () => {
  for (const bad of [null, undefined, 5, {}, [], true]) assert.equal(Share.decode(bad), null);
});

test("what comes back is only numbers, a checked date and a currency from the list", () => {
  const values = Share.decode("#" + LINK);
  Object.keys(values).forEach((key) => {
    if (key === "currency") assert.ok(Share.CURRENCIES.includes(values[key]));
    else if (key === "asOf") assert.match(values[key], /^\d{4}-\d{2}-\d{2}$/);
    else assert.equal(typeof values[key], "number");
  });
  assert.deepEqual(Object.keys(values).sort(), Object.keys(blank).sort());
});

test("the link never has a place for deals, stage rates or owner targets", () => {
  const encoded = Share.encode(Object.assign({}, example, { deals: [{ amount: 5 }], stageRates: new Map([["Proposal", 40]]), ownerTargets: new Map([["Avery", 9]]), csv: "secret" }));
  assert.equal(encoded, LINK);
});
