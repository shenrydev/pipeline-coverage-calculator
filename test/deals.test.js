// Tests for turning the rows of a file into open deals, in deals.js.
const test = require("node:test");
const assert = require("node:assert/strict");

const D = require("../deals.js");
const Csv = require("../csv.js");
const F = require("../format.js");

const day = (y, m, d) => F.dayNumber(y, m, d);

for (const [text, expected] of [
  ["12500", 12500],
  ["$12,500.00", 12500],
  ["12 500", 12500],
  ["1.250,50", 1250.5],
  ["\u20ac1.250,50", 1250.5],
  ["\u00a33,000", 3000],
  ["USD 3,000", 3000],
  ["12500 EUR", 12500],
  ["1,000,000", 1000000],
  ["1.000.000", 1000000],
  ["1,5", 1.5],
  ["0", 0],
  [".5", 0.5],
  ["25.75", 25.75],
  ["1'250", 1250],
  ["  42  ", 42],
]) {
  test(`the amount ${JSON.stringify(text)} is read as ${expected}`, () => {
    assert.equal(D.parseAmount(text), expected);
  });
}

for (const text of ["abc", "-5", "(500)", "1.2.3", "1e9", "3,00,000", ".", "$", "12abc", "=1+1", "1,2,3", "5%", "1".repeat(41), "99999999999999"]) {
  test(`the amount ${JSON.stringify(text.slice(0, 20))} is refused`, () => {
    assert.ok(Number.isNaN(D.parseAmount(text)));
  });
}

test("a blank amount is blank, not zero and not an error", () => {
  assert.equal(D.parseAmount(""), null);
  assert.equal(D.parseAmount("   "), null);
  assert.equal(D.parseAmount(undefined), null);
  assert.equal(D.parseAmount(null), null);
});

test("a number passed as a number is checked the same way", () => {
  assert.equal(D.parseAmount(5), 5);
  assert.ok(Number.isNaN(D.parseAmount(-1)));
  assert.ok(Number.isNaN(D.parseAmount(Infinity)));
  assert.ok(Number.isNaN(D.parseAmount(NaN)));
  assert.ok(Number.isNaN(D.parseAmount(1e13)));
});

for (const [text, dayFirst, expected] of [
  ["2027-03-31", false, [2027, 3, 31]],
  ["2027-03-31T10:00:00Z", false, [2027, 3, 31]],
  ["2027-03-31 10:00", false, [2027, 3, 31]],
  ["2027/3/1", false, [2027, 3, 1]],
  ["3/31/2027", false, [2027, 3, 31]],
  ["03/04/2027", false, [2027, 3, 4]],
  ["03/04/2027", true, [2027, 4, 3]],
  ["31/3/2027", true, [2027, 3, 31]],
  ["31.03.2027", true, [2027, 3, 31]],
  ["3/4/27", false, [2027, 3, 4]],
  ["3/31/2027 9:15 AM", false, [2027, 3, 31]],
  ["Mar 31, 2027", false, [2027, 3, 31]],
  ["March 31 2027", false, [2027, 3, 31]],
  ["31 Mar 2027", false, [2027, 3, 31]],
  ["31-Mar-2027", true, [2027, 3, 31]],
  ["2028-02-29", false, [2028, 2, 29]],
]) {
  test(`the date ${JSON.stringify(text)} is read${dayFirst ? " day first" : ""}`, () => {
    assert.equal(D.parseDate(text, dayFirst), day(...expected));
  });
}

for (const text of ["hello", "2/30/2027", "2027-02-29", "2027-13-01", "31/3/2027", "0/0/0", "1850-01-01", "2200-01-01", "Foo 3, 2027", "20270331", "46112", "3/31", "<script>"]) {
  test(`the date ${JSON.stringify(text)} is refused when read month first`, () => {
    assert.ok(Number.isNaN(D.parseDate(text, false)));
  });
}

test("a blank date is blank, and something that is not text is blank too", () => {
  assert.equal(D.parseDate("", false), null);
  assert.equal(D.parseDate("  ", false), null);
  assert.equal(D.parseDate(undefined, false), null);
  assert.equal(D.parseDate(20000, false), null);
});

test("day first is picked when a date could not be month first", () => {
  assert.deepEqual(D.detectDayFirst(["03/04/2027", "31/03/2027"]), { dayFirst: true, settled: true });
});

test("month first is picked when a date could not be day first", () => {
  assert.deepEqual(D.detectDayFirst(["03/04/2027", "03/31/2027"]), { dayFirst: false, settled: true });
});

test("month first is assumed, and marked as not settled, when every date could be either", () => {
  assert.deepEqual(D.detectDayFirst(["03/04/2027", "05/06/2027"]), { dayFirst: false, settled: false });
});

test("dates that contradict each other fall back to month first and are not settled", () => {
  assert.deepEqual(D.detectDayFirst(["31/03/2027", "03/31/2027"]), { dayFirst: false, settled: false });
});

test("ISO dates, blanks and odd values need no settling", () => {
  assert.deepEqual(D.detectDayFirst(["2027-03-04", "", null, 5, "Mar 3, 2027"]), { dayFirst: false, settled: true });
  assert.deepEqual(D.detectDayFirst([]), { dayFirst: false, settled: true });
});

test("a name is made one line, trimmed and cut to 60 characters", () => {
  assert.equal(D.cleanName("  Proposal \n sent\t", "x"), "Proposal sent");
  assert.equal(D.cleanName("a".repeat(100), "x").length, 60);
  assert.equal(D.cleanName("", "(no stage)"), "(no stage)");
  assert.equal(D.cleanName("   ", "(no stage)"), "(no stage)");
  assert.equal(D.cleanName(undefined, "(no owner)"), "(no owner)");
  assert.equal(D.cleanName(5, "(no owner)"), "(no owner)");
});

test("cutting a name never leaves half of a two part character", () => {
  const name = D.cleanName("a".repeat(59) + "\ud83d\ude00", "x");
  assert.equal(name, "a".repeat(59));
});

for (const [headers, expected] of [
  [["Deal", "Owner", "Stage", "Amount", "Close date", "Created date"], { amount: 3, stage: 2, close: 4, owner: 1, created: 5, group: -1, id: 0 }],
  [["Opportunity Name", "Opportunity Owner", "Stage", "Amount", "Close Date", "Created Date"], { amount: 3, stage: 2, close: 4, owner: 1, created: 5, group: -1, id: 0 }],
  [["Deal value", "Deal stage", "Expected close", "Assigned to", "Date added"], { amount: 0, stage: 1, close: 2, owner: 3, created: 4, group: -1, id: -1 }],
  [["ARR", "Phase", "Closing", "Rep", "Opened"], { amount: 0, stage: 1, close: 2, owner: 3, created: 4, group: -1, id: -1 }],
  [["Name", "Amount"], { amount: 1, stage: -1, close: -1, owner: -1, created: -1, group: -1, id: -1 }],
  [["x", "y"], { amount: -1, stage: -1, close: -1, owner: -1, created: -1, group: -1, id: -1 }],
  [[], { amount: -1, stage: -1, close: -1, owner: -1, created: -1, group: -1, id: -1 }],
]) {
  test(`columns are guessed from the headers ${JSON.stringify(headers)}`, () => {
    assert.deepEqual(D.guessColumns(headers), expected);
  });
}

test("guessing columns from something that is not a list of text gives no columns", () => {
  const none = { amount: -1, stage: -1, close: -1, owner: -1, created: -1, group: -1, id: -1 };
  assert.deepEqual(D.guessColumns(null), none);
  assert.deepEqual(D.guessColumns([5, null, {}]), none);
});

test("no column is guessed for two fields", () => {
  const mapping = D.guessColumns(["Close amount", "Closed stage"]);
  const used = Object.values(mapping).filter((value) => value !== -1);
  assert.equal(new Set(used).size, used.length);
});

const table = (text) => Csv.parse(text);
const readText = (text, options) => {
  const parsed = table(text);
  return D.read(parsed, D.guessColumns(parsed.headers), options);
};

test("reads deals with every column", () => {
  const read = readText("Owner,Stage,Amount,Close date,Created date\nAvery,Proposal,\"$12,500\",2027-03-31,2027-01-05\n");
  assert.equal(read.ok, true);
  assert.deepEqual(read.deals, [
    { row: 2, amount: 12500, stage: "Proposal", owner: "Avery", closeDay: day(2027, 3, 31), createdDay: day(2027, 1, 5) },
  ]);
  assert.deepEqual(read.has, { stage: true, close: true, owner: true, created: true, group: false, id: false });
  assert.deepEqual(read.stages, ["Proposal"]);
});

test("reads deals with only an amount column", () => {
  const read = readText("Amount\n100\n200\n");
  assert.equal(read.deals.length, 2);
  assert.deepEqual(read.deals[0], { row: 2, amount: 100, stage: "(no stage)", owner: "(no owner)", closeDay: null, createdDay: null });
  assert.deepEqual(read.has, { stage: false, close: false, owner: false, created: false, group: false, id: false });
});

test("a row with an amount or a date that cannot be read is counted and skipped", () => {
  const read = readText(
    "Stage,Amount,Close date,Created date\n" +
      "Proposal,100,2027-03-01,2027-01-01\n" +
      "Proposal,abc,2027-03-01,2027-01-01\n" +
      "Proposal,-50,2027-03-01,2027-01-01\n" +
      "Proposal,100,soon,2027-01-01\n" +
      "Proposal,100,2027-03-01,last week\n" +
      "Proposal,300,2027-03-02,2027-01-02\n"
  );
  assert.equal(read.ok, true);
  assert.equal(read.rows, 6);
  assert.deepEqual(read.deals.map((deal) => deal.row), [2, 7]);
  assert.equal(read.skipped, 4);
  assert.deepEqual(read.skippedBy, { amount: 2, close: 1, created: 1 });
});

test("a blank amount, a blank stage and a blank date are kept, not skipped", () => {
  const read = readText("Owner,Stage,Amount,Close date\n,,,\nAvery,,,\n");
  assert.equal(read.deals.length, 1);
  assert.deepEqual(read.deals[0], { row: 2, amount: null, stage: "(no stage)", owner: "Avery", closeDay: null, createdDay: null });
  assert.equal(read.skipped, 0);
});

test("rows in a closed, won or lost stage are left out and counted", () => {
  const read = readText("Stage,Amount\nProposal,100\nClosed Won,500\nclosed lost,200\nWon,50\nLost,60\nWonderful fit,70\n");
  assert.deepEqual(read.deals.map((deal) => deal.stage), ["Proposal", "Wonderful fit"]);
  assert.equal(read.closedLeftOut, 4);
});

test("stages are listed in the order they first appear", () => {
  const read = readText("Stage,Amount\nB,1\nA,1\nB,1\nC,1\n");
  assert.deepEqual(read.stages, ["B", "A", "C"]);
});

test("slash dates are read day first when the file shows that they are", () => {
  const read = readText("Amount,Close date\n100,31/03/2027\n100,03/04/2027\n");
  assert.equal(read.dayFirst, true);
  assert.equal(read.datesSettled, true);
  assert.deepEqual(read.deals.map((deal) => deal.closeDay), [day(2027, 3, 31), day(2027, 4, 3)]);
});

test("the date order can be set by hand", () => {
  const text = "Amount,Close date\n100,03/04/2027\n";
  assert.equal(readText(text, { dateOrder: "dmy" }).deals[0].closeDay, day(2027, 4, 3));
  assert.equal(readText(text, { dateOrder: "mdy" }).deals[0].closeDay, day(2027, 3, 4));
  assert.equal(readText(text, { dateOrder: "auto" }).datesSettled, false);
  assert.equal(readText(text, { dateOrder: "<script>" }).deals[0].closeDay, day(2027, 3, 4));
});

test("without an amount column nothing is read, with a plain message", () => {
  const parsed = table("Stage,Owner\nProposal,Avery\n");
  assert.deepEqual(D.read(parsed, D.guessColumns(parsed.headers)), { ok: false, message: "Pick the column that holds the deal amount." });
});

test("a column position that is not valid is treated as no column", () => {
  const parsed = table("Amount,Stage\n100,Proposal\n");
  for (const bad of [5, -2, 1.5, "0", null, NaN, Infinity]) {
    assert.equal(D.read(parsed, { amount: bad }).ok, false);
    const read = D.read(parsed, { amount: 0, stage: bad });
    assert.equal(read.ok, true);
    assert.equal(read.deals[0].stage, "(no stage)");
  }
  assert.equal(D.read(parsed, null).ok, false);
});

test("more than 30 different stages is refused, since it is probably the wrong column", () => {
  const rows = Array.from({ length: 31 }, (_, i) => `Stage ${i},100`).join("\n");
  const read = readText("Stage,Amount\n" + rows + "\n");
  assert.equal(read.ok, false);
  assert.match(read.message, /more than 30 different values/);
  assert.equal(readText("Stage,Amount\n" + rows.split("\n").slice(0, 30).join("\n") + "\n").ok, true);
});

test("more than 20,000 rows is refused", () => {
  const rows = Array.from({ length: D.MAX_ROWS + 1 }, () => ["100"]);
  const read = D.read({ headers: ["Amount"], rows }, { amount: 0 });
  assert.equal(read.ok, false);
  assert.match(read.message, /more than 20000 rows/);
});

test("exactly 20,000 rows are read", () => {
  const rows = Array.from({ length: D.MAX_ROWS }, () => ["100"]);
  const read = D.read({ headers: ["Amount"], rows }, { amount: 0 });
  assert.equal(read.deals.length, 20000);
});

test("something that is not a table is refused, not thrown on", () => {
  for (const bad of [null, undefined, 5, "text", {}, { headers: [] }, { rows: [] }, { headers: "a", rows: "b" }]) {
    assert.equal(D.read(bad, { amount: 0 }).ok, false);
  }
});

test("a row that is not a list is skipped", () => {
  const read = D.read({ headers: ["Amount"], rows: [["100"], null, "text", ["200"]] }, { amount: 0 });
  assert.equal(read.deals.length, 2);
  assert.equal(read.skipped, 2);
});

test("hostile text in a stage or owner stays text, and a prototype key is just a name", () => {
  const read = readText('Owner,Stage,Amount\n"<img src=x onerror=alert(1)>",__proto__,100\nconstructor,=1+1,200\n');
  assert.deepEqual(read.deals.map((deal) => [deal.owner, deal.stage]), [
    ["<img src=x onerror=alert(1)>", "__proto__"],
    ["constructor", "=1+1"],
  ]);
  assert.deepEqual(read.stages, ["__proto__", "=1+1"]);
  assert.equal({}.polluted, undefined);
});

test("the limits are the ones the page states", () => {
  assert.equal(D.MAX_BYTES, 5 * 1024 * 1024);
  assert.equal(D.MAX_ROWS, 20000);
  assert.equal(D.MAX_STAGES, 30);
  assert.deepEqual(D.FIELDS.map((field) => field.id), ["amount", "stage", "close", "owner", "created", "group", "id"]);
  assert.deepEqual(D.FIELDS.filter((field) => field.required).map((field) => field.id), ["amount"]);
});

// The grouping column.
for (const [headers, at] of [
  [["Amount", "Segment"], 1],
  [["Amount", "Sales Region"], 1],
  [["Territory", "Amount"], 0],
  [["Amount", "Product line"], 1],
  [["Amount", "Industry"], 1],
  [["Amount", "Team"], 1],
  [["Amount", "Steam"], -1],
  [["Amount", "Notes"], -1],
  [["Product amount", "Stage"], -1],
]) {
  test(`the grouping column guessed from ${JSON.stringify(headers)} is ${at}`, () => {
    assert.equal(D.guessColumns(headers).group, at);
  });
}

test("a deal carries its group when a grouping column is picked, and a blank cell is unassigned", () => {
  const read = readText("Amount,Segment\n100,Enterprise\n200,\n300,  \n400,  Mid   market \n");
  assert.equal(read.ok, true);
  assert.equal(read.has.group, true);
  assert.deepEqual(read.deals.map((deal) => deal.group), ["Enterprise", "(unassigned)", "(unassigned)", "Mid market"]);
  assert.equal(D.NO_GROUP, "(unassigned)");
});

test("any column can be the grouping, even one that is already used for something else", () => {
  const parsed = table("Deal,Amount,Stage,Owner\nA,100,Proposal,Avery\nB,200,Discovery,Jordan\n");
  const byStage = D.read(parsed, { amount: 1, stage: 2, owner: 3, group: 2 });
  assert.deepEqual(byStage.deals.map((deal) => [deal.stage, deal.group]), [["Proposal", "Proposal"], ["Discovery", "Discovery"]]);
  const byName = D.read(parsed, { amount: 1, group: 0 });
  assert.deepEqual(byName.deals.map((deal) => deal.group), ["A", "B"]);
  const byAmount = D.read(parsed, { amount: 1, group: 1 });
  assert.deepEqual(byAmount.deals.map((deal) => deal.group), ["100", "200"]);
});

test("without a grouping column a deal has no group at all, so nothing changes for a file read the old way", () => {
  const parsed = table("Amount,Segment\n100,Enterprise\n");
  const read = D.read(parsed, { amount: 0 });
  assert.equal(read.has.group, false);
  assert.equal("group" in read.deals[0], false);
  for (const bad of [5, -2, 1.5, "1", null, NaN]) assert.equal(D.read(parsed, { amount: 0, group: bad }).has.group, false);
});

test("a hostile or very long group name is cut to one plain line, and odd names stay plain text", () => {
  const read = readText('Amount,Segment\n100,"line one\nline two"\n200,' + "x".repeat(500) + "\n300,__proto__\n400,=1+1\n");
  assert.deepEqual(read.deals.map((deal) => deal.group), ["line one line two", "x".repeat(60), "__proto__", "=1+1"]);
  assert.equal({}.polluted, undefined);
});

test("a grouping column with a different value on every row is still read", () => {
  const rows = Array.from({ length: 2000 }, (_, i) => "100,Group " + i).join("\n");
  const read = readText("Amount,Segment\n" + rows + "\n");
  assert.equal(read.ok, true);
  assert.equal(new Set(read.deals.map((deal) => deal.group)).size, 2000);
});

// The deal ID column, and reading an earlier file by the same headers.
for (const [header, guessed] of [
  ["Deal ID", true], ["Opportunity Id", true], ["ID", true], ["Deal", true], ["Opportunity Name", true], ["Opp number", true], ["Deal no.", true],
  ["Name", false], ["Account", false], ["Paid", false], ["Identity", false], ["Deal notes", false],
]) {
  test(`the header ${JSON.stringify(header)} is ${guessed ? "" : "not "}picked as the deal ID`, () => {
    assert.equal(D.guessColumns(["Amount", header]).id, guessed ? 1 : -1);
  });
}

test("the deal ID is the last column guessed, so it never takes a column another field wants", () => {
  assert.deepEqual(D.guessColumns(["Owner ID", "Deal value", "Deal stage", "Deal ID"]), { amount: 1, stage: 2, close: -1, owner: 0, created: -1, group: -1, id: 3 });
});

test("a deal carries its ID only when an ID column is picked, as one clean line", () => {
  const text = "Deal ID,Amount\n  D-1  ,100\n,200\n\"two\nlines\",300\n" + "x".repeat(200) + ",400\n";
  const withId = readText(text);
  assert.equal(withId.has.id, true);
  assert.deepEqual(withId.deals.map((deal) => deal.id), ["D-1", "", "two lines", "x".repeat(60)]);
  const parsed = Csv.parse(text);
  const without = D.read(parsed, { amount: 1 });
  assert.equal(without.has.id, false);
  assert.ok(without.deals.every((deal) => !("id" in deal)));
  assert.deepEqual(without.closed, []);
});

test("rows left out for a closed stage are listed by ID, when an ID column is picked", () => {
  const read = readText("Deal ID,Stage,Amount\nD-1,Proposal,100\nD-2,Closed Won,500\n,Closed Lost,200\nD-4,Lost,60\n");
  assert.equal(read.closedLeftOut, 3);
  assert.deepEqual(read.closed, [{ id: "D-2", stage: "Closed Won" }, { id: "D-4", stage: "Lost" }]);
  assert.deepEqual(readText("Stage,Amount\nClosed Won,500\nProposal,1\n").closed, []);
});

test("an earlier file is read by the columns with the same headers, wherever they sit", () => {
  const headers = ["Deal ID", "Owner", "Stage", "Amount", "Close date", "Created date", "Segment"];
  const mapping = D.guessColumns(headers);
  assert.deepEqual(D.sameColumns(headers, mapping, ["Created Date", " amount ", "Extra", "STAGE", "deal id", "Close date", "Owner", "Segment"]), {
    mapping: { amount: 1, stage: 3, close: 5, owner: -1, created: 0, group: -1, id: 4 },
    missing: [],
  });
  assert.deepEqual(D.sameColumns(headers, mapping, ["Deal ID", "Amount"]), {
    mapping: { amount: 1, stage: -1, close: -1, owner: -1, created: -1, group: -1, id: 0 },
    missing: ["stage", "close", "created"],
  });
  // A field with no column picked in the first file is not looked for in the second.
  assert.deepEqual(D.sameColumns(headers, { amount: 3 }, ["Amount", "Stage"]).missing, []);
  assert.deepEqual(D.sameColumns(headers, mapping, ["x"]).missing, ["id", "amount", "stage", "close", "created"]);
});

test("matching headers copes with input that is not a list of text", () => {
  const none = { amount: -1, stage: -1, close: -1, owner: -1, created: -1, group: -1, id: -1 };
  for (const bad of [null, undefined, "x", 5, {}]) {
    assert.deepEqual(D.sameColumns(bad, { amount: 0 }, ["Amount"]), { mapping: none, missing: [] });
    assert.deepEqual(D.sameColumns(["Amount"], { amount: 0 }, bad), { mapping: none, missing: [] });
  }
  assert.deepEqual(D.sameColumns(["Amount"], { amount: 0 }, [5, null, {}]).missing, ["amount"]);
  assert.deepEqual(D.sameColumns([null], { amount: 0 }, [null]).missing, ["amount"]);
  assert.deepEqual(D.sameColumns(["Amount"], { amount: 7, id: "0", stage: -3 }, ["Amount"]), { mapping: none, missing: [] });
  assert.deepEqual(D.sameColumns(["__proto__"], { amount: 0 }, ["constructor", "__proto__"]).mapping.amount, 1);
});
