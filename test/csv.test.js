// Tests for reading and writing CSV text, in csv.js.
const test = require("node:test");
const assert = require("node:assert/strict");

const Csv = require("../csv.js");

test("reads a plain file into headers and rows", () => {
  const table = Csv.parse("Amount,Stage\n100,Proposal\n200,Discovery\n");
  assert.equal(table.ok, true);
  assert.deepEqual(table.headers, ["Amount", "Stage"]);
  assert.deepEqual(table.rows, [["100", "Proposal"], ["200", "Discovery"]]);
  assert.equal(table.truncated, false);
});

test("reads Windows line endings and old Mac line endings the same way", () => {
  const unix = Csv.parse("a,b\n1,2\n3,4\n").rows;
  assert.deepEqual(Csv.parse("a,b\r\n1,2\r\n3,4\r\n").rows, unix);
  assert.deepEqual(Csv.parse("a,b\r1,2\r3,4\r").rows, unix);
  assert.deepEqual(Csv.parse("a,b\n1,2\n3,4").rows, unix);
});

test("reads quoted cells with commas, doubled quotes and line breaks", () => {
  const table = Csv.parse('Amount,Stage\n"12,500","Said ""yes"""\n"1","two\nlines"\n');
  assert.deepEqual(table.rows, [["12,500", 'Said "yes"'], ["1", "two\nlines"]]);
});

for (const [name, delimiter] of [["semicolons", ";"], ["tabs", "\t"], ["pipes", "|"]]) {
  test(`works out that a file uses ${name}`, () => {
    const table = Csv.parse(["Amount", "Stage"].join(delimiter) + "\n" + ["100", "Proposal"].join(delimiter) + "\n");
    assert.equal(table.delimiter, delimiter);
    assert.deepEqual(table.rows, [["100", "Proposal"]]);
  });
}

test("drops a byte order mark and skips blank lines", () => {
  const table = Csv.parse("\ufeffAmount,Stage\n\n100,Proposal\n , \n200,Won\n");
  assert.deepEqual(table.headers, ["Amount", "Stage"]);
  assert.equal(table.rows.length, 2);
});

test("a short row is padded and a long row is cut to the header's width", () => {
  const table = Csv.parse("a,b,c\n1\n1,2,3,4,5\n");
  assert.deepEqual(table.rows, [["1", "", ""], ["1", "2", "3"]]);
});

test("blank and repeated header names are made unique", () => {
  const table = Csv.parse("Amount,,amount\n1,2,3\n");
  assert.deepEqual(table.headers, ["Amount", "Column 2", "amount (2)"]);
});

test("stops at the row cap and says so", () => {
  const text = "a\n" + Array.from({ length: 50 }, (_, i) => String(i)).join("\n") + "\n";
  const table = Csv.parse(text, { maxRows: 10 });
  assert.equal(table.rows.length, 10);
  assert.equal(table.truncated, true);
  assert.equal(Csv.parse(text, { maxRows: 50 }).truncated, false);
});

for (const [name, text, message] of [
  ["an empty file", "", "That file is empty."],
  ["only blank lines", "\n\n  \n", "That file is empty."],
  ["a header and nothing else", "Amount,Stage\n", "That file has a header row but no records."],
  ["a file with a zero byte", "PK\u0000\u0003", "That does not look like a CSV file. Export your open deals as CSV and try again."],
]) {
  test(`${name} is refused with a plain message`, () => {
    assert.deepEqual(Csv.parse(text), { ok: false, message });
  });
}

test("something that is not text is refused, not thrown on", () => {
  for (const bad of [null, undefined, 5, {}, []]) assert.equal(Csv.parse(bad).ok, false);
});

test("a quote that never closes does not hang or throw", () => {
  const table = Csv.parse('a,b\n1,"never closed\n2,3\n4,5\n');
  assert.equal(table.ok, true);
  assert.equal(table.rows.length, 1);
});

for (const [name, value, expected] of [
  ["an equals sign", "=1+1", "'=1+1"],
  ["a plus sign", "+1", "'+1"],
  ["a minus sign", "-1", "'-1"],
  ["an at sign", "@SUM(A1)", "'@SUM(A1)"],
  ["a tab", "\t=1", "'\t=1"],
  ["a carriage return", "\r=1", "'\r=1"],
  ["a command", "=cmd|' /C calc'!A0", "'=cmd|' /C calc'!A0"],
]) {
  test(`a text cell that starts with ${name} gets a leading apostrophe`, () => {
    assert.equal(Csv.safeCell(value), expected);
  });
}

test("a real number is written as it is, even when negative", () => {
  assert.equal(Csv.safeCell(-88600), "-88600");
  assert.equal(Csv.safeCell(4), "4");
  assert.equal(Csv.safeCell(2.01), "2.01");
});

test("a number that is not finite is treated as text", () => {
  assert.equal(Csv.safeCell(NaN), "NaN");
  assert.equal(Csv.safeCell(-Infinity), "'-Infinity");
});

test("ordinary text, blanks and missing values are left alone", () => {
  assert.equal(Csv.safeCell("Proposal"), "Proposal");
  assert.equal(Csv.safeCell(""), "");
  assert.equal(Csv.safeCell(null), "");
  assert.equal(Csv.safeCell(undefined), "");
  assert.equal(Csv.safeCell("a=b"), "a=b");
});

test("serialize quotes commas, quotes and line breaks, and neutralizes every cell", () => {
  const text = Csv.serialize([
    ["Stage", "Weighted"],
    ['=HYPERLINK("http://bad.example")', 100],
    ["a,b", "two\nlines"],
  ]);
  assert.equal(text, 'Stage,Weighted\r\n"\'=HYPERLINK(""http://bad.example"")",100\r\n"a,b","two\nlines"');
});

test("what serialize writes, parse reads back", () => {
  const rows = [["Stage", "Note"], ["Proposal", 'He said "go", then left'], ["Won", "line one\nline two"]];
  const table = Csv.parse(Csv.serialize(rows));
  assert.deepEqual([table.headers].concat(table.rows), rows);
});
