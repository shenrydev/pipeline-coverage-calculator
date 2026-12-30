// Tests for the math, in coverage.js.
const test = require("node:test");
const assert = require("node:assert/strict");

const C = require("../coverage.js");
const F = require("../format.js");

const AS_OF = F.dayNumber(2027, 2, 15);
const base = { target: 1000000, closed: 380000, open: 1200000, winRate: 25, cycleDays: 40, daysLeft: 44, avgDeal: 25000, asOfDay: AS_OF };
const quick = (changes) => C.calculate(Object.assign({}, base, changes), null);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`);

test("the gap to target is the target less what is closed", () => {
  const r = quick();
  assert.equal(r.remaining, 620000);
  assert.equal(r.hasTarget, true);
  assert.equal(r.met, false);
  assert.equal(r.mode, "quick");
});

test("coverage is open pipeline divided by the gap", () => {
  near(quick().coverage, 1200000 / 620000);
  near(quick().usableCoverage, 1200000 / 620000);
});

for (const [winRate, needed] of [[25, 4], [50, 2], [20, 5], [100, 1], [10, 10], [40, 2.5]]) {
  test(`at a ${winRate}% win rate the coverage needed is ${needed}x`, () => {
    near(quick({ winRate }).neededCoverage, needed);
  });
}

test("3x is the coverage needed at a win rate of one third, and only there", () => {
  near(quick({ winRate: C.THREE_X_WIN_RATE }).neededCoverage, 3);
  assert.ok(quick({ winRate: 33 }).neededCoverage > 3);
  assert.ok(quick({ winRate: 34 }).neededCoverage < 3);
});

test("weighted pipeline is open pipeline times the win rate, and landing adds what is closed", () => {
  const r = quick();
  assert.equal(r.weighted, 300000);
  assert.equal(r.landing, 680000);
  assert.equal(r.shortfall, 320000);
  assert.equal(r.surplus, 0);
  assert.equal(r.short, true);
});

test("new pipeline needed is the shortfall divided by the win rate", () => {
  const r = quick();
  assert.equal(r.newPipeline, 1280000);
  assert.equal(r.newDeals, 52);
});

test("the number of deals is rounded up, and a whole number stays as it is", () => {
  assert.equal(quick({ avgDeal: 1280000 }).newDeals, 1);
  assert.equal(quick({ avgDeal: 1280001 }).newDeals, 1);
  assert.equal(quick({ avgDeal: 1279999 }).newDeals, 2);
  assert.equal(quick({ avgDeal: 640000 }).newDeals, 2);
  assert.equal(quick({ avgDeal: 30000 }).newDeals, 43);
});

test("the last day to create a deal is the period end less the cycle", () => {
  const r = quick();
  assert.equal(F.isoDate(r.periodEndDay), "2027-03-31");
  assert.equal(F.isoDate(r.createByDay), "2027-02-19");
  assert.equal(r.daysToCreate, 4);
  assert.equal(r.createByPassed, false);
});

test("a cycle as long as the days left means the last day is today, which has not passed", () => {
  const r = quick({ cycleDays: 44 });
  assert.equal(r.createByDay, AS_OF);
  assert.equal(r.daysToCreate, 0);
  assert.equal(r.createByPassed, false);
});

test("a cycle longer than the days left means the last day has passed", () => {
  const r = quick({ cycleDays: 60 });
  assert.equal(F.isoDate(r.createByDay), "2027-01-30");
  assert.equal(r.daysToCreate, -16);
  assert.equal(r.createByPassed, true);
});

test("a zero win rate needs no division: nothing is expected and no amount is enough", () => {
  const r = quick({ winRate: 0 });
  assert.equal(r.zeroWinRate, true);
  assert.equal(r.neededCoverage, null);
  assert.equal(r.weighted, 0);
  assert.equal(r.landing, 380000);
  assert.equal(r.shortfall, 620000);
  assert.equal(r.newPipeline, null);
  assert.equal(r.newDeals, null);
});

test("a zero target is no target", () => {
  const r = quick({ target: 0 });
  assert.equal(r.hasTarget, false);
  assert.equal(r.remaining, null);
  assert.equal(r.coverage, null);
  assert.equal(r.shortfall, null);
  assert.equal(r.short, false);
  assert.equal(r.met, false);
  assert.equal(r.newPipeline, null);
});

test("a target already met needs no pipeline", () => {
  const r = quick({ closed: 1200000 });
  assert.equal(r.met, true);
  assert.equal(r.over, 200000);
  assert.equal(r.remaining, 0);
  assert.equal(r.coverage, null);
  assert.equal(r.shortfall, 0);
  assert.equal(r.newPipeline, 0);
  assert.equal(r.newDeals, 0);
  assert.equal(r.short, false);
});

test("a target met exactly is met, with nothing over", () => {
  const r = quick({ closed: 1000000 });
  assert.equal(r.met, true);
  assert.equal(r.over, 0);
});

test("enough pipeline means no shortfall and a surplus", () => {
  const r = quick({ open: 4000000 });
  assert.equal(r.landing, 1380000);
  assert.equal(r.shortfall, 0);
  assert.equal(r.surplus, 380000);
  assert.equal(r.short, false);
  assert.equal(r.newPipeline, 0);
  assert.equal(r.newDeals, 0);
});

test("landing exactly on the target is not short", () => {
  const r = quick({ open: 2480000 });
  assert.equal(r.landing, 1000000);
  assert.equal(r.short, false);
  assert.equal(r.surplus, 0);
});

test("with every input blank nothing is known and nothing throws", () => {
  for (const empty of [{}, null, undefined, 5, "text"]) {
    const r = C.calculate(empty, null);
    assert.equal(r.hasTarget, false);
    assert.equal(r.landing, null);
    assert.equal(r.neededCoverage, null);
    assert.equal(r.createByDay, null);
    assert.equal(r.createByPassed, false);
    assert.equal(r.newDeals, null);
  }
});

test("closed won left blank counts as nothing closed", () => {
  const r = quick({ closed: null });
  assert.equal(r.remaining, 1000000);
  assert.equal(r.landing, 300000);
});

test("a missing win rate leaves the landing unknown", () => {
  const r = quick({ winRate: null });
  assert.equal(r.weighted, null);
  assert.equal(r.landing, null);
  assert.equal(r.shortfall, null);
  assert.equal(r.neededCoverage, null);
  near(r.coverage, 1200000 / 620000);
});

test("a missing open pipeline leaves coverage and landing unknown", () => {
  const r = quick({ open: null });
  assert.equal(r.coverage, null);
  assert.equal(r.landing, null);
  near(r.neededCoverage, 4);
});

test("a missing average deal size leaves only the number of deals unknown", () => {
  const r = quick({ avgDeal: null });
  assert.equal(r.newPipeline, 1280000);
  assert.equal(r.newDeals, null);
  assert.equal(quick({ avgDeal: 0 }).newDeals, null);
});

test("missing days left or cycle leaves the dates unknown", () => {
  assert.equal(quick({ daysLeft: null }).periodEndDay, null);
  assert.equal(quick({ daysLeft: null }).createByDay, null);
  assert.equal(quick({ cycleDays: null }).createByDay, null);
  assert.equal(F.isoDate(quick({ cycleDays: null }).periodEndDay), "2027-03-31");
  assert.equal(quick({ asOfDay: null }).periodEndDay, null);
});

for (const bad of [-1, NaN, Infinity, -Infinity, "abc", "", "1,000", "-5", "1e5", {}, [], true, null, undefined]) {
  test(`an input of ${typeof bad === "string" ? JSON.stringify(bad) : String(bad)} is treated as missing`, () => {
    assert.equal(C.clean(bad, 1e12), null);
    const r = quick({ target: bad });
    assert.equal(r.hasTarget, false);
    assert.equal(quick({ winRate: bad }).landing, null);
    assert.equal(quick({ asOfDay: bad }).periodEndDay, null);
  });
}

test("a number written as plain text is read as that number", () => {
  assert.equal(C.clean("1000", 1e12), 1000);
  assert.equal(C.clean(" 25.5 ", 100), 25.5);
  assert.equal(quick({ target: "1000000" }).remaining, 620000);
});

test("huge inputs are capped, so no result is infinite or not a number", () => {
  const r = quick({ target: 1e300, closed: 1e200, open: 1e308, winRate: 1e9, cycleDays: 1e9, daysLeft: 1e9, avgDeal: 1e-300 });
  assert.equal(r.inputs.target, 1e12);
  assert.equal(r.inputs.winRate, 100);
  assert.equal(r.inputs.cycleDays, 3660);
  assert.equal(r.inputs.daysLeft, 3660);
  for (const key of ["remaining", "coverage", "weighted", "landing", "shortfall", "surplus", "newPipeline", "createByDay"]) {
    assert.ok(r[key] === null || Number.isFinite(r[key]), key);
  }
});

test("a tiny average deal size cannot make the number of deals infinite", () => {
  const r = quick({ avgDeal: 1e-300 });
  assert.ok(Number.isFinite(r.newDeals));
  assert.equal(quick({ avgDeal: 0.01 }).newDeals, 128000000);
});

test("part days are rounded: days left down and the cycle up", () => {
  const r = quick({ daysLeft: 44.9, cycleDays: 39.1 });
  assert.equal(r.inputs.daysLeft, 44);
  assert.equal(r.inputs.cycleDays, 40);
});

// Deals.
const END = AS_OF + 44;
const deal = (changes) => Object.assign({ row: 2, amount: 100000, stage: "Proposal", owner: "Avery", closeDay: AS_OF + 20, createdDay: AS_OF - 60 }, changes);
const withDeals = (deals, extra, inputs) =>
  C.calculate(Object.assign({}, base, inputs), Object.assign({ deals, stageRates: new Map(), ownerTargets: new Map(), hasOwner: true, hasClose: true }, extra));

test("with deals loaded, open pipeline is their total and the typed figure is ignored", () => {
  const r = withDeals([deal(), deal({ amount: 50000 })]);
  assert.equal(r.mode, "deals");
  assert.equal(r.open, 150000);
  assert.equal(r.usable, 150000);
  assert.equal(r.dealCount, 2);
});

test("a deal that closes after the period ends is set aside", () => {
  const r = withDeals([deal(), deal({ closeDay: END + 1, amount: 70000 }), deal({ closeDay: END })]);
  assert.deepEqual(r.late.afterEnd, { count: 1, amount: 70000 });
  assert.deepEqual(r.late.total, { count: 1, amount: 70000 });
  assert.equal(r.open, 270000);
  assert.equal(r.usable, 200000);
  near(r.coverage, 270000 / 620000);
  near(r.usableCoverage, 200000 / 620000);
});

test("a deal created too recently for an average cycle is set aside", () => {
  const r = withDeals([deal({ createdDay: END - 40 }), deal({ createdDay: END - 39, amount: 30000 })]);
  assert.deepEqual(r.late.tooNew, { count: 1, amount: 30000 });
  assert.equal(r.usable, 100000);
});

test("a deal that fails both timing rules is counted once, under its close date", () => {
  const r = withDeals([deal({ closeDay: END + 5, createdDay: AS_OF })]);
  assert.deepEqual(r.late.afterEnd, { count: 1, amount: 100000 });
  assert.deepEqual(r.late.tooNew, { count: 0, amount: 0 });
  assert.deepEqual(r.late.total, { count: 1, amount: 100000 });
});

test("without days left, no deal can be set aside for timing", () => {
  const r = withDeals([deal({ closeDay: END + 500 })], {}, { daysLeft: null });
  assert.equal(r.late.total.count, 0);
  assert.equal(r.usable, 100000);
});

test("without a cycle length, the created date rule is not applied", () => {
  const r = withDeals([deal({ createdDay: AS_OF })], {}, { cycleDays: null });
  assert.equal(r.late.total.count, 0);
});

test("a deal with no dates at all is usable", () => {
  const r = withDeals([deal({ closeDay: null, createdDay: null })], { hasClose: false });
  assert.equal(r.usable, 100000);
  assert.equal(r.flags.total, 0);
});

test("weighted pipeline uses each stage's own rate on usable deals only", () => {
  const r = withDeals(
    [deal({ stage: "Discovery" }), deal({ stage: "Proposal", amount: 200000 }), deal({ stage: "Proposal", closeDay: END + 1 })],
    { stageRates: new Map([["Discovery", 10], ["Proposal", 40]]) }
  );
  assert.equal(r.weighted, 10000 + 80000);
  assert.equal(r.landing, 470000);
  assert.deepEqual(r.stages, [
    { name: "Discovery", count: 1, amount: 100000, usableCount: 1, usableAmount: 100000, rate: 10, rateIsOwn: true, weighted: 10000 },
    { name: "Proposal", count: 2, amount: 300000, usableCount: 1, usableAmount: 200000, rate: 40, rateIsOwn: true, weighted: 80000 },
  ]);
});

test("a stage with no rate of its own uses the overall win rate", () => {
  const r = withDeals([deal({ stage: "Discovery" }), deal({ stage: "Other" })], { stageRates: new Map([["Discovery", 10]]) });
  assert.equal(r.stages[1].rate, 25);
  assert.equal(r.stages[1].rateIsOwn, false);
  assert.equal(r.weighted, 10000 + 25000);
});

test("with no stage rates, the weighted pipeline is the same as the quick figure", () => {
  const r = withDeals([deal(), deal({ stage: "Discovery" })]);
  assert.equal(r.weighted, 50000);
});

test("a stage rate above 100 is capped and one that is not a number is ignored", () => {
  const r = withDeals([deal({ stage: "A" }), deal({ stage: "B" }), deal({ stage: "C" })], {
    stageRates: new Map([["A", 500], ["B", "abc"], ["C", -5]]),
  });
  assert.deepEqual(r.stages.map((stage) => stage.rate), [100, 25, 25]);
});

test("a stage rate of zero is a rate, not a blank", () => {
  const r = withDeals([deal()], { stageRates: new Map([["Proposal", 0]]) });
  assert.equal(r.stages[0].rate, 0);
  assert.equal(r.stages[0].rateIsOwn, true);
  assert.equal(r.weighted, 0);
});

test("with no overall win rate and no stage rate, the weighted pipeline is unknown", () => {
  const r = withDeals([deal()], {}, { winRate: null });
  assert.equal(r.stages[0].rate, null);
  assert.equal(r.stages[0].weighted, null);
  assert.equal(r.weighted, null);
  assert.equal(r.landing, null);
});

test("with every stage rate typed, the landing is known without an overall win rate", () => {
  const r = withDeals([deal()], { stageRates: new Map([["Proposal", 50]]) }, { winRate: null });
  assert.equal(r.weighted, 50000);
  assert.equal(r.shortfall, 570000);
  assert.equal(r.newPipeline, null);
});

test("stage rates that are not a Map are ignored", () => {
  for (const bad of [null, undefined, { Proposal: 90 }, [["Proposal", 90]], "text"]) {
    assert.equal(withDeals([deal()], { stageRates: bad }).weighted, 25000);
  }
});

test("a deal with no amount is flagged and counts as zero", () => {
  const r = withDeals([deal({ amount: null }), deal({ amount: 0, row: 3 }), deal()]);
  assert.equal(r.flags.noAmount.count, 2);
  assert.equal(r.open, 100000);
  assert.equal(r.dealCount, 3);
  assert.deepEqual(r.flags.items.map((item) => item.reasons), [["noAmount"], ["noAmount"]]);
});

test("a close date in the past is flagged and stays usable", () => {
  const r = withDeals([deal({ closeDay: AS_OF - 1 }), deal({ closeDay: AS_OF })]);
  assert.deepEqual(r.flags.pastClose, { count: 1, amount: 100000 });
  assert.equal(r.usable, 200000);
  assert.equal(r.flags.total, 1);
});

test("a missing close date is flagged only when the file has a close date column", () => {
  assert.deepEqual(withDeals([deal({ closeDay: null })]).flags.noCloseDate, { count: 1, amount: 100000 });
  assert.equal(withDeals([deal({ closeDay: null })], { hasClose: false }).flags.noCloseDate.count, 0);
});

test("a deal with two problems is one flagged deal with two reasons", () => {
  const r = withDeals([deal({ amount: null, closeDay: null, row: 9 })]);
  assert.equal(r.flags.total, 1);
  assert.deepEqual(r.flags.items[0], { row: 9, amount: null, stage: "Proposal", owner: "Avery", closeDay: null, reasons: ["noAmount", "noCloseDate"] });
});

test("only the first 25 flagged deals are listed, and the rest are counted", () => {
  const deals = Array.from({ length: 40 }, (_, i) => deal({ amount: null, row: i + 2 }));
  const r = withDeals(deals);
  assert.equal(r.flags.total, 40);
  assert.equal(r.flags.items.length, 25);
  assert.equal(r.flags.more, 15);
});

test("owners are listed by open pipeline, largest first, with an even share of the gap", () => {
  const r = withDeals([deal({ owner: "Avery" }), deal({ owner: "Jordan", amount: 300000 }), deal({ owner: "Avery", amount: 50000 })]);
  assert.deepEqual(r.owners.map((owner) => owner.name), ["Jordan", "Avery"]);
  assert.equal(r.owners[0].target, 310000);
  assert.equal(r.owners[0].targetIsOwn, false);
  near(r.owners[0].coverage, 300000 / 310000);
  assert.equal(r.owners[0].weighted, 75000);
  assert.equal(r.owners[0].gap, 235000);
  assert.equal(r.owners[1].count, 2);
  assert.equal(r.owners[1].usableAmount, 150000);
});

test("a typed owner target replaces that owner's share, and the rest of the gap is split between the others", () => {
  const r = withDeals([deal({ owner: "Avery" }), deal({ owner: "Jordan" })], { ownerTargets: new Map([["Avery", 50000]]) });
  const avery = r.owners.find((owner) => owner.name === "Avery");
  const jordan = r.owners.find((owner) => owner.name === "Jordan");
  assert.equal(avery.target, 50000);
  assert.equal(avery.targetIsOwn, true);
  assert.equal(avery.coverage, 2);
  assert.equal(avery.gap, 25000);
  assert.equal(jordan.target, 570000);
  assert.equal(jordan.targetIsOwn, false);
  assert.deepEqual(r.ownerSplit, { typedCount: 1, typedTotal: 50000, restCount: 1, rest: 570000, share: 570000, over: 0, under: 0 });
});

test("with no owner figure typed, the whole gap is split evenly", () => {
  const r = withDeals([deal({ owner: "Avery" }), deal({ owner: "Jordan" })]);
  assert.deepEqual(r.ownerSplit, { typedCount: 0, typedTotal: 0, restCount: 2, rest: 620000, share: 310000, over: 0, under: 0 });
  assert.equal(r.owners[0].target + r.owners[1].target, r.remaining);
});

test("one owner's typed figure re-splits the rest, so the owners always add up to the gap", () => {
  const deals = ["Priya", "Avery", "Mateo", "Jordan"].map((owner) => deal({ owner }));
  const r = withDeals(deals, { ownerTargets: new Map([["Priya", 400000]]) });
  assert.deepEqual(r.owners.map((owner) => owner.name), ["Avery", "Jordan", "Mateo", "Priya"]);
  assert.deepEqual(r.owners.map((owner) => owner.target), [220000 / 3, 220000 / 3, 220000 / 3, 400000]);
  near(r.owners.reduce((sum, owner) => sum + owner.target, 0), 620000);
  near(r.ownerSplit.share, 220000 / 3);
  assert.equal(r.ownerSplit.over, 0);
});

test("typed owner figures that add up to more than the gap leave nothing for the others, and say by how much", () => {
  const deals = ["Priya", "Avery", "Mateo"].map((owner) => deal({ owner }));
  const r = withDeals(deals, { ownerTargets: new Map([["Priya", 400000], ["Avery", 300000]]) });
  const mateo = r.owners.find((owner) => owner.name === "Mateo");
  assert.equal(mateo.target, 0);
  assert.equal(mateo.coverage, null);
  assert.equal(mateo.gap, 0);
  assert.deepEqual(r.ownerSplit, { typedCount: 2, typedTotal: 700000, restCount: 1, rest: 0, share: 0, over: 80000, under: 0 });
});

test("when every owner has a typed figure, the split says how far the total is from the gap", () => {
  const deals = ["Priya", "Avery"].map((owner) => deal({ owner }));
  const less = withDeals(deals, { ownerTargets: new Map([["Priya", 400000], ["Avery", 100000]]) });
  assert.deepEqual(less.ownerSplit, { typedCount: 2, typedTotal: 500000, restCount: 0, rest: 120000, share: null, over: 0, under: 120000 });
  const exact = withDeals(deals, { ownerTargets: new Map([["Priya", 400000], ["Avery", 220000]]) });
  assert.equal(exact.ownerSplit.over, 0);
  assert.equal(exact.ownerSplit.under, 0);
  const more = withDeals(deals, { ownerTargets: new Map([["Priya", 400000], ["Avery", 300000]]) });
  assert.equal(more.ownerSplit.over, 80000);
});

test("with no target there is no owner split to describe", () => {
  const r = withDeals([deal()], {}, { target: null });
  assert.equal(r.owners[0].target, null);
  assert.equal(r.ownerSplit, null);
  assert.equal(withDeals([deal()], { hasOwner: false }).ownerSplit, null);
});

test("an owner target of zero gives no coverage figure and no gap", () => {
  const r = withDeals([deal()], { ownerTargets: new Map([["Avery", 0]]) });
  assert.equal(r.owners[0].coverage, null);
  assert.equal(r.owners[0].gap, 0);
});

test("an owner's late deals are left out of that owner's usable pipeline", () => {
  const r = withDeals([deal(), deal({ closeDay: END + 9 })]);
  assert.equal(r.owners[0].amount, 200000);
  assert.equal(r.owners[0].usableAmount, 100000);
  assert.equal(r.owners[0].weighted, 25000);
});

test("without an owner column there is no owner table", () => {
  const r = withDeals([deal()], { hasOwner: false });
  assert.equal(r.hasOwners, false);
  assert.deepEqual(r.owners, []);
});

test("past 50 owners, the smallest are added together in one row", () => {
  const deals = Array.from({ length: 60 }, (_, i) => deal({ owner: "Owner " + String(i).padStart(2, "0"), amount: 1000 * (60 - i) }));
  const r = withDeals(deals);
  assert.equal(r.owners.length, 50);
  const last = r.owners[49];
  assert.equal(last.name, C.OTHER_OWNERS);
  assert.equal(last.lumped, 11);
  assert.equal(last.count, 11);
  assert.equal(last.amount, 1000 * (11 + 10 + 9 + 8 + 7 + 6 + 5 + 4 + 3 + 2 + 1));
  assert.equal(r.owners.reduce((sum, owner) => sum + owner.amount, 0), r.open);
  near(r.owners[0].target, 620000 / 50);
});

test("when the target is met, owners have nothing left to close", () => {
  const r = withDeals([deal()], {}, { closed: 2000000 });
  assert.equal(r.owners[0].target, 0);
  assert.equal(r.owners[0].coverage, null);
  assert.equal(r.owners[0].gap, 0);
});

test("stage and owner names that match built-in property names are kept as plain names", () => {
  const r = withDeals(
    [deal({ stage: "__proto__", owner: "constructor" }), deal({ stage: "toString", owner: "hasOwnProperty" })],
    { stageRates: new Map([["__proto__", 50]]), ownerTargets: new Map([["constructor", 1000]]) }
  );
  assert.deepEqual(r.stages.map((stage) => [stage.name, stage.rate]), [["__proto__", 50], ["toString", 25]]);
  assert.equal(r.owners.find((owner) => owner.name === "constructor").target, 1000);
  assert.equal({}.rate, undefined);
});

test("deals that are not objects, or have odd values, are skipped or cleaned without throwing", () => {
  const r = withDeals([null, 5, "text", deal({ amount: "abc", closeDay: "soon", createdDay: {}, stage: 5, owner: null, row: "x" }), deal({ amount: -5 }), deal({ amount: Infinity })]);
  assert.equal(r.dealCount, 3);
  assert.equal(r.open, 0);
  assert.equal(r.flags.noAmount.count, 3);
  assert.equal(r.flags.items[0].row, null);
});

test("an empty list of deals is still deal mode, with nothing in it", () => {
  const r = withDeals([]);
  assert.equal(r.mode, "deals");
  assert.equal(r.open, 0);
  assert.equal(r.weighted, 0);
  assert.equal(r.landing, 380000);
  assert.deepEqual(r.owners, []);
});

test("20,000 deals are added up without trouble", () => {
  const deals = Array.from({ length: 20000 }, (_, i) => deal({ row: i + 2, amount: 1000, owner: "Owner " + (i % 7), stage: "Stage " + (i % 5) }));
  const r = withDeals(deals);
  assert.equal(r.open, 20000000);
  assert.equal(r.weighted, 5000000);
  assert.equal(r.owners.length, 7);
  assert.equal(r.stages.length, 5);
});

// The slippage what-if: a percent of usable pipeline, by amount, that the
// person expects to push out of the period.
test("with no push out percent there is no what-if, and nothing else changes", () => {
  assert.equal(quick().slip, null);
  assert.equal(quick({ slip: null }).slip, null);
  assert.equal(quick({ slip: 0 }).slip, null);
  assert.equal(quick({ slip: "" }).slip, null);
  const plain = quick();
  const withSlip = quick({ slip: 30 });
  for (const key of ["open", "usable", "weighted", "landing", "shortfall", "newPipeline", "newDeals", "coverage", "usableCoverage"]) assert.equal(withSlip[key], plain[key], key);
});

test("a push out percent takes that share off the open pipeline and works the rest out again", () => {
  const r = quick({ slip: 20 });
  assert.equal(r.slip.rate, 20);
  assert.equal(r.slip.byStage, false);
  assert.equal(r.slip.pushed, 240000);
  assert.equal(r.slip.pushedShare, 20);
  assert.equal(r.slip.usable, 960000);
  near(r.slip.usableCoverage, 960000 / 620000);
  assert.equal(r.slip.weighted, 240000);
  assert.equal(r.slip.landing, 620000);
  assert.equal(r.slip.shortfall, 380000);
  assert.equal(r.slip.short, true);
  assert.equal(r.slip.newPipeline, 1520000);
  assert.equal(r.slip.newDeals, 61);
  // As it stands: short by 320,000 and 52 deals.
  assert.equal(r.shortfall, 320000);
  assert.equal(r.newDeals, 52);
});

test("slippage can turn on pace into short", () => {
  const r = quick({ open: 2600000, slip: 10 });
  assert.equal(r.short, false);
  assert.equal(r.surplus, 30000);
  assert.equal(r.slip.short, true);
  assert.equal(r.slip.shortfall, 35000);
  assert.equal(r.slip.surplus, 0);
});

test("when everything pushes out, the landing is what is already closed", () => {
  const r = quick({ slip: 100 });
  assert.equal(r.slip.usable, 0);
  assert.equal(r.slip.usableCoverage, 0);
  assert.equal(r.slip.weighted, 0);
  assert.equal(r.slip.landing, 380000);
  assert.equal(r.slip.newPipeline, 2480000);
});

for (const [name, slip] of [["a negative number", -20], ["text", "abc"], ["markup", "<script>"], ["not a number", NaN], ["infinity", Infinity], ["an object", {}], ["a list", [20]], ["true", true]]) {
  test(`a push out percent that is ${name} is treated as blank`, () => {
    const r = quick({ slip });
    assert.equal(r.inputs.slip, null);
    assert.equal(r.slip, null);
  });
}

test("a push out percent over 100 is capped at 100, so pipeline can never go below zero", () => {
  const r = quick({ slip: 1e9 });
  assert.equal(r.inputs.slip, 100);
  assert.equal(r.slip.usable, 0);
  assert.equal(r.slip.pushed, 1200000);
});

test("the what-if says what is missing instead of guessing", () => {
  const noOpen = quick({ open: null, slip: 20 });
  assert.equal(noOpen.slip.pushed, null);
  assert.equal(noOpen.slip.usable, null);
  assert.equal(noOpen.slip.landing, null);
  const noRate = quick({ winRate: null, slip: 20 });
  assert.equal(noRate.slip.usable, 960000);
  assert.equal(noRate.slip.weighted, null);
  assert.equal(noRate.slip.newDeals, null);
  const zeroRate = quick({ winRate: 0, slip: 20 });
  assert.equal(zeroRate.slip.landing, 380000);
  assert.equal(zeroRate.slip.newPipeline, null);
});

test("when the target is already met, the what-if has no shortfall", () => {
  const r = quick({ closed: 1200000, slip: 50 });
  assert.equal(r.met, true);
  assert.equal(r.slip.shortfall, 0);
  assert.equal(r.slip.newDeals, 0);
  assert.equal(r.slip.usableCoverage, null);
});

test("with deals loaded, the overall percent comes off each stage's usable pipeline", () => {
  const r = withDeals(
    [deal({ stage: "Discovery" }), deal({ stage: "Proposal", amount: 200000 }), deal({ stage: "Proposal", closeDay: END + 1 })],
    { stageRates: new Map([["Discovery", 10], ["Proposal", 40]]) },
    { slip: 25 }
  );
  assert.equal(r.usable, 300000);
  assert.equal(r.slip.pushed, 75000);
  assert.equal(r.slip.usable, 225000);
  assert.equal(r.slip.weighted, 7500 + 60000);
  assert.equal(r.slip.landing, 447500);
  assert.equal(r.slip.byStage, false);
  assert.deepEqual(r.slip.stages, [
    { name: "Discovery", usableAmount: 100000, slipRate: 25, slipIsOwn: false, pushed: 25000, usableAfter: 75000, rate: 10, weightedAfter: 7500 },
    { name: "Proposal", usableAmount: 200000, slipRate: 25, slipIsOwn: false, pushed: 50000, usableAfter: 150000, rate: 40, weightedAfter: 60000 },
  ]);
  // The figures as they stand, and the stage rows, are untouched.
  assert.equal(r.weighted, 90000);
  assert.deepEqual(Object.keys(r.stages[0]), ["name", "count", "amount", "usableCount", "usableAmount", "rate", "rateIsOwn", "weighted"]);
});

test("a stage's own push out percent replaces the overall one for that stage", () => {
  const r = withDeals(
    [deal({ stage: "Discovery" }), deal({ stage: "Proposal", amount: 200000 })],
    { stageRates: new Map([["Discovery", 10], ["Proposal", 40]]), stageSlips: new Map([["Discovery", 50], ["Other", 90]]) },
    { slip: 10 }
  );
  assert.equal(r.slip.byStage, true);
  assert.deepEqual(r.slip.stages.map((stage) => [stage.name, stage.slipRate, stage.slipIsOwn, stage.pushed]), [["Discovery", 50, true, 50000], ["Proposal", 10, false, 20000]]);
  assert.equal(r.slip.pushed, 70000);
  near(r.slip.pushedShare, (70000 / 300000) * 100);
  assert.equal(r.slip.weighted, 5000 + 72000);
});

test("a stage percent alone turns the what-if on, and a stage set to zero is left whole", () => {
  const on = withDeals([deal({ stage: "Discovery" }), deal({ stage: "Proposal" })], { stageSlips: new Map([["Discovery", 40]]) });
  assert.equal(on.slip.rate, null);
  assert.equal(on.slip.byStage, true);
  assert.equal(on.slip.pushed, 40000);
  const zero = withDeals([deal({ stage: "Discovery" }), deal({ stage: "Proposal" })], { stageSlips: new Map([["Discovery", 0]]) }, { slip: 20 });
  assert.deepEqual(zero.slip.stages.map((stage) => stage.pushed), [0, 20000]);
  const off = withDeals([deal()], { stageSlips: new Map([["Proposal", 0]]) });
  assert.equal(off.slip, null);
});

test("stage push out percents that are not usable numbers are ignored, and one over 100 is capped", () => {
  const r = withDeals(
    [deal({ stage: "A" }), deal({ stage: "B" }), deal({ stage: "C" }), deal({ stage: "__proto__" })],
    { stageSlips: new Map([["A", -5], ["B", "<script>"], ["C", 500], ["__proto__", 50]]) },
    { slip: 10 }
  );
  assert.deepEqual(r.slip.stages.map((stage) => [stage.name, stage.slipRate]), [["A", 10], ["B", 10], ["C", 100], ["__proto__", 50]]);
  assert.equal({}.slipRate, undefined);
  for (const bad of [null, undefined, {}, [], "text", { Proposal: 50 }]) {
    const other = withDeals([deal()], { stageSlips: bad }, { slip: 10 });
    assert.equal(other.slip.pushed, 10000);
  }
});

test("pipeline that cannot close in time is never pushed out twice", () => {
  const r = withDeals([deal(), deal({ closeDay: END + 1, amount: 70000 })], {}, { slip: 50 });
  assert.equal(r.usable, 100000);
  assert.equal(r.slip.pushed, 50000);
  assert.equal(r.slip.usable, 50000);
});

// The next period, from the same deals.
const next = (deals, inputs, extra) => withDeals(deals, extra, Object.assign({ periodDays: 90, nextTarget: 400000 }, inputs)).next;

test("there is no next period without deals, without an end date or without a period length", () => {
  assert.equal(quick({ periodDays: 90, nextTarget: 400000 }).next, null);
  assert.equal(next([deal()], { periodDays: null }), null);
  assert.equal(next([deal()], { daysLeft: null }), null);
  assert.equal(withDeals([deal()]).next, null);
});

test("the next period starts the day after this one ends and runs the same number of days", () => {
  const n = next([deal()]);
  assert.equal(n.startDay, END + 1);
  assert.equal(n.endDay, END + 90);
  assert.equal(F.isoDate(n.startDay), "2027-04-01");
  assert.equal(F.isoDate(n.endDay), "2027-06-29");
  assert.equal(next([deal()], { periodDays: 1 }).endDay, END + 1);
  assert.equal(next([deal()], { periodDays: 90.9 }).endDay, END + 90);
});

for (const [name, periodDays] of [["zero", 0], ["less than a day", 0.5], ["a negative number", -90], ["text", "ninety"], ["not a number", NaN], ["infinity", Infinity], ["markup", "<img>"]]) {
  test(`a period length that is ${name} gives no next period`, () => {
    assert.equal(next([deal({ closeDay: END + 5 })], { periodDays }), null);
  });
}

test("a period length past ten years is capped", () => {
  assert.equal(next([deal()], { periodDays: 1e9 }).endDay, END + C.MAX_DAYS);
});

test("only deals that cannot close in this period and close inside the next one start it", () => {
  const n = next([
    deal({ closeDay: END, amount: 1 }),
    deal({ closeDay: END + 1, amount: 20 }),
    deal({ closeDay: END + 90, amount: 300 }),
    deal({ closeDay: END + 91, amount: 4000 }),
    deal({ closeDay: AS_OF - 5, amount: 50000 }),
  ]);
  assert.equal(n.count, 2);
  assert.equal(n.amount, 320);
  assert.deepEqual(n.beyond, { count: 1, amount: 4000 });
});

test("a deal set aside for being too new counts only when its close date is inside the next period", () => {
  const n = next([
    deal({ createdDay: END - 10, closeDay: AS_OF + 20, amount: 100 }),
    deal({ createdDay: END - 10, closeDay: null, amount: 2000 }),
    deal({ createdDay: END - 10, closeDay: END + 30, amount: 30000 }),
  ]);
  assert.equal(n.count, 1);
  assert.equal(n.amount, 30000);
  assert.deepEqual(n.beyond, { count: 2, amount: 2100 });
});

test("the next period's weighted amount uses each stage's win rate", () => {
  const n = next(
    [deal({ stage: "Discovery", closeDay: END + 5 }), deal({ stage: "Discovery", closeDay: END + 6, amount: 50000 }), deal({ stage: "Other", closeDay: END + 7, amount: 40000 }), deal({ stage: "Proposal" })],
    {},
    { stageRates: new Map([["Discovery", 10]]) }
  );
  assert.deepEqual(n.stages, [
    { name: "Discovery", count: 2, amount: 150000, rate: 10, weighted: 15000 },
    { name: "Other", count: 1, amount: 40000, rate: 25, weighted: 10000 },
  ]);
  assert.equal(n.weighted, 25000);
  assert.equal(n.amount, 190000);
});

test("the next period's weighted amount is unknown when a stage has no rate at all", () => {
  const n = next([deal({ stage: "Discovery", closeDay: END + 5 }), deal({ stage: "Other", closeDay: END + 7 })], { winRate: null }, { stageRates: new Map([["Discovery", 10]]) });
  assert.equal(n.weighted, null);
  assert.deepEqual(n.stages.map((stage) => stage.weighted), [10000, null]);
});

test("coverage at the start is the starting pipeline divided by the next target", () => {
  const n = next([deal({ closeDay: END + 5 }), deal({ closeDay: END + 6 })]);
  assert.equal(n.target, 400000);
  assert.equal(n.coverage, 0.5);
});

for (const [name, nextTarget] of [["blank", null], ["zero", 0], ["a negative number", -5], ["text", "lots"], ["markup", "<script>"], ["not a number", NaN]]) {
  test(`a next target that is ${name} gives no coverage and still shows the starting pipeline`, () => {
    const n = next([deal({ closeDay: END + 5 })], { nextTarget });
    assert.equal(n.coverage, null);
    assert.equal(n.amount, 100000);
  });
}

test("a next period with nothing in it is empty, not missing", () => {
  const n = next([deal()]);
  assert.equal(n.count, 0);
  assert.equal(n.amount, 0);
  assert.equal(n.weighted, 0);
  assert.equal(n.coverage, 0);
  assert.deepEqual(n.stages, []);
});

test("stage names in the next period are kept in a Map, so a hostile one cannot reach an object's own keys", () => {
  const n = next([deal({ stage: "__proto__", closeDay: END + 5 }), deal({ stage: "constructor", closeDay: END + 5 }), deal({ stage: 5, closeDay: END + 5 })]);
  assert.deepEqual(n.stages.map((stage) => stage.name), ["__proto__", "constructor", ""]);
  assert.equal({}.amount, undefined);
});

test("the next period and the what-if leave the figures for this period alone", () => {
  const deals = [deal(), deal({ closeDay: END + 5, amount: 70000 })];
  const plain = withDeals(deals);
  const both = withDeals(deals, { stageSlips: new Map([["Proposal", 30]]) }, { slip: 20, periodDays: 90, nextTarget: 5 });
  for (const key of ["open", "usable", "weighted", "landing", "shortfall", "newPipeline", "newDeals", "coverage", "usableCoverage", "createByDay"]) assert.equal(both[key], plain[key], key);
  assert.deepEqual(both.stages, plain.stages);
  assert.deepEqual(both.late, plain.late);
  assert.deepEqual(both.owners, plain.owners);
});

// Groups: any column of the file, such as segment or region.
const grouped = (deals, extra, inputs) => withDeals(deals, Object.assign({ hasGroup: true, groupLabel: "Segment", groupTargets: new Map() }, extra), inputs);

test("without a grouping column there are no groups, and nothing else changes", () => {
  const deals = [deal({ group: "West" }), deal({ amount: 50000 })];
  const plain = withDeals(deals);
  assert.equal(plain.hasGroups, false);
  assert.deepEqual(plain.groups, []);
  assert.equal(plain.groupSplit, null);
  assert.equal(plain.groupLabel, "");
  const withGroups = grouped(deals);
  for (const key of Object.keys(plain)) {
    if (["groups", "hasGroups", "groupSplit", "groupLabel"].includes(key)) continue;
    assert.deepEqual(withGroups[key], plain[key], key);
  }
});

test("groups are listed by open pipeline, largest first, with the same usable and weighted math as owners", () => {
  const r = grouped([
    deal({ group: "West", owner: "West" }),
    deal({ group: "East", owner: "East", amount: 300000 }),
    deal({ group: "West", owner: "West", amount: 50000, closeDay: END + 5 }),
    deal({ group: "East", owner: "East", amount: 20000, stage: "Late" }),
  ], { stageRates: new Map([["Late", 80]]) });
  assert.deepEqual(r.groups.map((group) => [group.name, group.count, group.amount, group.usableAmount, group.weighted]), [
    ["East", 2, 320000, 320000, 91000],
    ["West", 2, 150000, 100000, 25000],
  ]);
  // The same deals keyed by owner give the same four figures.
  r.groups.forEach((group, index) => {
    for (const key of ["name", "count", "amount", "usableAmount", "weighted"]) assert.equal(group[key], r.owners[index][key], key);
  });
  assert.equal(r.groups.reduce((sum, group) => sum + group.weighted, 0), r.weighted);
  assert.equal(r.groups.reduce((sum, group) => sum + group.usableAmount, 0), r.usable);
});

test("with no group figure typed, no group gets a share of the gap, a coverage or an expected gap", () => {
  const r = grouped([deal({ group: "West" }), deal({ group: "East" })]);
  r.groups.forEach((group) => {
    assert.equal(group.target, null);
    assert.equal(group.targetIsOwn, false);
    assert.equal(group.coverage, null);
    assert.equal(group.gap, null);
    assert.equal("weightedKnown" in group, false);
  });
  assert.deepEqual(r.groupSplit, { typedCount: 0, typedTotal: 0, restCount: 2, rest: 620000, over: 0 });
});

test("a typed group figure gives that group coverage and a gap by the owner math, and leaves the others with none", () => {
  const deals = [deal({ group: "West", owner: "West" }), deal({ group: "East", owner: "East", amount: 300000 })];
  const r = grouped(deals, { groupTargets: new Map([["West", 50000]]), ownerTargets: new Map([["West", 50000]]) });
  const west = r.groups.find((group) => group.name === "West");
  const east = r.groups.find((group) => group.name === "East");
  assert.equal(west.target, 50000);
  assert.equal(west.targetIsOwn, true);
  assert.equal(west.coverage, 2);
  assert.equal(west.gap, 25000);
  const owner = r.owners.find((entry) => entry.name === "West");
  assert.equal(west.coverage, owner.coverage);
  assert.equal(west.gap, owner.gap);
  assert.equal(east.target, null);
  assert.equal(east.coverage, null);
  assert.equal(east.gap, null);
  assert.deepEqual(r.groupSplit, { typedCount: 1, typedTotal: 50000, restCount: 1, rest: 570000, over: 0 });
});

test("typed group figures over the gap are measured, and a group figure of zero gives no coverage", () => {
  const deals = [deal({ group: "West" }), deal({ group: "East" })];
  const over = grouped(deals, { groupTargets: new Map([["West", 500000], ["East", 200000]]) });
  assert.deepEqual(over.groupSplit, { typedCount: 2, typedTotal: 700000, restCount: 0, rest: 0, over: 80000 });
  const zero = grouped(deals, { groupTargets: new Map([["West", 0]]) });
  assert.equal(zero.groups.find((group) => group.name === "West").coverage, null);
  assert.equal(zero.groups.find((group) => group.name === "West").gap, 0);
});

test("a deal with a blank, missing or odd group goes in the unassigned group", () => {
  const r = grouped([deal({ group: "" }), deal({}), deal({ group: 5 }), deal({ group: null }), deal({ group: "(unassigned)" }), deal({ group: "West", amount: 1 })]);
  assert.deepEqual(r.groups.map((group) => [group.name, group.count]), [["(unassigned)", 5], ["West", 1]]);
  assert.equal(C.NO_GROUP, "(unassigned)");
  assert.equal(C.NO_GROUP, require("../deals.js").NO_GROUP);
});

test("past 50 groups, the smallest are added together in one row that takes no figure", () => {
  const deals = Array.from({ length: 70 }, (_, i) => deal({ group: "Group " + String(i).padStart(2, "0"), amount: 1000 * (70 - i) }));
  const r = grouped(deals, { groupTargets: new Map([["All other groups", 5], ["Group 69", 7], ["Group 00", 9]]) });
  assert.equal(r.groups.length, 50);
  const last = r.groups[49];
  assert.equal(last.name, "All other groups");
  assert.equal(last.lumped, 21);
  assert.equal(last.target, null);
  assert.equal(r.groups[0].target, 9);
  assert.equal(r.groups.reduce((sum, group) => sum + group.amount, 0), r.open);
  assert.equal(r.groupSplit.typedCount, 1);
});

test("a group's weighted pipeline is unknown when a stage has no rate, and its gap waits for one", () => {
  const r = grouped([deal({ group: "West" })], { groupTargets: new Map([["West", 50000]]) }, { winRate: null });
  assert.equal(r.groups[0].weighted, null);
  assert.equal(r.groups[0].coverage, 2);
  assert.equal(r.groups[0].gap, null);
});

test("with no target, groups still show their pipeline and a typed figure still works", () => {
  const r = grouped([deal({ group: "West" })], { groupTargets: new Map([["West", 50000]]) }, { target: null });
  assert.equal(r.groupSplit, null);
  assert.equal(r.groups[0].usableAmount, 100000);
  assert.equal(r.groups[0].coverage, 2);
});

test("group names that match built-in property names are kept as plain names, and bad figures are ignored", () => {
  const r = grouped(
    [deal({ group: "__proto__" }), deal({ group: "constructor", amount: 5 }), deal({ group: "toString", amount: 4 })],
    { groupTargets: new Map([["__proto__", 1000], ["constructor", -5], ["toString", "abc"]]) }
  );
  assert.deepEqual(r.groups.map((group) => [group.name, group.target]), [["__proto__", 1000], ["constructor", null], ["toString", null]]);
  assert.equal({}.polluted, undefined);
  const noMap = grouped([deal({ group: "West" })], { groupTargets: { West: 5 } });
  assert.equal(noMap.groups[0].target, null);
  assert.equal(grouped([deal({ group: "West" })], { groupLabel: 7 }).groupLabel, "Group");
});

// Coverage needed, worked backwards from the person's own win rate.
test("the pipeline needed is the gap divided by the win rate, set beside the pipeline there is", () => {
  const r = C.calculate(base, null);
  assert.deepEqual(r.needed.overall, { rate: 25, pipeline: 2480000, coverage: 4, have: 1200000, haveCoverage: 1200000 / 620000, difference: -1280000 });
  assert.equal(r.needed.byStage, null);
  // It is the same figure the tool already gave as a multiple.
  assert.equal(r.needed.overall.coverage, r.neededCoverage);
  near(r.needed.overall.pipeline / r.remaining, r.neededCoverage);
});

for (const [winRate, pipeline, coverage] of [
  [50, 1240000, 2],
  [100, 620000, 1],
  [20, 3100000, 5],
  [12.5, 4960000, 8],
]) {
  test(`at a ${winRate}% win rate a gap of 620,000 takes ${pipeline} of open pipeline, which is ${coverage}x`, () => {
    const r = C.calculate(Object.assign({}, base, { winRate }), null);
    near(r.needed.overall.pipeline, pipeline);
    near(r.needed.overall.coverage, coverage);
  });
}

test("the pipeline needed says nothing it does not know: no target, no win rate, a zero win rate, no open pipeline", () => {
  assert.equal(C.calculate(Object.assign({}, base, { target: null }), null).needed.overall, null);
  assert.equal(C.calculate(Object.assign({}, base, { winRate: null }), null).needed.overall, null);
  const zero = C.calculate(Object.assign({}, base, { winRate: 0 }), null).needed.overall;
  assert.deepEqual([zero.rate, zero.pipeline, zero.coverage, zero.difference], [0, null, null, null]);
  const noOpen = C.calculate(Object.assign({}, base, { open: null }), null).needed.overall;
  assert.deepEqual([noOpen.pipeline, noOpen.have, noOpen.haveCoverage, noOpen.difference], [2480000, null, null, null]);
  assert.deepEqual(C.calculate({}, null).needed, { overall: null, byStage: null });
});

test("when the target is met no pipeline is needed, and more pipeline than needed shows as a difference above zero", () => {
  const met = C.calculate(Object.assign({}, base, { closed: 1200000 }), null).needed.overall;
  assert.equal(met.pipeline, 0);
  assert.equal(met.haveCoverage, null);
  assert.equal(met.difference, 1200000);
  const plenty = C.calculate(Object.assign({}, base, { open: 4000000 }), null).needed.overall;
  assert.equal(plenty.difference, 1520000);
});

test("with a stage rate typed, the pipeline needed is also worked from the blended rate of the usable pipeline", () => {
  const r = withDeals(
    [deal({ stage: "Early", amount: 300000 }), deal({ stage: "Late", amount: 100000 }), deal({ stage: "Late", amount: 500000, closeDay: END + 9 })],
    { stageRates: new Map([["Early", 10], ["Late", 70]]) }
  );
  // Usable is 400,000 and weighted is 30,000 + 70,000: a blended 25%.
  assert.equal(r.usable, 400000);
  assert.equal(r.weighted, 100000);
  assert.deepEqual(r.needed.byStage, { rate: 25, pipeline: 2480000, coverage: 4, have: 400000, haveCoverage: 400000 / 620000, difference: -2080000, weighted: 100000 });
  // The difference at the blended rate is the shortfall divided by that rate.
  near(-r.needed.byStage.difference * (r.weighted / r.usable), r.shortfall);
});

test("the stage version needs a typed stage rate, a known weighted pipeline and some usable pipeline", () => {
  assert.equal(withDeals([deal()]).needed.byStage, null);
  assert.equal(withDeals([deal(), deal({ stage: "Other" })], { stageRates: new Map([["Proposal", 50]]) }, { winRate: null }).needed.byStage, null);
  assert.equal(withDeals([deal({ closeDay: END + 1 })], { stageRates: new Map([["Proposal", 50]]) }).needed.byStage, null);
  const allZero = withDeals([deal()], { stageRates: new Map([["Proposal", 0]]) }).needed.byStage;
  assert.deepEqual([allZero.rate, allZero.pipeline, allZero.coverage, allZero.difference], [0, null, null, null]);
  // Every stage typed and no overall rate: the stage version stands on its own.
  const only = withDeals([deal()], { stageRates: new Map([["Proposal", 50]]) }, { winRate: null }).needed;
  assert.equal(only.overall, null);
  assert.equal(only.byStage.pipeline, 1240000);
  assert.equal(only.byStage.coverage, 2);
});

test("the overall version beside deals uses usable pipeline, not the total", () => {
  const r = withDeals([deal(), deal({ amount: 500000, closeDay: END + 9 })]);
  assert.equal(r.needed.overall.have, 100000);
  assert.equal(r.needed.overall.pipeline, 2480000);
});
