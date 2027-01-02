// Tests for the words: the verdict, the notes, the Markdown summary and the
// rows of the CSV download, in report.js.
const test = require("node:test");
const assert = require("node:assert/strict");

const R = require("../report.js");
const C = require("../coverage.js");
const D = require("../deals.js");
const F = require("../format.js");
const Csv = require("../csv.js");
const Sample = require("../sample.js");

const AS_OF = F.dayNumber(2027, 2, 15);
const base = { target: 1000000, closed: 380000, open: 1200000, winRate: 25, cycleDays: 40, daysLeft: 44, avgDeal: 25000, asOfDay: AS_OF };
const quick = (changes) => C.calculate(Object.assign({}, base, changes), null);
const verdict = (changes, currency) => R.verdict(quick(changes), currency || "USD", F);

const e = Sample.EXAMPLE;
const table = Csv.parse(Sample.CSV);
const read = D.read(table, D.guessColumns(table.headers));
const exampleResult = () =>
  C.calculate(
    { target: e.target, closed: e.closed, winRate: e.winRate, cycleDays: e.cycleDays, daysLeft: e.daysLeft, avgDeal: e.avgDeal, asOfDay: D.parseDate(e.asOf, false) },
    { deals: read.deals, stageRates: new Map(e.stageRates), ownerTargets: new Map(), hasOwner: true, hasClose: true }
  );

for (const [name, changes, expected] of [
  ["short, with a date still ahead", {}, "Short by $320,000. You need 52 more deals created by Feb 19, 2027."],
  ["short by one deal", { open: 2380000, avgDeal: 100000 }, "Short by $25,000. You need 1 more deal created by Feb 19, 2027."],
  ["short, with no average deal size", { avgDeal: null }, "Short by $320,000. You need $1,280,000 of new pipeline created by Feb 19, 2027."],
  ["short, with no dates", { daysLeft: null }, "Short by $320,000. You need 52 more deals."],
  ["short, with the last day already passed", { cycleDays: 60 }, "Short by $320,000. That takes 52 more deals, but the last day to create a deal and still close it in this period was Jan 30, 2027. A new deal has to close faster than your average of 60 days."],
  ["short, at a zero win rate", { winRate: 0 }, "Short by $620,000. At a 0% win rate no amount of new pipeline closes that. Check the win rate."],
  ["no target", { target: null }, "Type a target to see where you stand."],
  ["a zero target", { target: 0 }, "Type a target to see where you stand."],
  ["a target already met", { closed: 1200000 }, "Target already met. Closed won is $200,000 over the target."],
  ["a target met exactly", { closed: 1000000 }, "Target already met. Closed won equals the target."],
  ["no win rate yet", { winRate: null }, "$620,000 still to close. Type your open pipeline and win rate to see where you are likely to land."],
  ["no open pipeline yet", { open: null }, "$620,000 still to close. Type your open pipeline and win rate to see where you are likely to land."],
  ["on pace with room to spare", { open: 4000000 }, "On pace. Expected landing is $1,380,000, which is $380,000 over the target."],
  ["on pace exactly", { open: 2480000 }, "On pace. Expected landing is $1,000,000, which meets the target."],
]) {
  test(`the verdict when ${name}`, () => {
    assert.equal(verdict(changes), expected);
  });
}

test("the verdict uses the currency picked", () => {
  assert.equal(verdict({ daysLeft: null }, "EUR"), "Short by \u20ac320,000. You need 52 more deals.");
  assert.equal(verdict({ closed: 1200000 }, "GBP"), "Target already met. Closed won is \u00a3200,000 over the target.");
});

test("the verdict asks for an overall win rate when stage rates give a landing but nothing says how new deals close", () => {
  const result = C.calculate(Object.assign({}, base, { winRate: null }), {
    deals: [{ row: 2, amount: 100000, stage: "Proposal", owner: "Avery", closeDay: AS_OF + 5, createdDay: null }],
    stageRates: new Map([["Proposal", 50]]),
  });
  assert.equal(R.verdict(result, "USD", F), "Short by $570,000. Type your overall win rate to see how much new pipeline that takes.");
});

test("the verdict for the example is the line in the README", () => {
  assert.equal(R.verdict(exampleResult(), "USD", F), "Short by $221,950. You need 26 more deals created by Feb 19, 2027.");
});

for (const [winRate, expected] of [
  [25, 'The coverage you need is 1 divided by your win rate: 1 / 0.25 = 4.0x. The popular "3x" rule is only right at a 33.3% win rate. Your win rate is lower than that, so 3x would leave you short.'],
  [50, 'The coverage you need is 1 divided by your win rate: 1 / 0.5 = 2.0x. The popular "3x" rule is only right at a 33.3% win rate. Your win rate is higher than that, so you need less than 3x.'],
  [33.3, 'The coverage you need is 1 divided by your win rate: 1 / 0.333 = 3.0x. The popular "3x" rule is only right at a 33.3% win rate. That is your win rate, so 3x happens to fit.'],
  [0, "At a 0% win rate no amount of pipeline is enough, because none of it closes. Check the win rate."],
  [null, "Type a win rate to see the coverage this team needs."],
]) {
  test(`the coverage note at a win rate of ${winRate}`, () => {
    assert.equal(R.coverageNote(quick({ winRate }), F), expected);
  });
}

test("the measures for quick numbers, in order", () => {
  assert.deepEqual(
    R.measures(quick(), "USD", F).map((row) => [row.label, row.text, row.value]),
    [
      ["Target", "$1,000,000", 1000000],
      ["Closed won so far", "$380,000", 380000],
      ["Gap to target", "$620,000", 620000],
      ["Open pipeline", "$1,200,000", 1200000],
      ["Coverage you have (open pipeline / gap)", "1.9x", 1.94],
      ["Coverage you need (1 / win rate)", "4.0x at a 25% win rate", 4],
      ["Weighted pipeline (open pipeline x win rate)", "$300,000", 300000],
      ["Expected landing (closed won + weighted)", "$680,000", 680000],
      ["Short of target by", "$320,000", 320000],
      ["New pipeline needed", "$1,280,000", 1280000],
      ["New deals needed", "52 at $25,000 each", 52],
      ["Last day to create a deal that can close in time", "Feb 19, 2027 (in 4 days)", "2027-02-19"],
      ["Period ends", "Mar 31, 2027 (in 44 days)", "2027-03-31"],
    ]
  );
});

test("the measures say what is missing instead of showing a wrong number", () => {
  const rows = R.measures(C.calculate({ target: 500000 }, null), "USD", F);
  const text = (label) => rows.find((row) => row.label.startsWith(label)).text;
  assert.equal(text("Target"), "$500,000");
  assert.equal(text("Closed won"), "$0");
  assert.equal(text("Gap to target"), "$500,000");
  for (const label of ["Open pipeline", "Coverage you have", "Coverage you need", "Weighted", "Expected landing", "Short of target", "New pipeline", "New deals", "Last day", "Period ends"]) {
    assert.equal(text(label), R.NEEDS_MORE, label);
  }
  rows.forEach((row) => assert.doesNotMatch(row.text, /NaN|Infinity|undefined|null/));
});

test("the measures when the target is met", () => {
  const rows = R.measures(quick({ closed: 1200000 }), "USD", F);
  const text = (label) => rows.find((row) => row.label.startsWith(label)).text;
  assert.equal(text("Gap to target"), "$0 (target met)");
  assert.equal(text("Coverage you have"), "Not needed, target met");
  assert.equal(text("Over target by"), "$500,000");
  assert.equal(text("New pipeline needed"), "$0");
  assert.equal(text("New deals needed"), "0");
});

test("the measures at a zero win rate", () => {
  const rows = R.measures(quick({ winRate: 0 }), "USD", F);
  const text = (label) => rows.find((row) => row.label.startsWith(label)).text;
  assert.equal(text("Coverage you need"), "No amount is enough at a 0% win rate");
  assert.equal(text("New pipeline needed"), "No amount is enough at a 0% win rate");
  assert.equal(text("New deals needed"), R.NEEDS_MORE);
});

test("the measures ask for an average deal size when that is all that is missing", () => {
  const rows = R.measures(quick({ avgDeal: null }), "USD", F);
  assert.equal(rows.find((row) => row.label === "New deals needed").text, "Type an average deal size");
});

test("the measures say when the last day has passed", () => {
  const rows = R.measures(quick({ cycleDays: 60 }), "USD", F);
  assert.equal(rows.find((row) => row.label.startsWith("Last day")).text, "Jan 30, 2027 (16 days ago)");
  assert.equal(R.measures(quick({ cycleDays: 44 }), "USD", F).find((row) => row.label.startsWith("Last day")).text, "Feb 15, 2027 (today)");
});

test("the chart's four bars for the example", () => {
  assert.deepEqual(R.chartRows(exampleResult(), "USD", F), [
    { label: "Target", value: 1000000, text: "$1,000,000" },
    { label: "Closed won", value: 380000, text: "$380,000" },
    { label: "Weighted pipeline", value: 398050, text: "$398,050" },
    { label: "Gap left", value: 221950, text: "$221,950" },
  ]);
});

test("the chart shows no figure, not zero, for what is unknown", () => {
  const rows = R.chartRows(C.calculate({}, null), "USD", F);
  assert.deepEqual(rows.map((row) => row.value), [null, 0, null, null]);
  assert.equal(rows[0].text, "No figure yet");
});

test("the timing note for the example", () => {
  assert.equal(R.lateNote(exampleResult(), "USD", F), "Left out of usable pipeline: 6 deals worth $225,000 with a close date after Mar 31, 2027.");
});

test("the timing note names both rules when both apply, and neither when none does", () => {
  const deals = [
    { row: 2, amount: 100000, stage: "A", owner: "x", closeDay: AS_OF + 60, createdDay: null },
    { row: 3, amount: 50000, stage: "A", owner: "x", closeDay: AS_OF + 10, createdDay: AS_OF - 1 },
  ];
  const both = C.calculate(Object.assign({}, base, { cycleDays: 50 }), { deals, hasClose: true });
  assert.equal(
    R.lateNote(both, "USD", F),
    "Left out of usable pipeline: 1 deal worth $100,000 with a close date after Mar 31, 2027, and 1 deal worth $50,000 created so recently that an average cycle of 50 days runs past the end."
  );
  const none = C.calculate(base, { deals: [deals[0]].map((d) => Object.assign({}, d, { closeDay: AS_OF + 1 })), hasClose: true });
  assert.equal(R.lateNote(none, "USD", F), "Every loaded deal can still close by Mar 31, 2027.");
  const noEnd = C.calculate(Object.assign({}, base, { daysLeft: null }), { deals, hasClose: true });
  assert.equal(R.lateNote(noEnd, "USD", F), "Type the days left in the period to see which deals cannot close in time.");
  assert.equal(R.lateNote(quick(), "USD", F), "");
});

test("the reasons a deal is flagged are written in plain words, and an unknown reason is written as nothing", () => {
  assert.equal(R.reasonText(["noAmount", "pastClose"]), "No amount, Close date has passed");
  assert.equal(R.reasonText(["noCloseDate"]), "No close date");
  assert.equal(R.reasonText(["__proto__"]), "");
});

const EXAMPLE_SUMMARY = `## Pipeline Coverage Calculator

**Short by $221,950. You need 26 more deals created by Feb 19, 2027.**

As of Feb 15, 2027. An estimate from the numbers typed in and the deals loaded. It assumes the past win rate and cycle length hold. It is not a forecast.

| Measure | Value |
| --- | --- |
| Target | $1,000,000 |
| Closed won so far | $380,000 |
| Gap to target | $620,000 |
| Open pipeline | $1,469,000 in 40 deals |
| Cannot close in time | $225,000 in 6 deals |
| Usable pipeline | $1,244,000 |
| Coverage you have (usable pipeline / gap) | 2.0x |
| Coverage you need (1 / win rate) | 4.0x at a 25% win rate |
| Weighted pipeline (by stage) | $398,050 |
| Expected landing (closed won + weighted) | $778,050 |
| Short of target by | $221,950 |
| New pipeline needed | $887,800 |
| New deals needed | 26 at $35,000 each |
| Last day to create a deal that can close in time | Feb 19, 2027 (in 4 days) |
| Period ends | Mar 31, 2027 (in 44 days) |

The coverage you need is 1 divided by your win rate: 1 / 0.25 = 4.0x. The popular "3x" rule is only right at a 33.3% win rate. Your win rate is lower than that, so 3x would leave you short.

### Coverage needed, worked backwards

Worked backwards from your own numbers: the gap to target divided by your win rate is the open pipeline it takes to close the gap, and that amount divided by the gap is the coverage you need. No rule of thumb is used. The stage column uses the win rates you typed for the stages, blended over the usable pipeline you have now. It assumes more pipeline would sit in the same mix of stages. A deal that does not exist yet has no stage, so the new pipeline needed in the table above still uses your overall win rate.

| Measure | From your overall win rate | From your stage win rates |
| --- | --- | --- |
| Gap to target (target - closed won) | $1,000,000 - $380,000 = $620,000 | $1,000,000 - $380,000 = $620,000 |
| Win rate used | 25%, your overall win rate | 32%, weighted pipeline / usable pipeline: $398,050 / $1,244,000 |
| Open pipeline needed (gap / win rate) | $620,000 / 0.25 = $2,480,000 | $620,000 x $1,244,000 / $398,050 = $1,937,646 |
| Coverage needed (pipeline needed / gap) | $2,480,000 / $620,000 = 4.0x | $1,937,646 / $620,000 = 3.1x |
| Pipeline you have (usable) | $1,244,000, which is 2.0x the gap | $1,244,000, which is 2.0x the gap |
| Pipeline short of what is needed (needed - have) | $2,480,000 - $1,244,000 = $1,236,000 short | $1,937,646 - $1,244,000 = $693,646 short |

### Weighted pipeline by stage

| Stage | Deals | Open pipeline | Usable pipeline | Win rate | Weighted |
| --- | --- | --- | --- | --- | --- |
| Discovery | 9 | $251,000 | $134,000 | 10% | $13,400 |
| Qualified | 10 | $328,000 | $252,000 | 15% | $37,800 |
| Proposal | 10 | $427,000 | $395,000 | 25% | $98,750 |
| Negotiation | 7 | $304,000 | $304,000 | 45% | $136,800 |
| Contract sent | 4 | $159,000 | $159,000 | 70% | $111,300 |

### Pipeline that cannot close in time

Left out of usable pipeline: 6 deals worth $225,000 with a close date after Mar 31, 2027.

### Deals to check

- 3 deals worth $69,000 with a close date that has passed. Still counted as usable.
- 1 deal worth $31,000 with no close date. Still counted as usable.
- 1 deal with no amount. Counted as zero.

### By owner

The $620,000 still to close is split evenly between the 4 owners in the file. Type an owner's own figure to replace their share.

| Owner | Deals | Usable pipeline | Weighted | Still to close | Coverage | Expected gap |
| --- | --- | --- | --- | --- | --- | --- |
| Priya | 10 | $321,000 | $105,400 | $155,000 (even share) | 2.1x | $49,600 |
| Avery | 10 | $330,000 | $111,500 | $155,000 (even share) | 2.1x | $43,500 |
| Mateo | 10 | $305,000 | $104,800 | $155,000 (even share) | 2.0x | $50,200 |
| Jordan | 10 | $288,000 | $76,350 | $155,000 (even share) | 1.9x | $78,650 |
`;

// The sections added after this summary was pinned come after it, so the
// text an earlier version wrote is still there word for word, at the start.
const NEWER = "\n### Usable pipeline by close month\n";

test("the Markdown summary for the example, word for word", () => {
  const text = R.buildSummary(exampleResult(), "USD", F);
  assert.equal(text.slice(0, text.indexOf(NEWER)), EXAMPLE_SUMMARY);
});

test("the Markdown summary for quick numbers has no deal sections", () => {
  const text = R.buildSummary(quick(), "USD", F);
  assert.match(text, /^## Pipeline Coverage Calculator\n\n\*\*Short by \$320,000\./);
  assert.deepEqual(text.match(/^### .*$/gm), ["### Coverage needed, worked backwards"]);
  assert.ok(text.endsWith("| Pipeline short of what is needed (needed - have) | $2,480,000 - $1,200,000 = $1,280,000 short |\n"));
});

test("the Markdown summary with nothing typed still reads as plain words", () => {
  const text = R.buildSummary(C.calculate({}, null), "USD", F);
  assert.match(text, /\*\*Type a target to see where you stand\.\*\*/);
  assert.doesNotMatch(text, /NaN|Infinity|undefined|null/);
});

test("the Markdown summary says when no deal needs checking", () => {
  const result = C.calculate(base, { deals: [{ row: 2, amount: 5, stage: "A", owner: "x", closeDay: AS_OF + 1, createdDay: null }], hasClose: true });
  assert.match(R.buildSummary(result, "USD", F), /No loaded deal has a close date in the past, a missing close date or a missing amount\./);
});

const HOSTILE = '=HYPERLINK("http://bad.example")<img src=x onerror=alert(1)>[x](y)|`*_#';
const hostileResult = () =>
  C.calculate(base, {
    deals: [{ row: 2, amount: 100000, stage: HOSTILE, owner: HOSTILE, closeDay: AS_OF + 5, createdDay: null }],
    hasOwner: true,
    hasClose: true,
  });

test("a hostile stage or owner name is escaped in the Markdown summary", () => {
  const text = R.buildSummary(hostileResult(), "USD", F);
  const escaped = '=HYPERLINK("http\\://bad.example")&lt;img src=x onerror=alert(1)&gt;\\[x\\](y)\\|\\`\\*\\_\\#';
  assert.equal(text.split(escaped).length - 1, 2);
  assert.doesNotMatch(text, /<img|\[x\]\(y\)|http:\/\//);
  text.split("\n").filter((line) => line.startsWith("|")).forEach((line) => {
    const cells = line.replace(/\\\|/g, "").split("|").length - 2;
    assert.ok(cells === 2 || cells === 6 || cells === 7, line);
  });
});

for (const [name, value, expected] of [
  ["a pipe", "a|b", "a\\|b"],
  ["a backslash before a pipe", "a\\|b", "a\\\\\\|b"],
  ["markup", "<b>bold</b>", "&lt;b&gt;bold&lt;/b&gt;"],
  ["an entity", "&lt;", "&amp;lt;"],
  ["a link", "[x](https://bad.example)", "\\[x\\](https\\://bad.example)"],
  ["a bare address", "www.bad.example", "www\\.bad.example"],
  ["a heading", "# Big", "\\# Big"],
  ["a line break", "one\ntwo\r\nthree", "one two three"],
  ["emphasis", "*a* _b_ ~c~ `d`", "\\*a\\* \\_b\\_ \\~c\\~ \\`d\\`"],
  ["a mail address", "mailto:a@b.example", "mailto\\:a@<!-- -->b.example"],
]) {
  test(`escapeMarkdown makes ${name} plain`, () => {
    assert.equal(R.escapeMarkdown(value), expected);
  });
}

test("escapeMarkdown cuts long text and copes with values that are not text", () => {
  assert.equal(R.escapeMarkdown("a".repeat(500)).length, 203);
  assert.equal(R.escapeMarkdown(null), "");
  assert.equal(R.escapeMarkdown(undefined), "");
  assert.equal(R.escapeMarkdown(42), "42");
});

test("the CSV rows for the example", () => {
  const rows = R.buildCsvRows(exampleResult(), "USD", F);
  assert.deepEqual(rows[0], R.CSV_HEADERS);
  rows.forEach((row) => assert.equal(row.length, R.CSV_HEADERS.length));
  // The rows an earlier version wrote come first, and the newer ones after.
  assert.equal(rows.findIndex((row) => row[0] === "Close month"), 1 + 7 + 15 + 6 + 6 + 5 + 5 + 4);
  const find = (section, item) => rows.find((row) => row[0] === section && row[1] === item);
  assert.equal(find("Summary", "Verdict")[2], "Short by $221,950. You need 26 more deals created by Feb 19, 2027.");
  assert.equal(find("Summary", "Currency")[2], "USD");
  assert.equal(find("Summary", "As of")[2], "2027-02-15");
  assert.equal(find("Summary", "Short of target by")[2], 221950);
  assert.equal(find("Summary", "New deals needed")[2], 26);
  assert.equal(find("Summary", "Coverage you have (usable pipeline / gap)")[2], 2.01);
  assert.equal(find("Summary", "Last day to create a deal that can close in time")[2], "2027-02-19");
  assert.deepEqual(find("Cannot close in time", "Close date after the period ends").slice(2, 4), [225000, 6]);
  assert.deepEqual(find("Deals to check", "Close date has passed").slice(2, 4), [69000, 3]);
  assert.deepEqual(find("Stage", "Negotiation"), ["Stage", "Negotiation", "", 7, 304000, 304000, 45, 136800, "", "", ""]);
  assert.deepEqual(find("Owner", "Jordan"), ["Owner", "Jordan", "", 10, 329000, 288000, "", 76350, 155000, 1.86, 78650]);
});

test("the CSV rows for quick numbers hold only the summary", () => {
  const rows = R.buildCsvRows(quick(), "USD", F);
  assert.equal(rows.length, 1 + 7 + 13 + 6);
  rows.slice(1, 21).forEach((row) => assert.equal(row[0], "Summary"));
  rows.slice(21).forEach((row) => assert.equal(row[0], "Coverage needed, from your overall win rate"));
});

test("the CSV rows with nothing typed have blanks, not words that look like numbers", () => {
  const rows = R.buildCsvRows(C.calculate({}, null), "USD", F);
  rows.slice(2).forEach((row) => assert.ok(row[2] === "" || typeof row[2] === "number" || /^[A-Z]{3}$/.test(row[2]), JSON.stringify(row)));
});

test("a currency that is not on the list is written as USD in the CSV", () => {
  const rows = R.buildCsvRows(quick(), "<script>", F);
  assert.equal(rows.find((row) => row[1] === "Currency")[2], "USD");
});

test("a hostile stage or owner name is neutralized when the CSV is written", () => {
  const text = Csv.serialize(R.buildCsvRows(hostileResult(), "USD", F));
  const lines = text.split("\r\n");
  const safe = '"\'=HYPERLINK(""http://bad.example"")<img src=x onerror=alert(1)>[x](y)|`*_#"';
  assert.ok(lines.find((line) => line.startsWith("Stage," + safe)));
  assert.ok(lines.find((line) => line.startsWith("Owner," + safe)));
  lines.forEach((line) => line.split(",").forEach((cell) => assert.doesNotMatch(cell, /^"?[=+@\t\r]/, line)));
});

test("no cell of the example's CSV starts with a character a spreadsheet would run", () => {
  const table = Csv.parse(Csv.serialize(R.buildCsvRows(exampleResult(), "USD", F)));
  table.rows.forEach((row) => row.forEach((cell) => assert.doesNotMatch(cell, /^[=+\-@\t\r]/)));
});

test("day distances are written in plain words", () => {
  assert.equal(R.dayDistance(0, F), "today");
  assert.equal(R.dayDistance(1, F), "in 1 day");
  assert.equal(R.dayDistance(44, F), "in 44 days");
  assert.equal(R.dayDistance(-1, F), "1 day ago");
  assert.equal(R.dayDistance(-16, F), "16 days ago");
});

// The slippage what-if and the next period, in words.
const END = AS_OF + 44;
const dealAt = (changes) => Object.assign({ row: 2, amount: 100000, stage: "Proposal", owner: "Avery", closeDay: AS_OF + 20, createdDay: AS_OF - 60 }, changes);
const withDeals = (deals, extra, inputs) =>
  C.calculate(Object.assign({}, base, inputs), Object.assign({ deals, stageRates: new Map(), stageSlips: new Map(), ownerTargets: new Map(), hasOwner: false, hasClose: true }, extra));
const exampleWithAll = () =>
  C.calculate(
    Object.assign({}, e, { asOfDay: D.parseDate(e.asOf, false) }),
    { deals: read.deals, stageRates: new Map(e.stageRates), stageSlips: new Map(), ownerTargets: new Map(), hasOwner: true, hasClose: true }
  );

test("with no push out percent the what-if has no rows, no note and no heading", () => {
  const r = quick();
  assert.deepEqual(R.slipRows(r, "USD", F), []);
  assert.equal(R.slipNote(r, "USD", F), "");
  assert.equal(R.slipHeading(r, F), "");
});

test("the what-if rows put the answer as it stands beside the answer with slippage", () => {
  const rows = R.slipRows(quick({ slip: 20 }), "USD", F);
  assert.deepEqual(rows.map((row) => [row.label, row.before, row.after]), [
    ["The short answer", "Short by $320,000. You need 52 more deals created by Feb 19, 2027.", "Short by $380,000. You need 61 more deals created by Feb 19, 2027."],
    ["Pipeline pushed out of the period", "$0", "$240,000 (20%)"],
    ["Open pipeline", "$1,200,000", "$960,000"],
    ["Coverage you have", "1.9x", "1.5x"],
    ["Weighted pipeline", "$300,000", "$240,000"],
    ["Expected landing", "$680,000", "$620,000"],
    ["Short of target by", "$320,000", "$380,000"],
    ["New pipeline needed", "$1,280,000", "$1,520,000"],
    ["New deals needed", "52", "61"],
  ]);
  assert.deepEqual(rows.map((row) => [row.beforeValue, row.afterValue]), [["", ""], [0, 240000], [1200000, 960000], [1.94, 1.55], [300000, 240000], [680000, 620000], [320000, 380000], [1280000, 1520000], [52, 61]]);
});

test("the what-if says so when slippage turns on pace into short", () => {
  const rows = R.slipRows(quick({ open: 2600000, slip: 10 }), "USD", F);
  assert.equal(rows[0].before, "On pace. Expected landing is $1,030,000, which is $30,000 over the target.");
  assert.equal(rows[0].after, "Short by $35,000. You need 6 more deals created by Feb 19, 2027.");
  assert.equal(rows[6].before, "$0 (over by $30,000)");
  assert.equal(rows[6].after, "$35,000");
});

test("the what-if rows say what is missing, and cope with a met target and a zero win rate", () => {
  const noRate = R.slipRows(quick({ winRate: null, slip: 20 }), "USD", F);
  assert.equal(noRate[4].after, "Needs more inputs");
  assert.equal(noRate[8].after, "Needs more inputs");
  const noOpen = R.slipRows(quick({ open: null, slip: 20 }), "USD", F);
  assert.equal(noOpen[1].after, "Needs more inputs");
  assert.equal(noOpen[1].afterValue, "");
  const met = R.slipRows(quick({ closed: 1200000, slip: 20 }), "USD", F);
  assert.equal(met[0].after, "Target already met. Closed won is $200,000 over the target.");
  assert.equal(met[3].after, "Not needed, target met");
  const zero = R.slipRows(quick({ winRate: 0, slip: 20 }), "USD", F);
  assert.equal(zero[7].after, "No amount is enough at a 0% win rate");
});

test("the what-if note says whose number it is, in each currency", () => {
  assert.equal(
    R.slipNote(quick({ slip: 12.5 }), "EUR", F),
    "Your own assumption: 12.5% of open pipeline, by amount, pushes out of this period. That is \u20ac150,000. It is a what-if, not a measured rate, and it is not part of the short answer above."
  );
  assert.equal(R.slipHeading(quick({ slip: 12.5 }), F), "With 12.5% pushed out");
  assert.match(R.slipNote(quick({ open: null, slip: 20 }), "USD", F), /pushes out of this period\. It is a what-if/);
});

test("the what-if note and heading name the stage percents when a stage has its own", () => {
  const own = withDeals([dealAt({ stage: "A" }), dealAt({ stage: "B" })], { stageSlips: new Map([["A", 50]]) }, { slip: 10 });
  assert.equal(R.slipHeading(own, F), "With your stage percents pushed out");
  assert.match(R.slipNote(own, "USD", F), /^Your own assumption: each stage loses the push out percent you typed for it, and 10% for a stage left blank\. That is \$60,000\./);
  assert.equal(R.slipRows(own, "USD", F)[1].after, "$60,000 (30% overall, by stage)");
  const only = withDeals([dealAt({ stage: "A" }), dealAt({ stage: "B" })], { stageSlips: new Map([["A", 50]]) });
  assert.match(R.slipNote(only, "USD", F), /^Your own assumption: each stage loses the push out percent you typed for it\. That is \$50,000\./);
});

test("the Markdown summary and the CSV rows have no what-if and no next period unless they are asked for", () => {
  const summary = R.buildSummary(exampleResult(), "USD", F);
  assert.doesNotMatch(summary, /What if|Next period|pushed out/);
  const rows = R.buildCsvRows(exampleResult(), "USD", F);
  assert.ok(rows.every((row) => !/Slippage|Next period/.test(row[0])));
});

test("the Markdown summary for the example has the what-if after the main table and the next period after the timing note", () => {
  const summary = R.buildSummary(exampleWithAll(), "USD", F);
  const order = ["| Measure | Value |", "### What if some pipeline pushes out", "| Measure | As it stands | With 20% pushed out |", "### Weighted pipeline by stage", "### Pipeline that cannot close in time", "### Next period, from the same deals", "### Deals to check", "### By owner"];
  order.reduce((from, text) => {
    const at = summary.indexOf(text, from);
    assert.ok(at >= from && at !== -1, text);
    return at;
  }, 0);
  assert.ok(summary.includes("| Expected landing | $778,050 | $698,440 |"));
  assert.ok(summary.includes("| New deals needed | 26 | 35 |"));
  assert.ok(summary.includes("| Negotiation | $304,000 | $60,800 (20%) | $243,200 | $109,440 |"));
  assert.ok(summary.includes("| Coverage at the start (starting pipeline / target) | 0.2x |"));
  assert.ok(summary.includes("| Weighted starting pipeline (by stage) | $31,100 |"));
  assert.ok(summary.includes("| Discovery | 3 | $117,000 | 10% | $11,700 |"));
});

test("the Markdown summary for quick numbers has the what-if and no stage table", () => {
  const summary = R.buildSummary(quick({ slip: 20, periodDays: 90, nextTarget: 5 }), "USD", F);
  assert.ok(summary.includes("### What if some pipeline pushes out"));
  assert.ok(summary.includes("| Open pipeline | $1,200,000 | $960,000 |"));
  assert.doesNotMatch(summary, /\| Stage \||Next period/);
});

test("a hostile stage name is escaped in the what-if and next period tables of the Markdown summary", () => {
  const hostile = "<img src=x onerror=alert(1)>|[x](javascript:alert(2))\n# Heading";
  const r = withDeals([dealAt({ stage: hostile }), dealAt({ stage: hostile, closeDay: END + 5 })], {}, { slip: 20, periodDays: 90, nextTarget: 400000 });
  const summary = R.buildSummary(r, "USD", F);
  assert.doesNotMatch(summary, /<img|\n# Heading|[^\\]\|\[x\]/);
  const escaped = "&lt;img src=x onerror=alert(1)&gt;\\|\\[x\\](javascript:alert(2)) \\# Heading";
  assert.ok(summary.includes("| " + escaped + " | $100,000 | $20,000 (20%) | $80,000 | $20,000 |"));
  assert.ok(summary.includes("| " + escaped + " | 1 | $100,000 | 25% | $25,000 |"));
});

test("the CSV rows for the what-if hold numbers side by side, and for the next period one row for each figure and stage", () => {
  const rows = R.buildCsvRows(exampleWithAll(), "USD", F);
  rows.forEach((row) => assert.equal(row.length, R.CSV_HEADERS.length));
  const find = (section, item) => rows.find((row) => row[0] === section && row[1] === item);
  assert.equal(find("Slippage what-if", "Push out percent, your own assumption")[2], 20);
  assert.equal(find("Slippage what-if, as it stands", "New deals needed")[2], 26);
  assert.equal(find("Slippage what-if, with pipeline pushed out", "New deals needed")[2], 35);
  assert.equal(find("Slippage what-if, with pipeline pushed out", "The short answer")[2], "Short by $301,560. You need 35 more deals created by Feb 19, 2027.");
  assert.deepEqual(find("Slippage percent by stage", "Proposal").slice(2, 4), [20, ""]);
  assert.deepEqual(find("Slippage by stage, amount pushed out", "Proposal"), ["Slippage by stage, amount pushed out", "Proposal", 79000, "", 395000, 316000, 25, 79000, "", "", ""]);
  assert.equal(find("Next period", "Next period starts")[2], "2027-04-01");
  assert.equal(find("Next period", "Next period ends")[2], "2027-06-29");
  assert.equal(find("Next period", "Starting pipeline")[2], 225000);
  assert.equal(find("Next period", "Coverage at the start (starting pipeline / target)")[2], 0.2);
  assert.equal(find("Next period", "Weighted starting pipeline (by stage)")[2], 31100);
  assert.deepEqual(find("Next period", "Cannot close in this period, with no close date in the next one").slice(2, 4), [0, 0]);
  assert.deepEqual(find("Next period stage", "Qualified"), ["Next period stage", "Qualified", "", 2, 76000, "", 15, 11400, "", "", ""]);
});

test("a hostile stage name in the what-if and next period rows is neutralized when the CSV is written", () => {
  const r = withDeals([dealAt({ stage: "=1+1" }), dealAt({ stage: "@SUM(A1)", closeDay: END + 5 })], {}, { slip: 20, periodDays: 90 });
  const text = Csv.serialize(R.buildCsvRows(r, "USD", F));
  assert.ok(text.includes("Slippage percent by stage,'=1+1,20"));
  assert.ok(text.includes("Next period stage,'@SUM(A1),,1,100000"));
  text.split("\r\n").forEach((line) => assert.doesNotMatch(line, /(^|,)"?[=+@]/, line));
});

test("the next period note says what is needed, what starts it and what is left out", () => {
  assert.equal(R.nextNote(quick({ periodDays: 90 }), "USD", F), "");
  assert.equal(R.nextNote(withDeals([dealAt()]), "USD", F), "Type the days in a full period to see what the next period starts with.");
  assert.equal(
    R.nextNote(withDeals([dealAt()], {}, { daysLeft: null, periodDays: 90 }), "USD", F),
    "Type the days left in the period and the days in a full period to see what the next period starts with."
  );
  assert.equal(
    R.nextNote(withDeals([dealAt()], {}, { periodDays: 90 }), "USD", F),
    "The next period runs from Apr 1, 2027 to Jun 29, 2027. No loaded deal that cannot close in this period has a close date inside it."
  );
  assert.equal(
    R.nextNote(withDeals([dealAt({ closeDay: END + 1 }), dealAt({ closeDay: END + 200, amount: 5000 })], {}, { periodDays: 30 }), "GBP", F),
    "The next period runs from Apr 1, 2027 to Apr 30, 2027. 1 deal worth \u00a3100,000 cannot close in this period and has a close date inside it. That is its starting pipeline. " +
      "1 more deal worth \u00a35,000 cannot close in this period and has no close date inside the next one, so it is left out."
  );
});

test("the next period rows ask for a target, and say when the weighted amount is not known", () => {
  assert.deepEqual(R.nextRows(quick({ periodDays: 90 }), "USD", F), []);
  const r = withDeals([dealAt({ closeDay: END + 1 })], {}, { periodDays: 90, winRate: null });
  const rows = R.nextRows(r, "USD", F);
  assert.deepEqual(rows.map((row) => [row.label, row.text, row.value]), [
    ["Next period starts", "Apr 1, 2027", "2027-04-01"],
    ["Next period ends", "Jun 29, 2027", "2027-06-29"],
    ["Starting pipeline", "$100,000 in 1 deal", 100000],
    ["Target for the next period", "Type a target for the next period", ""],
    ["Coverage at the start (starting pipeline / target)", "Type a target for the next period", ""],
    ["Coverage you need (1 / win rate)", "Needs more inputs", ""],
    ["Weighted starting pipeline (by stage)", "Needs more inputs", ""],
  ]);
  const zero = R.nextRows(withDeals([dealAt({ closeDay: END + 1 })], {}, { periodDays: 90, nextTarget: 0 }), "USD", F);
  assert.equal(zero[3].text, "$0");
  assert.equal(zero[4].text, "Needs more inputs");
});

// How the gap is shared between owners.
const ownerResult = (targets) =>
  C.calculate(
    { target: e.target, closed: e.closed, winRate: e.winRate, cycleDays: e.cycleDays, daysLeft: e.daysLeft, avgDeal: e.avgDeal, asOfDay: D.parseDate(e.asOf, false) },
    { deals: read.deals, stageRates: new Map(e.stageRates), ownerTargets: new Map(targets), hasOwner: true, hasClose: true }
  );

test("one owner's typed figure re-splits the rest in the summary, and the owners add up to the gap", () => {
  const result = ownerResult([["Priya", 400000]]);
  assert.equal(
    R.ownerNote(result, "USD", F),
    "You typed $400,000 for 1 owner. The $220,000 that is left of the $620,000 still to close is split evenly between the other 3 owners: $73,333 each."
  );
  const text = R.buildSummary(result, "USD", F);
  assert.match(text, /\| Priya \| 10 \| \$321,000 \| \$105,400 \| \$400,000 \| 0\.8x \| \$294,600 \|/);
  assert.match(text, /\| Avery \| 10 \| \$330,000 \| \$111,500 \| \$73,333 \(even share of the rest\) \| 4\.5x \| \$0 \|/);
  assert.doesNotMatch(text, /155,000/);
  const rows = R.buildCsvRows(result, "USD", F);
  const owners = rows.filter((row) => row[0] === "Owner");
  assert.equal(Math.round(owners.reduce((sum, row) => sum + row[8], 0)), 620000);
  assert.deepEqual(rows.filter((row) => row[0] === "Owner split").map((row) => row.slice(1, 4)), [
    ["Typed owner figures, total", 400000, 1],
    ["Left of the gap, split evenly between the other owners", 220000, 3],
    ["Typed owner figures over the gap", 0, ""],
  ]);
});

test("typed owner figures that add up to more than the gap are called out in plain words", () => {
  const result = ownerResult([["Priya", 400000], ["Avery", 300000]]);
  assert.equal(
    R.ownerNote(result, "USD", F),
    "You typed $700,000 for 2 owners. That is $80,000 more than the $620,000 still to close. Nothing is left to split, so the other 2 owners have $0 to close. Check the figures."
  );
  assert.equal(R.buildCsvRows(result, "USD", F).find((row) => row[1] === "Typed owner figures over the gap")[2], 80000);
  const one = ownerResult([["Priya", 400000], ["Avery", 300000], ["Mateo", 1]]);
  assert.match(R.ownerNote(one, "USD", F), /so the other 1 owner has \$0 to close\. Check the figures\.$/);
});

test("when every owner has a typed figure, the note says how the total compares with the gap", () => {
  const all = (jordan) => ownerResult([["Priya", 200000], ["Avery", 200000], ["Mateo", 100000], ["Jordan", jordan]]);
  assert.equal(R.ownerNote(all(120000), "USD", F), "You typed $620,000 for 4 owners. That adds up to the $620,000 still to close.");
  assert.equal(
    R.ownerNote(all(20000), "USD", F),
    "You typed $520,000 for 4 owners. That is $100,000 less than the $620,000 still to close, and no owner is left to carry the difference."
  );
  assert.equal(R.ownerNote(all(220000), "USD", F), "You typed $720,000 for 4 owners. That is $100,000 more than the $620,000 still to close. Check the figures.");
});

test("the owner note is empty without an owner column, and has no split rows in the CSV until a figure is typed", () => {
  assert.equal(R.ownerNote(quick(), "USD", F), "");
  assert.equal(R.buildCsvRows(exampleResult(), "USD", F).filter((row) => row[0] === "Owner split").length, 0);
  assert.doesNotMatch(R.buildSummary(exampleResult(), "USD", F), /even share of the rest/);
});

// A very small win rate is still written with digits that mean something.
for (const [winRate, fraction, multiple, percent] of [
  [0.04, "0.0004", "2500.0x", "0.04%"],
  [0.004, "0.00004", "25000.0x", "0.004%"],
  [0.05, "0.0005", "2000.0x", "0.05%"],
  [0.5, "0.005", "200.0x", "0.5%"],
  [3.33, "0.0333", "30.0x", "3.3%"],
  [0.000001, "0.00000001", "100000000.0x", "0.000001%"],
  [12.5, "0.125", "8.0x", "12.5%"],
  [100, "1", "1.0x", "100%"],
]) {
  test(`a ${winRate}% win rate is written as 1 / ${fraction}, never as 1 / 0`, () => {
    const result = quick({ winRate });
    const note = R.coverageNote(result, F);
    assert.ok(note.startsWith("The coverage you need is 1 divided by your win rate: 1 / " + fraction + " = " + multiple + ". "), note);
    assert.doesNotMatch(note, /1 \/ 0 |e-/);
    const row = R.measures(result, "USD", F).find((item) => item.label === "Coverage you need (1 / win rate)");
    assert.equal(row.text, multiple + " at a " + percent + " win rate");
  });
}

test("a win rate so small that it rounds to nothing is still not written as zero", () => {
  assert.equal(R.rateText(1e-30), "1.00e-32");
  assert.equal(R.rateText(25), "0.25");
  assert.equal(R.rateText(0), "0");
  assert.equal(R.percentText(0, F), "0%");
  assert.equal(R.percentText(0.96, F), "0.96%");
  assert.equal(R.percentText(1e-30, F), "1.00e-30%");
  assert.equal(R.percentText(null, F), "");
});

// An owner column often holds email addresses. A bare address in pasted
// Markdown is turned into a mailto link. A backslash or an entity is not
// enough: a renderer joins the text again before it looks for an address.
// An empty HTML comment after the "@" splits the text, and shows nothing.
test("an email address or an at sign before a name does not become a link or a mention in pasted Markdown", () => {
  assert.equal(R.escapeMarkdown("priya@corp.example"), "priya@<!-- -->corp.example");
  assert.equal(R.escapeMarkdown("@team"), "@<!-- -->team");
  assert.equal(R.escapeMarkdown("a@b@c.example"), "a@<!-- -->b@<!-- -->c.example");
  assert.equal(R.escapeMarkdown("<priya@corp.example>"), "&lt;priya@<!-- -->corp.example&gt;");
  assert.equal(R.escapeMarkdown("mailto:priya@corp.example"), "mailto\\:priya@<!-- -->corp.example");
  // An at sign with nothing after it that could be an address is left alone.
  assert.equal(R.escapeMarkdown("5 @ $2"), "5 @ $2");
  assert.equal(R.escapeMarkdown("ends with @"), "ends with @");
  // A comment typed in a name is still made plain, so only our own comment is one.
  assert.equal(R.escapeMarkdown("a<!-- -->@b"), "a&lt;!-- --&gt;@<!-- -->b");
  for (const name of ["priya@corp.example", "mailto:priya@corp.example", "<priya@corp.example>", "x\\@corp.example", "@team"]) {
    assert.doesNotMatch(R.escapeMarkdown(name), /@[A-Za-z0-9]/, name);
  }
  const result = C.calculate(base, {
    deals: [
      { row: 2, amount: 100000, stage: "sales@corp.example", owner: "priya@corp.example", closeDay: AS_OF + 5, createdDay: null },
      { row: 3, amount: 50000, stage: "Proposal", owner: "avery.lee+west@corp.example", closeDay: AS_OF + 5, createdDay: null },
    ],
    stageRates: new Map(),
    ownerTargets: new Map(),
    hasOwner: true,
    hasClose: true,
  });
  const text = R.buildSummary(result, "USD", F);
  assert.match(text, /\| priya@<!-- -->corp\.example \| 1 \| \$100,000 \|/);
  assert.match(text, /\| avery\.lee\+west@<!-- -->corp\.example \| 1 \| \$50,000 \|/);
  assert.match(text, /\| sales@<!-- -->corp\.example \| 1 \| \$100,000 \|/);
  // No "@" in the summary is followed by a letter or a digit.
  assert.doesNotMatch(text, /@[A-Za-z0-9]/);
  // The CSV keeps the address as it is: it is data there, not Markdown.
  const rows = R.buildCsvRows(result, "USD", F);
  assert.ok(rows.some((row) => row[0] === "Owner" && row[1] === "priya@corp.example"));
});

// The group table: any column of the file, such as segment or region.
const readGrouped = D.read(table, D.guessColumns(table.headers));
const groupResult = (targets, label) =>
  C.calculate(
    { target: e.target, closed: e.closed, winRate: e.winRate, cycleDays: e.cycleDays, daysLeft: e.daysLeft, avgDeal: e.avgDeal, asOfDay: D.parseDate(e.asOf, false) },
    {
      deals: readGrouped.deals, stageRates: new Map(e.stageRates), ownerTargets: new Map(), hasOwner: true, hasClose: true,
      hasGroup: true, groupLabel: label === undefined ? "Segment" : label, groupTargets: new Map(targets === undefined ? e.groupTargets : targets),
    }
  );

const EXAMPLE_GROUPS = `### By Segment

You typed $620,000 for 3 groups. That adds up to the $620,000 still to close. The 1 group with no figure shows no coverage and no gap, because the gap is never split between groups.

| Segment | Deals | Usable pipeline | Weighted | Still to close | Coverage | Expected gap |
| --- | --- | --- | --- | --- | --- | --- |
| Enterprise | 11 | $559,000 | $207,450 | $300,000 | 1.9x | $92,550 |
| Mid-market | 15 | $460,000 | $140,600 | $220,000 | 2.1x | $79,400 |
| Small business | 11 | $194,000 | $42,250 | $100,000 | 1.9x | $57,750 |
| (unassigned) | 3 | $31,000 | $7,750 | Not typed |  |  |
`;

test("the group table for the example is in the Markdown summary, word for word, after the owners", () => {
  const text = R.buildSummary(groupResult(), "USD", F);
  assert.ok(text.includes("\n" + EXAMPLE_GROUPS + NEWER), text.slice(-900));
  assert.ok(text.indexOf("### By owner") < text.indexOf("### By Segment"));
});

test("the summary has no group section when no grouping column is picked", () => {
  assert.doesNotMatch(R.buildSummary(exampleResult(), "USD", F), /### By (?!owner)/);
  assert.equal(R.groupNote(exampleResult(), "USD", F), "");
  assert.equal(R.groupNote(quick(), "USD", F), "");
  assert.equal(R.buildCsvRows(exampleResult(), "USD", F).filter((row) => /^Group/.test(row[0])).length, 0);
});

test("the group note says that the gap is not split, and how typed figures compare with it", () => {
  assert.equal(
    R.groupNote(groupResult([]), "USD", F),
    "Usable and weighted pipeline for each value in the column Segment. The $620,000 still to close is not split between them, because nothing in the file says how your target divides. Type what a group still has to close to see its coverage and expected gap."
  );
  assert.equal(
    R.groupNote(groupResult([["Enterprise", 300000]]), "USD", F),
    "You typed $300,000 for 1 group. That leaves $320,000 of the $620,000 still to close with no group. The 3 groups with no figure show no coverage and no gap, because the gap is never split between groups."
  );
  assert.equal(
    R.groupNote(groupResult([["Enterprise", 400000], ["Mid-market", 300000], ["Small business", 0], ["(unassigned)", 0]]), "EUR", F),
    "You typed \u20ac700,000 for 4 groups. That is \u20ac80,000 more than the \u20ac620,000 still to close. Check the figures."
  );
  assert.equal(
    R.groupNote(groupResult([["Enterprise", 400000], ["Mid-market", 220000], ["Small business", 0], ["(unassigned)", 0]]), "USD", F),
    "You typed $620,000 for 4 groups. That adds up to the $620,000 still to close."
  );
});

test("with no group figure typed, the Markdown rows show pipeline only and say the figure is not typed", () => {
  const text = R.buildSummary(groupResult([]), "USD", F);
  assert.match(text, /\| Enterprise \| 11 \| \$559,000 \| \$207,450 \| Not typed \|  \|  \|/);
  assert.doesNotMatch(text.slice(text.indexOf("### By Segment")), /even share|155,000/);
});

test("the CSV download has a row for each group, the column picked and how the typed figures compare", () => {
  const rows = R.buildCsvRows(groupResult(), "USD", F);
  rows.forEach((row) => assert.equal(row.length, R.CSV_HEADERS.length));
  assert.deepEqual(rows.filter((row) => row[0] === "Group by"), [["Group by", "Column", "Segment", "", "", "", "", "", "", "", ""]]);
  assert.deepEqual(rows.filter((row) => row[0] === "Group"), [
    ["Group", "Enterprise", "", 11, 619000, 559000, "", 207450, 300000, 1.86, 92550],
    ["Group", "Mid-market", "", 15, 534000, 460000, "", 140600, 220000, 2.09, 79400],
    ["Group", "Small business", "", 11, 235000, 194000, "", 42250, 100000, 1.94, 57750],
    ["Group", "(unassigned)", "", 3, 81000, 31000, "", 7750, "", "", ""],
  ]);
  assert.deepEqual(rows.filter((row) => row[0] === "Group split").map((row) => row.slice(1, 4)), [
    ["Typed group figures, total", 620000, 3],
    ["Left of the gap, with no group", 0, 1],
    ["Typed group figures over the gap", 0, ""],
  ]);
  assert.equal(R.buildCsvRows(groupResult([]), "USD", F).filter((row) => row[0] === "Group split").length, 0);
});

test("a hostile column name and hostile group names are escaped in Markdown and neutralized in the CSV", () => {
  const result = C.calculate(base, {
    deals: [
      { row: 2, amount: 100000, stage: "A", owner: "x", group: HOSTILE, closeDay: AS_OF + 5, createdDay: null },
      { row: 3, amount: 50000, stage: "A", owner: "x", group: "west@corp.example", closeDay: AS_OF + 5, createdDay: null },
      { row: 4, amount: 10, stage: "A", owner: "x", group: "@SUM(1)", closeDay: AS_OF + 5, createdDay: null },
    ],
    hasClose: true,
    hasGroup: true,
    groupLabel: HOSTILE,
    groupTargets: new Map([[HOSTILE, 40000]]),
  });
  const text = R.buildSummary(result, "USD", F);
  const section = text.slice(text.indexOf("### By "));
  assert.doesNotMatch(section, /<img|<svg|(^|[^\\])\]\(y\)|@[A-Za-z0-9]|http:\/\//);
  assert.match(section, /^### By =HYPERLINK\("http\\:\/\/bad\.example"\)&lt;img src=x onerror=alert\(1\)&gt;\\\[x\\\]\(y\)\\\|\\`\\\*\\_\\#\n/);
  assert.match(section, /\| west@<!-- -->corp\.example \| 1 \| \$50,000 \| \$12,500 \| Not typed \|  \|  \|/);
  // Every table row in the section still has exactly seven cells.
  section.split("\n").filter((line) => line.startsWith("| ")).forEach((line) => assert.equal(line.replace(/\\\|/g, "").split("|").length, 9, line));
  const csv = Csv.serialize(R.buildCsvRows(result, "USD", F));
  const lines = csv.split("\r\n");
  assert.equal(lines.filter((line) => line.startsWith('Group,"\'=HYPERLINK(')).length, 1);
  assert.equal(lines.filter((line) => line.startsWith("Group,'@SUM(1),")).length, 1);
  assert.equal(lines.filter((line) => line.startsWith('Group by,Column,"\'=HYPERLINK(')).length, 1);
  lines.forEach((line) => assert.doesNotMatch(line, /(^|,)"?[=+@]/, line));
});

// Coverage needed, worked backwards from the person's own win rate.
const neededTexts = (result) => R.neededRows(result, "USD", F).map((row) => [row.label].concat(row.texts));

test("quick numbers give one column, with every step of the arithmetic written out", () => {
  const result = quick();
  assert.deepEqual(R.neededColumns(result), [{ key: "overall", heading: "From your overall win rate" }]);
  assert.deepEqual(neededTexts(result), [
    ["Gap to target (target - closed won)", "$1,000,000 - $380,000 = $620,000"],
    ["Win rate used", "25%, your overall win rate"],
    ["Open pipeline needed (gap / win rate)", "$620,000 / 0.25 = $2,480,000"],
    ["Coverage needed (pipeline needed / gap)", "$2,480,000 / $620,000 = 4.0x"],
    ["Pipeline you have (open)", "$1,200,000, which is 1.9x the gap"],
    ["Pipeline short of what is needed (needed - have)", "$2,480,000 - $1,200,000 = $1,280,000 short"],
  ]);
  assert.deepEqual(R.neededRows(result, "USD", F).map((row) => row.values[0]), [620000, 25, 2480000, 4, 1200000, 1280000]);
});

test("the example gives a second column from its stage rates, and the two columns are the figures the README gives", () => {
  const result = exampleResult();
  assert.deepEqual(R.neededColumns(result).map((column) => column.heading), ["From your overall win rate", "From your stage win rates"]);
  const rows = neededTexts(result);
  assert.deepEqual(rows[2], ["Open pipeline needed (gap / win rate)", "$620,000 / 0.25 = $2,480,000", "$620,000 x $1,244,000 / $398,050 = $1,937,646"]);
  assert.deepEqual(rows[3], ["Coverage needed (pipeline needed / gap)", "$2,480,000 / $620,000 = 4.0x", "$1,937,646 / $620,000 = 3.1x"]);
  assert.deepEqual(rows[5], ["Pipeline short of what is needed (needed - have)", "$2,480,000 - $1,244,000 = $1,236,000 short", "$1,937,646 - $1,244,000 = $693,646 short"]);
  // The arithmetic on the page can be redone by hand from the figures shown.
  assert.equal(Math.round((620000 * 1244000) / 398050), 1937646);
  assert.equal(620000 / 0.25, 2480000);
});

test("the multiple worked backwards is the one the tool already showed as 1 / win rate", () => {
  for (const winRate of [10, 25, 33.3, 50, 80]) {
    const result = quick({ winRate });
    const row = R.neededRows(result, "USD", F).find((item) => item.label === "Coverage needed (pipeline needed / gap)");
    assert.ok(row.texts[0].endsWith(" = " + F.ratio(result.neededCoverage)), row.texts[0]);
  }
});

test("more pipeline than needed, and exactly enough, are each said in plain words", () => {
  const last = (changes) => neededTexts(quick(changes))[5][1];
  assert.equal(last({ open: 4000000 }), "None. You have $1,520,000 more than the $2,480,000 needed");
  assert.equal(last({ open: 2480000 }), "$2,480,000 - $2,480,000 = $0, exactly what is needed");
  assert.equal(R.neededRows(quick({ open: 4000000 }), "USD", F)[5].values[0], 0);
});

test("the worked backwards table asks for what is missing and never shows a rule of thumb", () => {
  assert.deepEqual(R.neededRows(quick({ target: null }), "USD", F), []);
  assert.equal(R.neededNote(quick({ target: null }), F), "");
  assert.deepEqual(R.neededRows(quick({ closed: 1200000 }), "USD", F), []);
  assert.equal(R.neededNote(quick({ closed: 1200000 }), F), "The target is met, so no more open pipeline is needed.");
  assert.deepEqual(R.neededRows(quick({ winRate: null }), "USD", F), []);
  assert.equal(R.neededNote(quick({ winRate: null }), F), "Type a win rate to see how much open pipeline the gap takes.");
  const zero = neededTexts(quick({ winRate: 0 }));
  assert.equal(zero[2][1], "No amount is enough at a 0% win rate");
  assert.equal(zero[3][1], "No amount is enough at a 0% win rate");
  assert.equal(zero[5][1], "No amount is enough at a 0% win rate");
  const noOpen = neededTexts(quick({ open: null }));
  assert.equal(noOpen[4][1], "Needs more inputs");
  assert.equal(noOpen[5][1], "Needs more inputs");
  for (const result of [quick(), exampleResult(), quick({ winRate: 0 })]) {
    const text = R.neededNote(result, F) + neededTexts(result).join(" ");
    assert.doesNotMatch(text, /(^|[^.\d])\d+x\b|typical|benchmark|industry|NaN|Infinity|undefined|null/);
  }
  assert.match(R.neededNote(quick(), F), /No rule of thumb is used\.$/);
});

test("a tiny win rate is written out in the worked backwards table too", () => {
  const rows = neededTexts(quick({ winRate: 0.04 }));
  assert.equal(rows[1][1], "0.04%, your overall win rate");
  assert.equal(rows[2][1], "$620,000 / 0.0004 = $1,550,000,000");
  assert.equal(rows[3][1], "$1,550,000,000 / $620,000 = 2500.0x");
});

test("with deals and no stage rate typed there is one column and a pointer to the stage rates", () => {
  const result = C.calculate(base, { deals: [{ row: 2, amount: 100000, stage: "A", owner: "x", closeDay: AS_OF + 5, createdDay: null }], hasClose: true });
  assert.equal(R.neededColumns(result).length, 1);
  assert.match(R.neededNote(result, F), /Type a win rate for a stage to see the same figures worked from your stage rates\.$/);
  assert.equal(neededTexts(result)[4][0], "Pipeline you have (usable)");
});

test("stage rates with no overall win rate give the stage column on its own", () => {
  const result = C.calculate(Object.assign({}, base, { winRate: null }), {
    deals: [{ row: 2, amount: 100000, stage: "A", owner: "x", closeDay: AS_OF + 5, createdDay: null }],
    stageRates: new Map([["A", 50]]),
    hasClose: true,
  });
  assert.deepEqual(R.neededColumns(result).map((column) => column.key), ["byStage"]);
  assert.deepEqual(neededTexts(result)[2], ["Open pipeline needed (gap / win rate)", "$620,000 x $100,000 / $50,000 = $1,240,000"]);
  assert.match(R.buildSummary(result, "USD", F), /\| Measure \| From your stage win rates \|\n\| --- \| --- \|\n/);
});

test("the worked backwards figures are in the CSV as plain numbers, one section for each column", () => {
  const rows = R.buildCsvRows(exampleResult(), "USD", F);
  const section = (name) => rows.filter((row) => row[0] === name).map((row) => [row[1], row[2]]);
  assert.deepEqual(section("Coverage needed, from your overall win rate"), [
    ["Gap to target (target - closed won)", 620000],
    ["Win rate used", 25],
    ["Open pipeline needed (gap / win rate)", 2480000],
    ["Coverage needed (pipeline needed / gap)", 4],
    ["Pipeline you have (usable)", 1244000],
    ["Pipeline short of what is needed (needed - have)", 1236000],
  ]);
  assert.deepEqual(section("Coverage needed, from your stage win rates"), [
    ["Gap to target (target - closed won)", 620000],
    ["Win rate used", 32],
    ["Open pipeline needed (gap / win rate)", 1937646.02],
    ["Coverage needed (pipeline needed / gap)", 3.13],
    ["Pipeline you have (usable)", 1244000],
    ["Pipeline short of what is needed (needed - have)", 693646.02],
  ]);
  const zero = R.buildCsvRows(quick({ winRate: 0 }), "USD", F).filter((row) => /^Coverage needed/.test(row[0]));
  assert.equal(zero[2][2], "No amount is enough at a 0% win rate");
  assert.equal(R.buildCsvRows(quick({ target: null }), "USD", F).filter((row) => /^Coverage needed/.test(row[0])).length, 0);
});

// The three newer views: by close month, deal aging, and an earlier file.
const idColumns = D.guessColumns(table.headers);
const readNow = D.read(table, idColumns);
const earlierTable = Csv.parse(Sample.CSV_EARLIER);
const readEarlier = D.read(earlierTable, D.sameColumns(table.headers, idColumns, earlierTable.headers).mapping, { dateOrder: "mdy" });
const fullResult = (extra, inputs) =>
  C.calculate(
    Object.assign({ target: e.target, closed: e.closed, winRate: e.winRate, cycleDays: e.cycleDays, daysLeft: e.daysLeft, avgDeal: e.avgDeal, asOfDay: D.parseDate(e.asOf, false) }, inputs),
    Object.assign(
      {
        deals: readNow.deals, stageRates: new Map(e.stageRates), ownerTargets: new Map(), hasOwner: true, hasClose: true, hasCreated: true,
        monthTargets: new Map(e.monthTargets), nowClosed: readNow.closed,
        earlier: { deals: readEarlier.deals, closed: e.earlierClosed, hasStage: true, hasClose: true, idLabel: "Deal" },
      },
      extra
    )
  );
const section = (text, title) => {
  const from = text.indexOf("### " + title);
  const to = text.indexOf("\n### ", from + 4);
  return text.slice(from, to === -1 ? text.length : to);
};

test("the by month table for the example, word for word", () => {
  const r = fullResult();
  assert.equal(
    R.monthNote(r, "USD", F),
    "Usable pipeline by the month of the close date, from Feb 15, 2027 to Mar 31, 2027. A month the period starts or ends inside is counted in part, and its row says which days. You typed $620,000 for 2 months. That adds up to the $620,000 still to close."
  );
  assert.deepEqual(R.monthRows(r, "USD", F), [
    ["Close date has passed", "3", "$69,000", "$15,350", "", "", ""],
    ["Feb 2027 (Feb 15 to Feb 28)", "3", "$113,000", "$79,100", "$150,000", "0.8x", "$70,900"],
    ["Mar 2027", "27", "$1,031,000", "$295,850", "$470,000", "2.2x", "$174,150"],
    ["No close date", "1", "$31,000", "$7,750", "", "", ""],
  ]);
  assert.match(section(R.buildSummary(r, "USD", F), "Usable pipeline by close month"), /\| Mar 2027 \| 27 \| \$1,031,000 \| \$295,850 \| \$470,000 \| 2\.2x \| \$174,150 \|/);
});

test("the by month note says what is typed, what is left and what is over, and never splits a target", () => {
  const note = (targets, inputs) => R.monthNote(fullResult({ monthTargets: new Map(targets) }, inputs), "USD", F);
  assert.match(note([]), /The \$620,000 still to close is not split between the months, because nothing in the file says how your target divides\. Type what a month still has to close/);
  assert.match(note([["2027-02", 100000]]), /You typed \$100,000 for 1 month\. That leaves \$520,000 of the \$620,000 still to close with no month\. The 1 month with no figure shows no coverage and no gap, because a target is never split between months\./);
  assert.match(note([["2027-02", 700000]]), /That is \$80,000 more than the \$620,000 still to close\. Check the figures\./);
  assert.match(note([], { target: null }), /which days\. Type what a month still has to close/);
  assert.equal(note([], { daysLeft: null }), "Type the days left in the period to see usable pipeline by close month.");
  assert.equal(note([], { daysLeft: 3000 }), "The period runs over more than 24 months, so the by month table is not shown.");
  assert.equal(R.monthNote(fullResult({ hasClose: false, deals: readNow.deals.map((deal) => Object.assign({}, deal, { closeDay: null })) }), "USD", F), "Pick a close date column to see usable pipeline by close month.");
  assert.equal(R.monthNote(quick(), "USD", F), "");
  assert.deepEqual(R.monthRows(quick(), "USD", F), []);
});

test("a month's name says which days of it are in the period", () => {
  const label = (row) => R.monthLabel(row, F);
  assert.equal(label({ kind: "month", year: 2027, month: 3, whole: true }), "Mar 2027");
  assert.equal(label({ kind: "month", year: 2027, month: 12, whole: false, fromDay: F.dayNumber(2027, 12, 20), toDay: F.dayNumber(2027, 12, 31) }), "Dec 2027 (Dec 20 to Dec 31)");
  assert.equal(label({ kind: "passed" }), "Close date has passed");
  assert.equal(label({ kind: "none" }), "No close date");
});

test("the aging note for the example, and for each thing it can say", () => {
  assert.equal(
    R.agingNote(fullResult(), "USD", F),
    "Days open is the as of date, Feb 15, 2027, less the created date. The 40 deals with a created date have been open 52 days on average, and 112 days at most. 21 deals worth $890,000 have been open longer than 40 days, your average sales cycle. The tables call that open too long. That number is yours. No other threshold is used."
  );
  assert.match(R.agingNote(fullResult({}, { agingDays: 100 }), "USD", F), /4 deals worth \$159,000 have been open longer than 100 days, the number of days you typed\./);
  assert.match(R.agingNote(fullResult({}, { agingDays: 500 }), "USD", F), /None has been open longer than 500 days, the number of days you typed\./);
  assert.match(R.agingNote(fullResult({}, { cycleDays: null }), "USD", F), /Type an average sales cycle, or a number of days for this table, to count the deals open longer than that\.$/);
  const mixed = readNow.deals.map((deal, index) => Object.assign({}, deal, { createdDay: index === 0 ? null : index === 1 ? deal.createdDay + 400 : deal.createdDay }));
  const text = R.agingNote(fullResult({ deals: mixed }), "USD", F);
  assert.match(text, /The 38 deals with a created date have/);
  assert.match(text, /1 deal worth \$18,000 has no created date and is left out\. 1 deal worth \$42,000 has a created date after the as of date and is left out\.$/);
  assert.equal(R.agingNote(fullResult({ hasCreated: false, deals: readNow.deals.map((deal) => Object.assign({}, deal, { createdDay: null })) }), "USD", F), "Pick a created date column to see how long each deal has been open.");
  assert.equal(R.agingNote(quick(), "USD", F), "");
  // No built-in threshold: the words never call a deal stale or name a number of days of their own.
  assert.doesNotMatch(require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "report.js"), "utf8"), /stale|\b(30|60|90|120|180) days/i);
});

test("the aging tables for the example", () => {
  const r = fullResult();
  assert.deepEqual(R.agingStageRows(r, "USD", F), [
    ["Discovery", "9", "12", "21", "0", "$0"],
    ["Qualified", "10", "37", "84", "3", "$102,000"],
    ["Proposal", "10", "58", "87", "7", "$325,000"],
    ["Negotiation", "7", "82", "98", "7", "$304,000"],
    ["Contract sent", "4", "107", "112", "4", "$159,000"],
  ]);
  const deals = R.agingDealRows(r, "USD", F);
  assert.equal(deals.length, 25);
  assert.deepEqual(deals[0], ["31", "Example deal 30", "Contract sent", "Priya", "$37,000", "Oct 26, 2026", "112", "Yes"]);
  assert.deepEqual(deals[21], ["15", "Example deal 14", "Qualified", "Jordan", "$40,000", "Jan 6, 2027", "40", "No"]);
  assert.equal(R.agingMore(r, F), "The 25 deals open longest are listed. 15 more deals are counted above and not listed.");
  const noLimit = fullResult({}, { cycleDays: null });
  assert.deepEqual(R.agingStageRows(noLimit, "USD", F)[0], ["Discovery", "9", "12", "21", "", ""]);
  assert.equal(R.agingDealRows(noLimit, "USD", F)[0][7], "");
});

test("the comparison with the example's earlier file, word for word", () => {
  const r = fullResult();
  assert.equal(R.compareNote(r, "USD", F), "Deals are matched by the column Deal. The earlier file has 37 open deals and the file loaded now has 40. 34 deals are in both. A stage counts as further along when the win rate typed for it is higher.");
  assert.equal(R.compareTotalsNote(r, "USD", F), "Both files are measured with the numbers typed above: the same period end, cycle length and win rates. The earlier file is set against the gap on its own day, from the $310,000 closed won you typed for it.");
  assert.deepEqual(R.compareTotalRows(r, "USD", F).map((row) => [row.label, row.earlier, row.now, row.change]), [
    ["Open deals", "37", "40", "+3"],
    ["Open pipeline", "$1,345,000", "$1,469,000", "+$124,000"],
    ["Cannot close in time", "$0", "$225,000", "+$225,000"],
    ["Usable pipeline", "$1,345,000", "$1,244,000", "-$101,000"],
    ["Weighted pipeline (by stage)", "$402,950", "$398,050", "-$4,900"],
    ["Gap to target", "$690,000", "$620,000", "-$70,000"],
    ["Coverage you have (usable pipeline / gap)", "1.9x", "2.0x", "+0.1x"],
  ]);
  assert.deepEqual(R.compareKindRows(r, "USD", F).map((row) => [row.label, row.count, row.text, row.detail]), [
    ["Added: in the file now, not in the earlier one", 6, "$212,000", ""],
    ["Removed: in the earlier file, not in the file now", 3, "$85,000", ""],
    ["Amount went up", 2, "+$12,000", "The total change in amount"],
    ["Amount went down", 2, "-$15,000", "The total change in amount"],
    ["Stage moved forward", 5, "$207,000", ""],
    ["Stage moved back", 2, "$58,000", ""],
    ["Close date pushed out", 5, "$186,000", "By 17 days on average, and 28 days at most"],
    ["Close date pulled in", 1, "$36,000", "By 7 days"],
  ]);
  assert.deepEqual(R.compareBridgeRows(r, "USD", F).map((row) => [row.label, row.text]), [
    ["Open pipeline in the earlier file", "$1,345,000"],
    ["Deals added", "+$212,000"],
    ["Deals removed", "-$85,000"],
    ["Amounts that went up", "+$12,000"],
    ["Amounts that went down", "-$15,000"],
    ["Open pipeline now", "$1,469,000"],
  ]);
  const deals = R.compareDealRows(r, "USD", F);
  assert.equal(deals.length, 26);
  assert.deepEqual(deals[0], ["Example deal 22", "$60,000", "Added", "Not in the file", "Discovery"]);
  assert.deepEqual(deals[6], ["Example deal 41", "$45,000", "Removed", "Negotiation", "Not in the file"]);
  assert.deepEqual(deals[9], ["Example deal 05", "$64,000", "Amount went up by $6,000", "$58,000", "$64,000"]);
  assert.deepEqual(deals[18], ["Example deal 23", "$35,000", "Stage moved back", "Proposal", "Qualified"]);
  assert.deepEqual(deals[22], ["Example deal 27", "$32,000", "Close date pushed out by 28 days", "Mar 18, 2027", "Apr 15, 2027"]);
  assert.deepEqual(deals[25], ["Example deal 08", "$36,000", "Close date pulled in by 7 days", "Mar 31, 2027", "Mar 24, 2027"]);
  assert.equal(R.compareMore(r, F), "");
});

test("the comparison says what it could not do: no rates, no columns, rows not matched, a closed deal, no closed won typed", () => {
  const noRates = fullResult({ stageRates: new Map() });
  assert.match(R.compareNote(noRates, "USD", F), /Type a win rate for each stage to see which stage moves are forward and which are back\. A stage counts as further along when its win rate is higher\.$/);
  assert.deepEqual(R.compareKindRows(noRates, "USD", F).filter((row) => /^Stage/.test(row.label)).map((row) => [row.label, row.count]), [["Stage moved forward", 0], ["Stage moved back", 0], ["Stage changed, direction not known", 7]]);
  const oneRate = fullResult({ stageRates: new Map([["Proposal", 25], ["Negotiation", 45]]) });
  assert.match(R.compareNote(oneRate, "USD", F), /5 stage changes have no direction, because one of the two stages has no win rate typed, or both have the same\.$/);
  const bare = fullResult({ earlier: { deals: readEarlier.deals, closed: null, hasStage: false, hasClose: false, idLabel: "Deal" } });
  assert.match(R.compareNote(bare, "USD", F), /Stage moves are not shown, because one of the files has no stage column\. Close date moves are not shown, because one of the files has no close date column\.$/);
  assert.deepEqual(R.compareKindRows(bare, "USD", F).map((row) => row.key), ["added", "removed", "amountUp", "amountDown"]);
  assert.match(R.compareTotalsNote(bare, "USD", F), /Both use the gap as it is now, because no closed won figure is typed for the earlier file\.$/);
  assert.deepEqual(R.compareTotalRows(bare, "USD", F)[5].change, "No change");

  const loose = readEarlier.deals.map((deal, index) => Object.assign({}, deal, { id: index === 0 ? "" : index === 1 ? "Example deal 04" : deal.id }));
  const left = fullResult({ earlier: { deals: loose, closed: null, hasStage: true, hasClose: true, idLabel: "Deal" } });
  assert.match(R.compareNote(left, "USD", F), /4 rows could not be matched and are left out of the changes: 1 with no ID, and 3 with an ID that a file holds more than once\./);
  assert.equal(R.compareBridgeRows(left, "USD", F)[5].label, "Rows that could not be matched, net");

  const closed = fullResult({ nowClosed: [{ id: "Example deal 41", stage: "Closed Won" }] });
  assert.equal(R.compareKindRows(closed, "USD", F)[1].detail, "1 deal is in a closed, won or lost stage in the file loaded now");
  assert.deepEqual(R.compareDealRows(closed, "USD", F)[6], ["Example deal 41", "$45,000", "Removed", "Negotiation", "In the stage Closed Won, which is not open pipeline"]);
  for (const fn of ["compareNote", "compareTotalsNote", "compareMore"]) assert.equal(R[fn](exampleResult(), "USD", F), "");
  for (const fn of ["compareTotalRows", "compareKindRows", "compareBridgeRows", "compareDealRows"]) assert.deepEqual(R[fn](exampleResult(), "USD", F), []);
});

test("more changes than the cap are counted in words", () => {
  const now = [];
  for (let i = 0; i < 30; i++) now.push({ row: i + 2, id: "N" + i, amount: 10, stage: "Proposal", owner: "A", closeDay: null, createdDay: null });
  const r = fullResult({ deals: now, earlier: { deals: [], closed: null, hasStage: true, hasClose: true } });
  assert.equal(R.compareMore(r, F), "The largest 25 deals of each kind are listed. 5 more changes are counted above and not listed.");
  assert.match(R.compareNote(r, "USD", F), /^Deals are matched by the column Deal ID\. The earlier file has 0 open deals and the file loaded now has 30\. 0 deals are in both\./);
});

test("the three newer views are in the Markdown summary after everything older, and in the CSV after every older row", () => {
  const r = fullResult();
  const text = R.buildSummary(r, "USD", F);
  assert.deepEqual(text.match(/^### .*$/gm).slice(-3), ["### Usable pipeline by close month", "### Deal aging", "### What changed since the earlier file"]);
  assert.match(section(text, "Deal aging"), /\| 31 \| Example deal 30 \| Contract sent \| Priya \| \$37,000 \| Oct 26, 2026 \| 112 \| Yes \|/);
  const changed = section(text, "What changed since the earlier file");
  assert.match(changed, /\| Usable pipeline \| \$1,345,000 \| \$1,244,000 \| -\$101,000 \|/);
  assert.match(changed, /\| Close date pushed out \| 5 \| \$186,000 \| By 17 days on average, and 28 days at most \|/);
  assert.match(changed, /\| Example deal 27 \| \$32,000 \| Close date pushed out by 28 days \| Mar 18, 2027 \| Apr 15, 2027 \|/);
  // Every table row has as many cells as its header.
  for (const title of ["Usable pipeline by close month", "Deal aging", "What changed since the earlier file"]) {
    let width = 0;
    section(text, title).split("\n").forEach((line) => {
      if (!line.startsWith("| ")) width = 0;
      else if (width === 0) width = line.split(" | ").length;
      else assert.equal(line.split(" | ").length, width, line);
    });
  }
  const rows = R.buildCsvRows(r, "USD", F);
  rows.forEach((row) => assert.equal(row.length, R.CSV_HEADERS.length));
  const sections = rows.map((row) => row[0]);
  const older = sections.lastIndexOf("Owner");
  for (const name of ["Close month split", "Close month", "Deal aging", "Days open by deal, open too long", "Earlier file", "Earlier file and now", "Changes since the earlier file", "Changed deal"]) assert.ok(sections.indexOf(name) > older, name);
  const find = (name, item) => rows.find((row) => row[0] === name && row[1] === item);
  assert.deepEqual(find("Close month", "Mar 2027"), ["Close month", "Mar 2027", "2027-03", 27, "", 1031000, "", 295850, 470000, 2.19, 174150]);
  assert.deepEqual(find("Deal aging", "Open too long").slice(2, 5), ["", 21, 890000]);
  assert.equal(find("Deal aging", "Counted as open too long after, in days")[2], 40);
  assert.equal(find("Deal aging", "That number of days is")[2], "The average sales cycle");
  assert.deepEqual(find("Days open by deal, open too long", "Example deal 30").slice(2, 5), [112, "", 37000]);
  assert.equal(find("Earlier file and now", "Usable pipeline, change")[2], -101000);
  assert.deepEqual(find("Changes since the earlier file", "Amount went down").slice(2, 4), [-15000, 2]);
  assert.equal(find("Changes since the earlier file", "Close date pushed out, average days")[2], 16.8);
  assert.equal(find("Open pipeline, from the earlier file to now", "Deals removed")[2], -85000);
  assert.equal(find("Changed deal", "Example deal 08")[2], "Close date pulled in by 7 days. Earlier file: Mar 31, 2027. Now: Mar 24, 2027.");
});

test("a summary and a CSV made with no earlier file, no created dates and no period end have none of the newer sections", () => {
  const bare = C.calculate({ target: 1000, winRate: 50 }, { deals: [{ row: 2, amount: 100, stage: "Proposal", owner: "A", closeDay: null, createdDay: null }], hasOwner: false, hasClose: false });
  assert.doesNotMatch(R.buildSummary(bare, "USD", F), /by close month|Deal aging|earlier file/);
  assert.equal(R.buildCsvRows(bare, "USD", F).filter((row) => /Close month|aging|Earlier|Changed/.test(row[0])).length, 0);
  assert.doesNotMatch(R.buildSummary(quick(), "USD", F), /by close month|Deal aging|earlier file/);
});

test("hostile deal IDs, stages and a hostile ID header are escaped in Markdown and made safe in the CSV", () => {
  const bad = '=HYPERLINK("http://bad.example")<img onerror=a()>[x](y)|a@b.example';
  const now = [
    { row: 2, id: bad, amount: 100, stage: "@SUM(1)", owner: "+1", closeDay: AS_OF + 30, createdDay: AS_OF - 90 },
    { row: 3, id: "-2+3", amount: 50, stage: bad, owner: "A", closeDay: AS_OF + 5, createdDay: AS_OF - 5 },
  ];
  const earlier = [
    { row: 2, id: bad, amount: 80, stage: bad, owner: "A", closeDay: AS_OF + 10, createdDay: null },
    { row: 3, id: "@gone", amount: 5, stage: "x\ny", owner: "A", closeDay: null, createdDay: null },
  ];
  const r = fullResult({ deals: now, stageRates: new Map(), earlier: { deals: earlier, closed: null, hasStage: true, hasClose: true, idLabel: "<b>ID</b>|# @all" }, nowClosed: [{ id: "@gone", stage: "<script>won</script>" }] });
  const text = R.buildSummary(r, "USD", F);
  assert.doesNotMatch(text, /<img|<b>|<script|[^\\]\]\(y\)|a@b\.example|http:\/\/bad/);
  assert.match(text, /Deals are matched by the column &lt;b&gt;ID&lt;\/b&gt;\\\|\\# @<!-- -->all\./);
  assert.match(text, /\| @<!-- -->gone \| \$5 \| Removed \| x y \| In the stage &lt;script&gt;won&lt;\/script&gt;, which is not open pipeline \|/);
  text.split("\n").filter((line) => line.startsWith("| ")).forEach((line) => assert.doesNotMatch(line.replace(/\\\|/g, ""), /\|[^|]*\|[^|]*\|[^|]*\|[^|]*\|[^|]*\|[^|]*\|[^|]*\|[^|]*\|[^|]*\|/, line));
  const lines = Csv.serialize(R.buildCsvRows(r, "USD", F)).split("\r\n");
  lines.forEach((line) => assert.doesNotMatch(line, /(^|,)"?[=+@\-](?!\d+(\.\d+)?(,|$))/, line));
  assert.equal(lines.filter((line) => line.startsWith('Changed deal,"\'=HYPERLINK(')).length, 3);
  assert.equal(lines.filter((line) => line.startsWith("Changed deal,'@gone,")).length, 1);
  assert.equal(lines.filter((line) => line.startsWith('"Days open by deal, open too long","\'=HYPERLINK(')).length, 1);
  assert.equal(lines.filter((line) => line.startsWith("Days open by deal,'-2+3,5,")).length, 1);
});

test("a decrease that ends in fifty cents rounds the same way in the kinds table and in the bridge", () => {
  const nowById = new Map(readNow.deals.map((deal) => [deal.id, deal]));
  let done = false;
  const earlierDeals = readEarlier.deals.map((deal) => {
    const match = nowById.get(deal.id);
    if (done || !match || match.amount !== deal.amount) return deal;
    done = true;
    return Object.assign({}, deal, { amount: deal.amount + 94.5 });
  });
  assert.equal(done, true);
  const r = fullResult({ earlier: { deals: earlierDeals, closed: e.earlierClosed, hasStage: true, hasClose: true, idLabel: "Deal" } });
  assert.equal(r.compare.bridge.down, 15094.5);
  const kind = R.compareKindRows(r, "USD", F).find((row) => row.key === "amountDown");
  const bridge = R.compareBridgeRows(r, "USD", F).find((row) => row.label === "Amounts that went down");
  assert.equal(kind.text, "-$15,095");
  assert.equal(bridge.text, "-$15,095");
  assert.equal(bridge.value, -15094.5);
  // The totals table uses the same words for a change.
  const open = R.compareTotalRows(r, "USD", F).find((row) => row.label === "Open pipeline");
  assert.equal(open.change, "+$123,906");
});

test("an @ before a letter or a digit of any script, not only an unaccented one, cannot become a mention in the Markdown", () => {
  assert.equal(R.escapeMarkdown("ask @\u00e9mile about it"), "ask @<!-- -->\u00e9mile about it");
  assert.equal(R.escapeMarkdown("@\u03a9mega and odette@\u00e9cole.example"), "@<!-- -->\u03a9mega and odette@<!-- -->\u00e9cole.example");
  assert.equal(R.escapeMarkdown("cc @\u043e\u043b\u044c\u0433\u0430 and @\u0663abc"), "cc @<!-- -->\u043e\u043b\u044c\u0433\u0430 and @<!-- -->\u0663abc");
  // An @ before a space or a mark is still left as it is.
  assert.equal(R.escapeMarkdown("5 @ 10, @"), "5 @ 10, @");
});

test("a shortfall that ends in fifty cents rounds away from zero in the worked backwards row, as the amounts beside it and the verdict do", () => {
  const result = quick({ target: 1000.5, closed: 0, open: 0, winRate: 100 });
  const short = neededTexts(result).find((row) => row[0] === "Pipeline short of what is needed (needed - have)");
  assert.equal(short[1], "$1,001 - $0 = $1,001 short");
  assert.match(R.verdict(result, "USD", F), /^Short by \$1,001\./);
  // A surplus that ends in fifty cents rounds the same way, and under half a unit either way is exact.
  const over = neededTexts(quick({ target: 1000, closed: 0, open: 2000.5, winRate: 100 })).find((row) => row[0] === "Pipeline short of what is needed (needed - have)");
  assert.equal(over[1], "None. You have $1,001 more than the $1,000 needed");
  const exact = neededTexts(quick({ target: 1000.4, closed: 0, open: 1000, winRate: 100 })).find((row) => row[0] === "Pipeline short of what is needed (needed - have)");
  assert.equal(exact[1], "$1,000 - $1,000 = $0, exactly what is needed");
});

test("a fall and a rise of the same size round the same way in the table of totals, in words and in the numbers for the CSV", () => {
  const totals = (earlier, now) => {
    const side = (open, coverage) => ({ count: 1, open: open, late: 0, usable: open, weighted: open, remaining: 1000, coverage: coverage });
    return R.compareTotalRows({ compare: { earlier: side(earlier[0], earlier[1]), now: side(now[0], now[1]) } }, "USD", F);
  };
  const find = (rows, label) => rows.find((row) => row.label === label);
  const down = totals([1000.125, 1.5], [1000, 1.25]);
  const up = totals([1000, 1.25], [1000.125, 1.5]);
  // A quarter of a turn of coverage is 0.3x up and 0.3x down.
  assert.equal(find(up, "Coverage you have (usable pipeline / gap)").change, "+0.3x");
  assert.equal(find(down, "Coverage you have (usable pipeline / gap)").change, "-0.3x");
  // Twelve and a half cents is 0.13 up and 0.13 down.
  assert.equal(find(up, "Open pipeline").values[2], 0.13);
  assert.equal(find(down, "Open pipeline").values[2], -0.13);
  // A change under half a tenth is no change, and is never written as minus nothing.
  assert.equal(find(totals([1000, 1.5], [1000, 1.46]), "Coverage you have (usable pipeline / gap)").change, "No change");
});

test("a step down in the bridge keeps the same cents as the same step up", () => {
  const bridge = (changes) =>
    R.compareBridgeRows({ compare: { leftCount: 1, bridge: Object.assign({ earlier: 1000, added: 0, removed: 0, up: 0, down: 0, other: 0, now: 1000 }, changes) } }, "USD", F);
  const value = (rows, label) => rows.find((row) => row.label === label).value;
  assert.equal(value(bridge({ up: 0.125 }), "Amounts that went up"), 0.13);
  assert.equal(value(bridge({ down: 0.125 }), "Amounts that went down"), -0.13);
  assert.equal(value(bridge({ removed: 0.125 }), "Deals removed"), -0.13);
  assert.equal(value(bridge({ other: -0.125 }), "Rows that could not be matched, net"), -0.13);
  assert.equal(value(bridge({ other: 0.125 }), "Rows that could not be matched, net"), 0.13);
});
