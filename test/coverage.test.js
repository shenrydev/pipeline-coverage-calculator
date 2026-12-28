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

test("a typed owner target replaces that owner's share and leaves the others alone", () => {
  const r = withDeals([deal({ owner: "Avery" }), deal({ owner: "Jordan" })], { ownerTargets: new Map([["Avery", 50000]]) });
  const avery = r.owners.find((owner) => owner.name === "Avery");
  const jordan = r.owners.find((owner) => owner.name === "Jordan");
  assert.equal(avery.target, 50000);
  assert.equal(avery.targetIsOwn, true);
  assert.equal(avery.coverage, 2);
  assert.equal(avery.gap, 25000);
  assert.equal(jordan.target, 310000);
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
