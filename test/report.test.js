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

| Owner | Deals | Usable pipeline | Weighted | Still to close | Coverage | Expected gap |
| --- | --- | --- | --- | --- | --- | --- |
| Priya | 10 | $321,000 | $105,400 | $155,000 (even share) | 2.1x | $49,600 |
| Avery | 10 | $330,000 | $111,500 | $155,000 (even share) | 2.1x | $43,500 |
| Mateo | 10 | $305,000 | $104,800 | $155,000 (even share) | 2.0x | $50,200 |
| Jordan | 10 | $288,000 | $76,350 | $155,000 (even share) | 1.9x | $78,650 |
`;

test("the Markdown summary for the example, word for word", () => {
  assert.equal(R.buildSummary(exampleResult(), "USD", F), EXAMPLE_SUMMARY);
});

test("the Markdown summary for quick numbers has no deal sections", () => {
  const text = R.buildSummary(quick(), "USD", F);
  assert.match(text, /^## Pipeline Coverage Calculator\n\n\*\*Short by \$320,000\./);
  assert.doesNotMatch(text, /### /);
  assert.ok(text.endsWith("so 3x would leave you short.\n"));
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
  ["a mail address", "mailto:a@b.example", "mailto\\:a@b.example"],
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
  assert.equal(rows.length, 1 + 7 + 15 + 5 + 5 + 4);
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
  assert.equal(rows.length, 1 + 7 + 13);
  rows.slice(1).forEach((row) => assert.equal(row[0], "Summary"));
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
