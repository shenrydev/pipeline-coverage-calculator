// Tests for the example, in sample.js and sample-deals.csv.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Sample = require("../sample.js");
const Csv = require("../csv.js");
const D = require("../deals.js");
const C = require("../coverage.js");
const F = require("../format.js");

const file = fs.readFileSync(path.join(__dirname, "..", "sample-deals.csv"), "utf8").replace(/\r\n/g, "\n");
const table = Csv.parse(Sample.CSV);
const read = D.read(table, D.guessColumns(table.headers));
const e = Sample.EXAMPLE;

function run() {
  return C.calculate(
    { target: e.target, closed: e.closed, winRate: e.winRate, cycleDays: e.cycleDays, daysLeft: e.daysLeft, avgDeal: e.avgDeal, asOfDay: D.parseDate(e.asOf, false) },
    { deals: read.deals, stageRates: new Map(e.stageRates), ownerTargets: new Map(), hasOwner: read.has.owner, hasClose: read.has.close }
  );
}

test("the deals built into the page are the same text as the CSV file in the repo", () => {
  assert.equal(Sample.CSV, file);
});

test("the sample has 40 deals, six columns and no row that is skipped", () => {
  assert.deepEqual(table.headers, ["Deal", "Owner", "Stage", "Amount", "Close date", "Created date"]);
  assert.equal(table.rows.length, 40);
  assert.equal(read.deals.length, 40);
  assert.equal(read.skipped, 0);
  assert.equal(read.closedLeftOut, 0);
  assert.equal(read.datesSettled, true);
});

test("every column is guessed from the sample's headers", () => {
  assert.deepEqual(D.guessColumns(table.headers), { amount: 3, stage: 2, close: 4, owner: 1, created: 5 });
});

test("the sample is plainly made up: numbered deal names and four first names", () => {
  table.rows.forEach((row, index) => assert.equal(row[0], "Example deal " + String(index + 1).padStart(2, "0")));
  assert.deepEqual([...new Set(table.rows.map((row) => row[1]))], ["Avery", "Jordan", "Priya", "Mateo"]);
  assert.doesNotMatch(Sample.CSV, /@|https?:|\.com|Inc|LLC|Ltd/);
});

test("every stage in the sample has an example win rate, and they rise by stage", () => {
  assert.deepEqual(read.stages, e.stageRates.map((entry) => entry[0]));
  const rates = e.stageRates.map((entry) => entry[1]);
  assert.deepEqual(rates, [10, 15, 25, 45, 70]);
});

test("the sample shows each thing the tool looks for", () => {
  const r = run();
  assert.ok(r.late.afterEnd.count > 0);
  assert.ok(r.flags.pastClose.count > 0);
  assert.ok(r.flags.noAmount.count > 0);
  assert.ok(r.flags.noCloseDate.count > 0);
  assert.equal(r.hasOwners, true);
  assert.equal(r.short, true);
  assert.equal(r.createByPassed, false);
});

test("the example's figures are the ones the README gives", () => {
  const r = run();
  assert.equal(r.remaining, 620000);
  assert.equal(r.open, 1469000);
  assert.deepEqual(r.late.total, { count: 6, amount: 225000 });
  assert.equal(r.usable, 1244000);
  assert.equal(F.ratio(r.usableCoverage), "2.0x");
  assert.equal(r.neededCoverage, 4);
  assert.equal(r.weighted, 398050);
  assert.equal(r.landing, 778050);
  assert.equal(r.shortfall, 221950);
  assert.equal(r.newPipeline, 887800);
  assert.equal(r.newDeals, 26);
  assert.equal(F.isoDate(r.createByDay), "2027-02-19");
  assert.equal(F.isoDate(r.periodEndDay), "2027-03-31");
  assert.deepEqual(r.flags.pastClose, { count: 3, amount: 69000 });
  assert.deepEqual(r.flags.noCloseDate, { count: 1, amount: 31000 });
  assert.equal(r.flags.noAmount.count, 1);
  assert.deepEqual(r.flags.items.map((item) => item.row), [7, 11, 21, 26, 37]);
});

test("the example's stages and owners add up to the totals", () => {
  const r = run();
  assert.deepEqual(r.stages.map((stage) => [stage.name, stage.count, stage.usableAmount, stage.weighted]), [
    ["Discovery", 9, 134000, 13400],
    ["Qualified", 10, 252000, 37800],
    ["Proposal", 10, 395000, 98750],
    ["Negotiation", 7, 304000, 136800],
    ["Contract sent", 4, 159000, 111300],
  ]);
  assert.equal(r.stages.reduce((sum, stage) => sum + stage.weighted, 0), r.weighted);
  assert.deepEqual(r.owners.map((owner) => [owner.name, owner.count, owner.usableAmount, owner.weighted, owner.target, owner.gap]), [
    ["Priya", 10, 321000, 105400, 155000, 49600],
    ["Avery", 10, 330000, 111500, 155000, 43500],
    ["Mateo", 10, 305000, 104800, 155000, 50200],
    ["Jordan", 10, 288000, 76350, 155000, 78650],
  ]);
  assert.equal(r.owners.reduce((sum, owner) => sum + owner.weighted, 0), r.weighted);
});

test("the example's quick numbers are whole and in range", () => {
  assert.equal(e.currency, "USD");
  assert.match(e.asOf, /^\d{4}-\d{2}-\d{2}$/);
  for (const key of ["target", "closed", "winRate", "cycleDays", "daysLeft", "avgDeal"]) assert.ok(Number.isInteger(e[key]) && e[key] > 0, key);
});
