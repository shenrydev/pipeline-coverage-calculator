// Turns the rows of a deals file into a clean list of open deals. Pure: text
// in, data out, no DOM and no network. A row that cannot be read is counted
// and skipped. Nothing here can throw on a bad file.
(function (root) {
  "use strict";

  var MAX_BYTES = 5 * 1024 * 1024;
  var MAX_ROWS = 20000;
  var MAX_STAGES = 30;
  // The longest a stage or owner name may be. The rest is cut off.
  var MAX_NAME = 60;
  var MAX_AMOUNT = 1e12;
  var NO_STAGE = "(no stage)";
  var NO_OWNER = "(no owner)";
  // The group a deal falls in when its cell in the grouping column is blank.
  var NO_GROUP = "(unassigned)";
  var DAY_MS = 86400000;
  var MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

  // The seven columns the page can use. Only the amount is required. The
  // sixth is a grouping the person picks: any column, such as segment, region
  // or product. The last is the deal's own ID, which is only used to match a
  // deal with itself in an earlier file.
  var FIELDS = [
    { id: "amount", label: "Amount", required: true, guess: /amount|value|\barr\b|\bacv\b|\btcv\b|revenue|deal size/i },
    { id: "stage", label: "Stage", required: false, guess: /stage|status|phase/i },
    { id: "close", label: "Close date", required: false, guess: /clos/i },
    { id: "owner", label: "Owner", required: false, guess: /owner|\brep\b|assigned|seller|account exec/i },
    { id: "created", label: "Created date", required: false, guess: /creat|opened|date added/i },
    { id: "group", label: "Group by", required: false, guess: /segment|region|territor|product|industry|vertical|\bteam\b/i },
    { id: "id", label: "Deal ID", required: false, guess: /\bid\b|^\s*(deal|opportunity|opp)( name| number| no\.?)?\s*$/i },
  ];

  // A stage with one of these words is a closed deal, not open pipeline.
  var CLOSED_STAGE = /\b(closed|won|lost)\b/i;

  // Reads an amount as typed or exported: "$12,500.00", "12 500", "1.250,50".
  // Returns a number, null for a blank cell, or NaN for text that is not a
  // plain amount of zero or more.
  function parseAmount(value) {
    if (typeof value === "number") return isFinite(value) && value >= 0 && value <= MAX_AMOUNT ? value : NaN;
    if (typeof value !== "string") return null;
    var text = value.replace(/[\s\u00a0\u202f']/g, "");
    if (text === "") return null;
    if (text.length > 40) return NaN;
    // A currency sign or a three letter code may sit at either end.
    text = text.replace(/^(?:[A-Z]{1,3})?[$\u20ac\u00a3\u00a5]?/, "").replace(/[$\u20ac\u00a3\u00a5]?(?:[A-Z]{3})?$/, "");
    if (!/^[\d.,]+$/.test(text) || !/\d/.test(text)) return NaN;
    var lastDot = text.lastIndexOf(".");
    var lastComma = text.lastIndexOf(",");
    var plain;
    if (lastDot !== -1 && lastComma !== -1) {
      // Both are there: the one that comes last is the decimal mark.
      var decimal = lastDot > lastComma ? "." : ",";
      var group = decimal === "." ? "," : ".";
      var pieces = text.split(decimal);
      if (pieces.length !== 2) return NaN;
      plain = pieces[0].split(group).join("") + "." + pieces[1];
    } else if (lastComma !== -1) {
      if (/^\d{1,3}(,\d{3})+$/.test(text)) plain = text.split(",").join("");
      else if (/^\d+,\d{1,2}$/.test(text)) plain = text.replace(",", ".");
      else return NaN;
    } else if (lastDot !== -1) {
      if (/^\d{1,3}(\.\d{3}){2,}$/.test(text)) plain = text.split(".").join("");
      else if (/^\d*\.\d*$/.test(text)) plain = text;
      else return NaN;
    } else plain = text;
    var number = Number(plain);
    return isFinite(number) && number >= 0 && number <= MAX_AMOUNT ? number : NaN;
  }

  // The day number of a real calendar date between 1990 and 2100, or NaN.
  function toDay(year, month, day) {
    if (!(year >= 1990 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31)) return NaN;
    var ms = Date.UTC(year, month - 1, day);
    var check = new Date(ms);
    if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return NaN;
    return Math.round(ms / DAY_MS);
  }

  function monthFromName(name) {
    var index = MONTHS.indexOf(name.slice(0, 3).toLowerCase());
    return index === -1 ? NaN : index + 1;
  }

  // Reads a date as a day number counted from 1 January 1970. Returns null
  // for a blank cell and NaN for text that is not a date. `dayFirst` settles
  // dates such as 03/04/2027. A time after the date is ignored.
  function parseDate(value, dayFirst) {
    if (typeof value !== "string") return null;
    var text = value.trim();
    if (text === "") return null;
    if (text.length > 40) return NaN;
    var m = text.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:[T ].*)?$/);
    if (m) return toDay(Number(m[1]), Number(m[2]), Number(m[3]));
    m = text.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})(?:[T ,].*)?$/);
    if (m) {
      var year = Number(m[3]);
      if (m[3].length === 2) year += 2000;
      return dayFirst ? toDay(year, Number(m[2]), Number(m[1])) : toDay(year, Number(m[1]), Number(m[2]));
    }
    m = text.match(/^(\d{1,2})[ -]([A-Za-z]{3,9})\.?[ ,-]+(\d{4})$/);
    if (m) return toDay(Number(m[3]), monthFromName(m[2]), Number(m[1]));
    m = text.match(/^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})$/);
    if (m) return toDay(Number(m[3]), monthFromName(m[1]), Number(m[2]));
    return NaN;
  }

  // Looks at dates written as two short numbers and a year. Returns
  // { dayFirst, settled }: settled is false when no date in the list shows
  // which number is the day, so month first is assumed.
  function detectDayFirst(values) {
    var dayFirst = false;
    var monthFirst = false;
    var seen = false;
    for (var i = 0; i < values.length; i++) {
      var m = typeof values[i] === "string" ? values[i].trim().match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})(?:[T ,].*)?$/) : null;
      if (!m) continue;
      seen = true;
      if (Number(m[1]) > 12) dayFirst = true;
      if (Number(m[2]) > 12) monthFirst = true;
    }
    if (dayFirst && !monthFirst) return { dayFirst: true, settled: true };
    return { dayFirst: false, settled: !seen || (monthFirst && !dayFirst) };
  }

  // A stage or owner name: one line, trimmed, cut to a fixed length.
  function cleanName(value, fallback) {
    var text = typeof value === "string" ? value : "";
    text = text.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
    if (text.length > MAX_NAME) {
      text = text.slice(0, MAX_NAME);
      var last = text.charCodeAt(text.length - 1);
      if (last >= 0xd800 && last <= 0xdbff) text = text.slice(0, -1);
      text = text.trim();
    }
    return text === "" ? fallback : text;
  }

  // Picks a column for each field from the header names. Returns the column
  // position for each field, or -1 when no header fits. No column is used twice.
  function guessColumns(headers) {
    var mapping = {};
    var used = {};
    FIELDS.forEach(function (field) {
      mapping[field.id] = -1;
      if (!Array.isArray(headers)) return;
      for (var i = 0; i < headers.length; i++) {
        if (used[i] || typeof headers[i] !== "string") continue;
        if (field.guess.test(headers[i])) {
          mapping[field.id] = i;
          used[i] = true;
          break;
        }
      }
    });
    return mapping;
  }

  function column(mapping, id, width) {
    var value = mapping ? mapping[id] : -1;
    return typeof value === "number" && value >= 0 && value < width && Math.floor(value) === value ? value : -1;
  }

  // The columns of a second file that carry the same headers as the columns
  // picked in the first, so an earlier export is read the same way as the one
  // loaded now. Capitals and spaces around a header do not matter. Returns
  // { mapping, missing }: `missing` lists the fields whose header the second
  // file does not have. The grouping and the owner are not looked for,
  // because nothing is compared by them.
  var COMPARED = ["id", "amount", "stage", "close", "created"];
  function sameColumns(headers, mapping, otherHeaders) {
    var out = { mapping: {}, missing: [] };
    FIELDS.forEach(function (field) {
      out.mapping[field.id] = -1;
    });
    if (!Array.isArray(headers) || !Array.isArray(otherHeaders)) return out;
    var key = function (value) {
      return typeof value === "string" ? value.trim().toLowerCase() : null;
    };
    COMPARED.forEach(function (id) {
      var at = column(mapping, id, headers.length);
      if (at === -1) return;
      var wanted = key(headers[at]);
      var found = -1;
      for (var i = 0; i < otherHeaders.length && found === -1; i++) if (wanted !== null && key(otherHeaders[i]) === wanted) found = i;
      if (found === -1) out.missing.push(id);
      else out.mapping[id] = found;
    });
    return out;
  }

  // Reads the rows of a parsed table into deals.
  //   table    { headers, rows } from csv.js
  //   mapping  the column position for each field, -1 for none
  //   options  { dateOrder: "auto" | "mdy" | "dmy" }
  // Returns { ok: false, message } or
  //   { ok, deals, rows, skipped, skippedBy, closedLeftOut, closed, stages,
  //     dayFirst, datesSettled, has: { stage, close, owner, created, group, id } }
  // A deal is { row, amount, stage, owner, closeDay, createdDay }, with a
  // `group` as well when a grouping column is picked and an `id` when a deal
  // ID column is. `row` is the line in the file, counting the header as line
  // 1. `amount` is null when the cell was blank. `closed` lists the ID and
  // the stage of each row left out for being in a closed, won or lost stage,
  // when a deal ID column is picked, so a comparison can say where a deal
  // went.
  function read(table, mapping, options) {
    if (!table || !Array.isArray(table.headers) || !Array.isArray(table.rows))
      return { ok: false, message: "There are no deals to read." };
    var width = table.headers.length;
    var at = {};
    FIELDS.forEach(function (field) {
      at[field.id] = column(mapping, field.id, width);
    });
    if (at.amount === -1) return { ok: false, message: "Pick the column that holds the deal amount." };
    if (table.rows.length > MAX_ROWS)
      return { ok: false, message: "That is more than " + MAX_ROWS + " rows. Export open deals only and try again." };

    var order = options && options.dateOrder;
    var detected = { dayFirst: false, settled: true };
    if (order === "dmy") detected = { dayFirst: true, settled: true };
    else if (order !== "mdy") {
      var dates = [];
      table.rows.forEach(function (row) {
        if (!Array.isArray(row)) return;
        if (at.close !== -1) dates.push(row[at.close]);
        if (at.created !== -1) dates.push(row[at.created]);
      });
      detected = detectDayFirst(dates);
    }

    var deals = [];
    var skippedBy = { amount: 0, close: 0, created: 0 };
    var closedLeftOut = 0;
    var closed = [];
    var stages = [];
    var seenStage = new Set();
    for (var i = 0; i < table.rows.length; i++) {
      var row = table.rows[i];
      if (!Array.isArray(row)) {
        skippedBy.amount++;
        continue;
      }
      var stage = at.stage === -1 ? NO_STAGE : cleanName(row[at.stage], NO_STAGE);
      if (at.stage !== -1 && CLOSED_STAGE.test(stage)) {
        closedLeftOut++;
        var closedId = at.id === -1 ? "" : cleanName(row[at.id], "");
        if (closedId !== "") closed.push({ id: closedId, stage: stage });
        continue;
      }
      var amount = parseAmount(row[at.amount]);
      if (amount !== null && isNaN(amount)) {
        skippedBy.amount++;
        continue;
      }
      var closeDay = at.close === -1 ? null : parseDate(row[at.close], detected.dayFirst);
      if (closeDay !== null && isNaN(closeDay)) {
        skippedBy.close++;
        continue;
      }
      var createdDay = at.created === -1 ? null : parseDate(row[at.created], detected.dayFirst);
      if (createdDay !== null && isNaN(createdDay)) {
        skippedBy.created++;
        continue;
      }
      if (!seenStage.has(stage)) {
        seenStage.add(stage);
        stages.push(stage);
        if (stages.length > MAX_STAGES)
          return {
            ok: false,
            message: "The stage column has more than " + MAX_STAGES + " different values. Check that the right column is picked.",
          };
      }
      var deal = {
        row: i + 2,
        amount: amount,
        stage: stage,
        owner: at.owner === -1 ? NO_OWNER : cleanName(row[at.owner], NO_OWNER),
        closeDay: closeDay,
        createdDay: createdDay,
      };
      if (at.group !== -1) deal.group = cleanName(row[at.group], NO_GROUP);
      if (at.id !== -1) deal.id = cleanName(row[at.id], "");
      deals.push(deal);
    }
    return {
      ok: true,
      deals: deals,
      rows: table.rows.length,
      skipped: skippedBy.amount + skippedBy.close + skippedBy.created,
      skippedBy: skippedBy,
      closedLeftOut: closedLeftOut,
      closed: closed,
      stages: stages,
      dayFirst: detected.dayFirst,
      datesSettled: detected.settled,
      has: { stage: at.stage !== -1, close: at.close !== -1, owner: at.owner !== -1, created: at.created !== -1, group: at.group !== -1, id: at.id !== -1 },
    };
  }

  var api = {
    MAX_BYTES: MAX_BYTES,
    MAX_ROWS: MAX_ROWS,
    MAX_STAGES: MAX_STAGES,
    MAX_NAME: MAX_NAME,
    MAX_AMOUNT: MAX_AMOUNT,
    NO_STAGE: NO_STAGE,
    NO_OWNER: NO_OWNER,
    NO_GROUP: NO_GROUP,
    FIELDS: FIELDS,
    parseAmount: parseAmount,
    parseDate: parseDate,
    detectDayFirst: detectDayFirst,
    cleanName: cleanName,
    guessColumns: guessColumns,
    sameColumns: sameColumns,
    read: read,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PipelineCoverageDeals = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
