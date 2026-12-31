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

test("the sample has 40 deals, seven columns and no row that is skipped", () => {
  assert.deepEqual(table.headers, ["Deal", "Owner", "Stage", "Amount", "Close date", "Created date", "Segment"]);
  assert.equal(table.rows.length, 40);
  assert.equal(read.deals.length, 40);
  assert.equal(read.skipped, 0);
  assert.equal(read.closedLeftOut, 0);
  assert.equal(read.datesSettled, true);
});

test("every column is guessed from the sample's headers", () => {
  assert.deepEqual(D.guessColumns(table.headers), { amount: 3, stage: 2, close: 4, owner: 1, created: 5, group: 6, id: 0 });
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

function runAll() {
  return C.calculate(
    Object.assign({}, e, { asOfDay: D.parseDate(e.asOf, false) }),
    { deals: read.deals, stageRates: new Map(e.stageRates), stageSlips: new Map(), ownerTargets: new Map(), hasOwner: read.has.owner, hasClose: read.has.close }
  );
}

test("the example's what-if and next period numbers are whole, made up and in range", () => {
  assert.equal(e.slip, 20);
  assert.equal(e.periodDays, 90);
  assert.equal(e.nextTarget, 1100000);
});

test("the example's slippage what-if gives the figures the README gives", () => {
  const r = runAll();
  assert.equal(r.shortfall, 221950);
  assert.equal(r.newDeals, 26);
  assert.equal(r.slip.pushed, 248800);
  assert.equal(r.slip.usable, 995200);
  assert.equal(F.ratio(r.slip.usableCoverage), "1.6x");
  assert.equal(r.slip.weighted, 318440);
  assert.equal(r.slip.landing, 698440);
  assert.equal(r.slip.shortfall, 301560);
  assert.equal(r.slip.newPipeline, 1206240);
  assert.equal(r.slip.newDeals, 35);
  assert.deepEqual(r.slip.stages.map((stage) => [stage.name, stage.pushed, stage.usableAfter, stage.weightedAfter]), [
    ["Discovery", 26800, 107200, 10720],
    ["Qualified", 50400, 201600, 30240],
    ["Proposal", 79000, 316000, 79000],
    ["Negotiation", 60800, 243200, 109440],
    ["Contract sent", 31800, 127200, 89040],
  ]);
  assert.equal(r.slip.stages.reduce((sum, stage) => sum + stage.pushed, 0), r.slip.pushed);
});

test("the example's next period gives the figures the README gives", () => {
  const n = runAll().next;
  assert.equal(F.isoDate(n.startDay), "2027-04-01");
  assert.equal(F.isoDate(n.endDay), "2027-06-29");
  assert.equal(n.count, 6);
  assert.equal(n.amount, 225000);
  assert.equal(n.weighted, 31100);
  assert.equal(F.ratio(n.coverage), "0.2x");
  assert.deepEqual(n.beyond, { count: 0, amount: 0 });
  assert.deepEqual(n.stages.map((stage) => [stage.name, stage.count, stage.amount, stage.weighted]), [
    ["Discovery", 3, 117000, 11700],
    ["Qualified", 2, 76000, 11400],
    ["Proposal", 1, 32000, 8000],
  ]);
});

test("the example's first quarter of 2027 is 90 days long", () => {
  assert.equal(F.dayNumber(2027, 3, 31) - F.dayNumber(2027, 1, 1) + 1, e.periodDays);
});

// The made-up segments.
function runGroups() {
  return C.calculate(
    { target: e.target, closed: e.closed, winRate: e.winRate, cycleDays: e.cycleDays, daysLeft: e.daysLeft, avgDeal: e.avgDeal, asOfDay: D.parseDate(e.asOf, false) },
    {
      deals: read.deals, stageRates: new Map(e.stageRates), ownerTargets: new Map(), hasOwner: read.has.owner, hasClose: read.has.close,
      hasGroup: read.has.group, groupLabel: "Segment", groupTargets: new Map(e.groupTargets),
    }
  );
}

test("the sample has three made-up segments, and three deals with none", () => {
  const segments = table.rows.map((row) => row[6]);
  assert.deepEqual([...new Set(segments)].sort(), ["", "Enterprise", "Mid-market", "Small business"]);
  assert.equal(segments.filter((segment) => segment === "").length, 3);
  assert.equal(read.has.group, true);
});

test("the example's segments are the figures the README gives, and they add up to the totals", () => {
  const r = runGroups();
  assert.deepEqual(r.groups.map((group) => [group.name, group.count, group.usableAmount, group.weighted, group.target, group.gap]), [
    ["Enterprise", 11, 559000, 207450, 300000, 92550],
    ["Mid-market", 15, 460000, 140600, 220000, 79400],
    ["Small business", 11, 194000, 42250, 100000, 57750],
    ["(unassigned)", 3, 31000, 7750, null, null],
  ]);
  assert.equal(r.groups.reduce((sum, group) => sum + group.count, 0), 40);
  assert.equal(r.groups.reduce((sum, group) => sum + group.amount, 0), r.open);
  assert.equal(r.groups.reduce((sum, group) => sum + group.usableAmount, 0), r.usable);
  assert.equal(r.groups.reduce((sum, group) => sum + group.weighted, 0), r.weighted);
  assert.deepEqual(r.groupSplit, { typedCount: 3, typedTotal: 620000, restCount: 1, rest: 0, over: 0 });
});

test("the example's made-up segment figures add up to the example's gap, and grouping changes no other figure", () => {
  assert.equal(e.groupTargets.reduce((sum, entry) => sum + entry[1], 0), e.target - e.closed);
  const plain = run();
  const grouped = runGroups();
  for (const key of ["open", "usable", "weighted", "landing", "shortfall", "newPipeline", "newDeals", "usableCoverage", "neededCoverage"]) assert.equal(grouped[key], plain[key], key);
  assert.deepEqual(grouped.owners, plain.owners);
  assert.deepEqual(grouped.stages, plain.stages);
  assert.equal(plain.hasGroups, false);
  assert.deepEqual(plain.groups, []);
});

// The made-up earlier file the example compares with.
const earlierFile = fs.readFileSync(path.join(__dirname, "..", "sample-deals-earlier.csv"), "utf8").replace(/\r\n/g, "\n");
const earlierTable = Csv.parse(Sample.CSV_EARLIER);
const mapping = D.guessColumns(table.headers);
const earlierRead = D.read(earlierTable, D.sameColumns(table.headers, mapping, earlierTable.headers).mapping, { dateOrder: "mdy" });

test("the earlier deals built into the page are the same text as the CSV file in the repo", () => {
  assert.equal(Sample.CSV_EARLIER, earlierFile);
});

test("the earlier file has the same columns, 37 deals, no row skipped, and is plainly made up", () => {
  assert.deepEqual(earlierTable.headers, table.headers);
  assert.equal(earlierRead.deals.length, 37);
  assert.equal(earlierRead.skipped, 0);
  earlierTable.rows.forEach((row) => assert.match(row[0], /^Example deal \d\d$/));
  assert.equal(new Set(earlierTable.rows.map((row) => row[0])).size, 37);
  assert.equal(new Set(table.rows.map((row) => row[0])).size, 40);
  assert.doesNotMatch(Sample.CSV_EARLIER, /@|https?:|\.com|Inc|LLC|Ltd/);
  // No deal in the earlier file was created after the day it stands for.
  earlierRead.deals.forEach((deal) => assert.ok(deal.createdDay <= D.parseDate("2027-02-01", false), deal.id));
});

test("the example shows every kind of change, and its month figures add up to the gap", () => {
  const r = C.calculate(
    { target: e.target, closed: e.closed, winRate: e.winRate, cycleDays: e.cycleDays, daysLeft: e.daysLeft, avgDeal: e.avgDeal, asOfDay: D.parseDate(e.asOf, false) },
    {
      deals: read.deals, stageRates: new Map(e.stageRates), hasOwner: true, hasClose: true, hasCreated: true, monthTargets: new Map(e.monthTargets),
      earlier: { deals: earlierRead.deals, closed: e.earlierClosed, hasStage: true, hasClose: true },
    }
  );
  const k = r.compare.kinds;
  assert.deepEqual(
    ["added", "removed", "amountUp", "amountDown", "stageForward", "stageBack", "stageMoved", "closePushed", "closePulled"].map((name) => k[name].count),
    [6, 3, 2, 2, 5, 2, 0, 5, 1]
  );
  assert.equal(r.compare.matched, 34);
  assert.equal(r.compare.leftCount, 0);
  assert.deepEqual([r.compare.earlier.usable, r.compare.now.usable], [1345000, 1244000]);
  assert.equal(e.monthTargets.reduce((sum, entry) => sum + entry[1], 0), r.remaining);
  assert.equal(r.months.rows.reduce((sum, row) => sum + row.usableAmount, 0), r.usable);
  assert.ok(e.earlierClosed < e.closed);
  assert.deepEqual([r.aging.over.count, r.aging.over.amount, r.aging.threshold], [21, 890000, e.cycleDays]);
});
