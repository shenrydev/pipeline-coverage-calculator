// Reads the inputs and the deals file, runs the math in coverage.js, and
// writes the result to the page. Nothing here stores or sends anything.
(function () {
  "use strict";

  var F = window.PipelineCoverageFormat;
  var Csv = window.PipelineCoverageCsv;
  var Deals = window.PipelineCoverageDeals;
  var Calc = window.PipelineCoverageCalc;
  var Share = window.PipelineCoverageShare;
  var Report = window.PipelineCoverageReport;
  var Chart = window.PipelineCoverageChart;
  var Sample = window.PipelineCoverageSample;

  var CSV_NAME = "pipeline-coverage-results.csv";

  // The quick numbers: the field's id, and the most it may be.
  var NUMBER_FIELDS = [
    ["target", Calc.MAX_MONEY],
    ["closed", Calc.MAX_MONEY],
    ["open", Calc.MAX_MONEY],
    ["winRate", 100],
    ["cycleDays", Calc.MAX_DAYS],
    ["daysLeft", Calc.MAX_DAYS],
    ["avgDeal", Calc.MAX_MONEY],
    ["slip", 100],
    ["periodDays", Calc.MAX_DAYS],
    ["nextTarget", Calc.MAX_MONEY],
  ];

  // What is loaded from a deals file. All of it lives only in this page.
  var state = {
    table: null,
    read: null,
    isExample: false,
    // What was typed for each stage and each owner, by name.
    stageRates: new Map(),
    stageSlips: new Map(),
    ownerTargets: new Map(),
    groupTargets: new Map(),
    stageCells: [],
    ownerCells: [],
    groupCells: [],
    // What was typed for each month of the period, by a key such as 2027-03.
    monthTargets: new Map(),
    monthCells: [],
    monthKeys: "",
    // An earlier file of the same deals, to compare with. It lives only in
    // this page too.
    earlierTable: null,
    earlier: null,
  };
  var lastResult = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function empty(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function cell(row, text, head) {
    var node = make(head ? "th" : "td", "", text);
    if (head) node.setAttribute("scope", "row");
    row.appendChild(node);
    return node;
  }

  function currency() {
    var value = byId("currency").value;
    return Share.CURRENCIES.indexOf(value) === -1 ? "USD" : value;
  }

  function money(value) {
    return value === null ? Report.NEEDS_MORE : F.money(value, currency());
  }

  // Today's date on this device, as a day number.
  function today() {
    var now = new Date();
    return F.dayNumber(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }

  function showError(id, text) {
    var node = byId(id);
    node.textContent = text;
    node.hidden = text === "";
  }

  // One quick number as typed. Returns a number, or null when the field is
  // blank or does not hold a number of zero or more.
  function readNumber(id, max) {
    var value = Deals.parseAmount(byId(id).value);
    var message = "";
    if (value !== null && isNaN(value)) {
      message = "Use a number of zero or more.";
      value = null;
    } else if (value !== null && value > max) {
      message = max === 100 ? "Use a percent from 0 to 100." : "That is more than this tool can use.";
      value = null;
    }
    showError(id + "-error", message);
    return value;
  }

  // The as of date: what the date field holds, or today when it is empty.
  function asOfDay() {
    var day = Deals.parseDate(byId("asOf").value, false);
    return day === null || isNaN(day) ? today() : day;
  }

  function readInputs() {
    var inputs = { asOfDay: asOfDay() };
    NUMBER_FIELDS.forEach(function (field) {
      inputs[field[0]] = readNumber(field[0], field[1]);
    });
    // Typed beside the deals, and never part of a link.
    inputs.agingDays = readNumber("agingDays", Calc.MAX_DAYS);
    return inputs;
  }

  // What was typed in a table of inputs, as numbers. A blank or a value
  // that is not a number is left out, so the default applies.
  function typedNumbers(texts, max) {
    var numbers = new Map();
    var bad = false;
    texts.forEach(function (text, name) {
      var value = Deals.parseAmount(text);
      if (value === null) return;
      if (isNaN(value) || value > max) bad = true;
      else numbers.set(name, value);
    });
    return { numbers: numbers, bad: bad };
  }

  function loaded() {
    if (!state.read) return null;
    var rates = typedNumbers(state.stageRates, 100);
    var slips = typedNumbers(state.stageSlips, 100);
    var problems = [];
    if (rates.bad) problems.push("A stage win rate must be a percent from 0 to 100. The overall win rate is used for that stage.");
    if (slips.bad) problems.push("A stage push out percent must be from 0 to 100. The overall percent is used for that stage.");
    showError("stage-rates-error", problems.join(" "));
    return {
      deals: state.read.deals,
      stageRates: rates.numbers,
      stageSlips: slips.numbers,
      ownerTargets: typedNumbers(state.ownerTargets, Calc.MAX_MONEY).numbers,
      hasOwner: state.read.has.owner,
      hasClose: state.read.has.close,
      groupTargets: typedNumbers(state.groupTargets, Calc.MAX_MONEY).numbers,
      hasGroup: state.read.has.group,
      groupLabel: groupLabel(),
      hasCreated: state.read.has.created,
      monthTargets: typedNumbers(state.monthTargets, Calc.MAX_MONEY).numbers,
      nowClosed: state.read.closed,
      earlier: state.earlier
        ? {
            deals: state.earlier.deals,
            closed: readNumber("earlierClosed", Calc.MAX_MONEY),
            hasStage: state.read.has.stage && state.earlier.has.stage,
            hasClose: state.read.has.close && state.earlier.has.close,
            idLabel: headerOf("id", "Deal ID"),
          }
        : null,
    };
  }

  // A number input that sits in a table, with a label only screen readers see.
  function tableInput(id, labelText, texts, name) {
    var wrap = make("td");
    var label = make("label", "sr-only", labelText);
    label.setAttribute("for", id);
    var input = make("input", "table-input");
    input.type = "text";
    input.id = id;
    input.inputMode = "decimal";
    input.maxLength = 24;
    input.autocomplete = "off";
    input.value = texts.has(name) ? texts.get(name) : "";
    input.addEventListener("input", function () {
      texts.set(name, input.value);
      render();
    });
    wrap.appendChild(label);
    wrap.appendChild(input);
    return { cell: wrap, input: input };
  }

  // The editable table of stage win rates. Built once for each set of deals,
  // so typing in it does not move the cursor.
  function buildStageInputs(result) {
    var body = byId("stage-rate-rows");
    empty(body);
    state.stageCells = result.stages.map(function (stage, index) {
      var row = make("tr");
      cell(row, stage.name, true);
      var count = cell(row, "");
      var amount = cell(row, "");
      var field = tableInput("stage-rate-" + index, "Win rate for the stage " + stage.name + ", in percent", state.stageRates, stage.name);
      row.appendChild(field.cell);
      var slipField = tableInput("stage-slip-" + index, "Percent expected to push out for the stage " + stage.name, state.stageSlips, stage.name);
      row.appendChild(slipField.cell);
      body.appendChild(row);
      return { count: count, amount: amount, input: field.input, slipInput: slipField.input };
    });
  }

  function buildOwnerInputs(result) {
    var body = byId("owner-rows");
    empty(body);
    state.ownerCells = result.owners.map(function (owner, index) {
      var row = make("tr");
      cell(row, owner.lumped ? owner.name + " (" + F.count(owner.lumped) + ")" : owner.name, true);
      var cells = { count: cell(row, ""), usable: cell(row, ""), weighted: cell(row, ""), input: null, share: null };
      if (owner.lumped) cells.share = cell(row, "");
      else {
        var field = tableInput("owner-target-" + index, "Amount still to close for " + owner.name, state.ownerTargets, owner.name);
        row.appendChild(field.cell);
        cells.input = field.input;
      }
      cells.coverage = cell(row, "");
      cells.gap = cell(row, "");
      body.appendChild(row);
      return cells;
    });
  }

  // The name of the column picked for a field, as the header row has it.
  function headerOf(field, fallback) {
    var at = Number(byId("col-" + field).value);
    var headers = state.table ? state.table.headers : [];
    return Deals.cleanName(at >= 0 ? headers[at] : "", fallback);
  }

  // The name of the column picked to group by.
  function groupLabel() {
    return headerOf("group", "Group");
  }

  // One row for each group, with a field for what the group still has to
  // close. Built once for each set of deals and each grouping column.
  function buildGroupInputs(result) {
    var body = byId("group-rows");
    empty(body);
    state.groupCells = result.groups.map(function (group, index) {
      var row = make("tr");
      cell(row, group.lumped ? group.name + " (" + F.count(group.lumped) + ")" : group.name, true);
      var cells = { count: cell(row, ""), usable: cell(row, ""), weighted: cell(row, ""), input: null };
      if (group.lumped) cell(row, "");
      else {
        var field = tableInput("group-target-" + index, "Amount still to close for " + group.name, state.groupTargets, group.name);
        row.appendChild(field.cell);
        cells.input = field.input;
      }
      cells.coverage = cell(row, "");
      cells.gap = cell(row, "");
      body.appendChild(row);
      return cells;
    });
  }

  function renderGroups(result) {
    byId("group-results").hidden = !result.hasGroups;
    if (!result.hasGroups) return;
    if (state.groupCells.length !== result.groups.length) buildGroupInputs(result);
    byId("groups-title").textContent = "By " + result.groupLabel;
    byId("group-heading").textContent = result.groupLabel;
    byId("groups-note").textContent = Report.groupNote(result, currency(), F);
    result.groups.forEach(function (group, index) {
      var cells = state.groupCells[index];
      cells.count.textContent = F.count(group.count);
      cells.usable.textContent = money(group.usableAmount);
      cells.weighted.textContent = money(group.weighted);
      cells.coverage.textContent = group.coverage === null ? "" : F.ratio(group.coverage);
      cells.gap.textContent = group.target === null ? "" : money(group.gap);
    });
  }

  // One row for each month of the period, with a field for what the month
  // still has to close. Built again when the months change, and not while
  // typing in it. The key of a month is made from numbers, never from a file.
  function buildMonthInputs(result) {
    var body = byId("month-rows");
    empty(body);
    state.monthCells = result.months.rows.map(function (month, index) {
      var row = make("tr");
      var label = Report.monthLabel(month, F);
      cell(row, label, true);
      var cells = { count: cell(row, ""), usable: cell(row, ""), weighted: cell(row, ""), input: null };
      if (month.kind !== "month") cell(row, "");
      else {
        var field = tableInput("month-target-" + index, "Amount still to close in " + label, state.monthTargets, month.key);
        row.appendChild(field.cell);
        cells.input = field.input;
      }
      cells.coverage = cell(row, "");
      cells.gap = cell(row, "");
      body.appendChild(row);
      return cells;
    });
  }

  function renderMonths(result, code) {
    byId("months-note").textContent = Report.monthNote(result, code, F);
    var on = Boolean(result.months) && !result.months.tooMany;
    byId("months-wrap").hidden = !on;
    if (!on) return;
    var keys = result.months.rows.map(function (month) {
      return Report.monthLabel(month, F);
    }).join("|");
    if (state.monthKeys !== keys) {
      state.monthKeys = keys;
      buildMonthInputs(result);
    }
    Report.monthRows(result, code, F).forEach(function (texts, index) {
      var cells = state.monthCells[index];
      cells.count.textContent = texts[1];
      cells.usable.textContent = texts[2];
      cells.weighted.textContent = texts[3];
      cells.coverage.textContent = texts[5];
      cells.gap.textContent = texts[6];
    });
  }

  // Days open for the deals, by stage and deal by deal.
  function renderAging(result, code) {
    byId("aging-note").textContent = Report.agingNote(result, code, F);
    var on = Boolean(result.aging) && result.aging.dated.count > 0;
    byId("aging-wrap").hidden = !on;
    if (!on) return;
    fillRows("aging-stage-rows", Report.agingStageRows(result, code, F));
    fillRows("aging-deal-rows", Report.agingDealRows(result, code, F));
    byId("aging-more").textContent = Report.agingMore(result, F);
  }

  // What changed since the earlier file. Hidden until one is loaded.
  function renderCompare(result, code) {
    byId("compare-results").hidden = !result.compare;
    if (!result.compare) return;
    byId("compare-note").textContent = Report.compareNote(result, code, F);
    byId("compare-totals-note").textContent = Report.compareTotalsNote(result, code, F);
    fillRows("compare-total-rows", Report.compareTotalRows(result, code, F).map(function (row) {
      return [row.label, row.earlier, row.now, row.change];
    }));
    fillRows("compare-kind-rows", Report.compareKindRows(result, code, F).map(function (row) {
      return [row.label, F.count(row.count), row.text, row.detail];
    }));
    fillRows("compare-bridge-rows", Report.compareBridgeRows(result, code, F).map(function (row) {
      return [row.label, row.text];
    }));
    var changed = Report.compareDealRows(result, code, F);
    byId("compare-deal-wrap").hidden = changed.length === 0;
    fillRows("compare-deal-rows", changed);
    byId("compare-more").textContent = Report.compareMore(result, F);
  }

  // The table of stage inputs sits with the deals, above the results. It is
  // filled as soon as deals are read, whether or not a target is typed yet.
  function renderStageInputs(result) {
    if (result.mode !== "deals") return;
    if (state.stageCells.length !== result.stages.length) buildStageInputs(result);
    var overall = result.inputs.winRate;
    result.stages.forEach(function (stage, index) {
      var cells = state.stageCells[index];
      cells.count.textContent = F.count(stage.count);
      cells.amount.textContent = money(stage.amount);
      cells.input.placeholder = overall === null ? "" : String(overall);
      cells.slipInput.placeholder = result.inputs.slip === null ? "0" : String(result.inputs.slip);
    });
    byId("stage-rates-note").textContent =
      (state.isExample
        ? "These win rates are made-up examples. Replace them with your own. A stage left blank uses your overall win rate."
        : "A stage left blank uses your overall win rate. Type your own rate for each stage, from 0 to 100.") +
      " The push out column is your own what-if. A stage left blank there uses the overall percent.";
  }

  function renderDeals(result) {
    var on = result.mode === "deals";
    byId("deal-results").hidden = !on;
    if (!on) return;
    if (state.ownerCells.length !== result.owners.length) buildOwnerInputs(result);

    var stageBody = byId("stage-rows");
    empty(stageBody);
    result.stages.forEach(function (stage) {
      var row = make("tr");
      cell(row, stage.name, true);
      cell(row, F.count(stage.count));
      cell(row, money(stage.amount));
      cell(row, money(stage.usableAmount));
      cell(row, stage.rate === null ? Report.NEEDS_MORE : Report.percentText(stage.rate, F) + (stage.rateIsOwn ? "" : " (overall)"));
      cell(row, money(stage.weighted));
      stageBody.appendChild(row);
    });
    byId("late-note").textContent = Report.lateNote(result, currency(), F);

    byId("next-note").textContent = Report.nextNote(result, currency(), F);
    byId("next-wrap").hidden = !result.next;
    fillRows("next-rows", Report.nextRows(result, currency(), F).map(function (row) {
      return [row.label, row.text];
    }));
    var nextStages = result.next ? result.next.stages : [];
    byId("next-stage-wrap").hidden = nextStages.length === 0;
    fillRows("next-stage-rows", nextStages.map(function (stage) {
      return [stage.name, F.count(stage.count), money(stage.amount), stage.rate === null ? Report.NEEDS_MORE : Report.percentText(stage.rate, F), money(stage.weighted)];
    }));

    var flags = result.flags;
    var parts = [];
    if (flags.pastClose.count > 0)
      parts.push(F.plural(flags.pastClose.count, "deal", "deals") + " worth " + money(flags.pastClose.amount) + " with a close date that has passed");
    if (flags.noCloseDate.count > 0)
      parts.push(F.plural(flags.noCloseDate.count, "deal", "deals") + " worth " + money(flags.noCloseDate.amount) + " with no close date");
    if (flags.noAmount.count > 0) parts.push(F.plural(flags.noAmount.count, "deal", "deals") + " with no amount");
    byId("flags-note").textContent =
      flags.total === 0
        ? "No loaded deal has a close date in the past, a missing close date or a missing amount."
        : parts.join(", ") + ". They stay in usable pipeline, so check them before you trust the figures above.";
    byId("flags-wrap").hidden = flags.total === 0;
    var flagBody = byId("flag-rows");
    empty(flagBody);
    flags.items.forEach(function (item) {
      var row = make("tr");
      cell(row, item.row === null ? "" : String(item.row), true);
      cell(row, item.stage);
      cell(row, item.owner);
      cell(row, item.amount === null ? "None" : money(item.amount));
      cell(row, item.closeDay === null ? "None" : F.date(item.closeDay));
      cell(row, Report.reasonText(item.reasons));
      flagBody.appendChild(row);
    });
    byId("flags-more").textContent = flags.more > 0 ? "And " + F.plural(flags.more, "more deal", "more deals") + " not listed here." : "";

    byId("owner-results").hidden = !result.hasOwners;
    byId("owners-note").textContent = Report.ownerNote(result, currency(), F);
    result.owners.forEach(function (owner, index) {
      var cells = state.ownerCells[index];
      cells.count.textContent = F.count(owner.count);
      cells.usable.textContent = money(owner.usableAmount);
      cells.weighted.textContent = money(owner.weighted);
      var share = owner.target === null || owner.targetIsOwn ? "" : String(Math.round(owner.target));
      if (cells.input) cells.input.placeholder = share;
      else cells.share.textContent = owner.target === null ? "" : money(owner.target);
      cells.coverage.textContent = owner.coverage === null ? "" : F.ratio(owner.coverage);
      cells.gap.textContent = money(owner.gap);
    });
    renderGroups(result);
    renderMonths(result, currency());
    renderAging(result, currency());
    renderCompare(result, currency());
  }

  // Replaces the rows of a table body. Each row is a list of plain text
  // cells, and the first cell is the row's heading.
  function fillRows(id, rows) {
    var body = byId(id);
    empty(body);
    rows.forEach(function (texts) {
      var row = make("tr");
      texts.forEach(function (text, index) {
        cell(row, text, index === 0);
      });
      body.appendChild(row);
    });
  }

  // Coverage needed, worked backwards: one column for the overall win rate
  // and one more for the stage rates when any is typed.
  function renderNeeded(result, code) {
    var columns = Report.neededColumns(result);
    byId("needed-note").textContent = Report.neededNote(result, F);
    byId("needed-wrap").hidden = columns.length === 0;
    var head = byId("needed-head");
    empty(head);
    ["Measure"].concat(columns.map(function (column) {
      return column.heading;
    })).forEach(function (text) {
      var node = make("th", "", text);
      node.setAttribute("scope", "col");
      head.appendChild(node);
    });
    fillRows("needed-rows", Report.neededRows(result, code, F).map(function (row) {
      return [row.label].concat(row.texts);
    }));
  }

  // The slippage what-if: the two short answers side by side, then the
  // figures behind them. Hidden until a push out percent is typed.
  function renderSlip(result, code) {
    var rows = Report.slipRows(result, code, F);
    byId("slip-results").hidden = rows.length === 0;
    if (rows.length === 0) return;
    var heading = Report.slipHeading(result, F);
    byId("slip-note").textContent = Report.slipNote(result, code, F);
    byId("slip-before").textContent = rows[0].before;
    byId("slip-after").textContent = rows[0].after;
    byId("slip-after-label").textContent = heading;
    byId("slip-heading").textContent = heading;
    fillRows("slip-rows", rows.slice(1).map(function (row) {
      return [row.label, row.before, row.after];
    }));
    var stages = result.mode === "deals" ? result.slip.stages : [];
    byId("slip-stage-wrap").hidden = stages.length === 0;
    fillRows("slip-stage-rows", stages.map(function (stage) {
      return [stage.name, money(stage.usableAmount), money(stage.pushed) + " (" + F.percent(stage.slipRate) + ")", money(stage.usableAfter), money(stage.weightedAfter)];
    }));
  }

  // Runs the math on what the page holds and redraws everything.
  function render() {
    var inputs = readInputs();
    var result = Calc.calculate(inputs, loaded());
    lastResult = result;
    var code = currency();

    byId("daysLeft-help").textContent =
      result.periodEndDay === null
        ? "Counted from the as of date, " + F.date(inputs.asOfDay) + "."
        : "The period ends on " + F.date(result.periodEndDay) + ".";

    byId("periodDays-help").textContent =
      result.periodEndDay === null || result.inputs.periodDays === null
        ? "The next period starts the day after this one ends and runs this many days."
        : "The next period runs from " + F.date(result.periodEndDay + 1) + " to " + F.date(result.periodEndDay + result.inputs.periodDays) + ".";

    byId("verdict").textContent = Report.verdict(result, code, F);
    byId("results-body").hidden = !result.hasTarget;
    byId("copy-box").hidden = true;
    renderStageInputs(result);
    if (!result.hasTarget) return;

    byId("card-gap").textContent = result.met ? F.money(0, code) : money(result.remaining);
    byId("card-have").textContent = result.met ? "Target met" : result.usableCoverage === null ? Report.NEEDS_MORE : F.ratio(result.usableCoverage);
    byId("card-need").textContent = result.zeroWinRate ? "No amount" : result.neededCoverage === null ? Report.NEEDS_MORE : F.ratio(result.neededCoverage);
    byId("card-landing").textContent = money(result.landing);

    Chart.draw(byId("chart"), Report.chartRows(result, code, F));
    var body = byId("measure-rows");
    empty(body);
    Report.measures(result, code, F).forEach(function (measure) {
      var row = make("tr");
      cell(row, measure.label, true);
      cell(row, measure.text);
      body.appendChild(row);
    });
    byId("coverage-note").textContent = Report.coverageNote(result, F);
    renderNeeded(result, code);
    renderSlip(result, code);
    renderDeals(result);
  }

  function setStatus(id, text) {
    var status = byId(id);
    status.textContent = text;
    setTimeout(function () {
      if (status.textContent === text) status.textContent = "";
    }, 6000);
  }

  // The column pickers: "None", then one option for each header in the file.
  function fillPickers(headers, mapping) {
    Deals.FIELDS.forEach(function (field) {
      var select = byId("col-" + field.id);
      empty(select);
      var none = make("option", "", field.required ? "Pick a column" : "None");
      none.value = "-1";
      select.appendChild(none);
      headers.forEach(function (header, index) {
        var option = make("option", "", Deals.cleanName(header, "Column " + (index + 1)));
        option.value = String(index);
        select.appendChild(option);
      });
      select.value = String(mapping[field.id]);
    });
  }

  function pickedColumns() {
    var mapping = {};
    Deals.FIELDS.forEach(function (field) {
      var value = Number(byId("col-" + field.id).value);
      mapping[field.id] = value >= 0 && Math.floor(value) === value ? value : -1;
    });
    return mapping;
  }

  function dateOrder() {
    var value = byId("date-order").value;
    return value === "mdy" || value === "dmy" ? value : "auto";
  }

  // Reads the table again with the columns now picked, and shows what was
  // read, skipped and left out.
  function analyse() {
    state.stageCells = [];
    state.ownerCells = [];
    state.groupCells = [];
    var read = Deals.read(state.table, pickedColumns(), { dateOrder: dateOrder() });
    if (read.ok && read.deals.length === 0)
      read = { ok: false, message: "No open deals could be read from that. Check the columns picked below." };
    if (!read.ok) {
      state.read = null;
      state.earlier = null;
      showError("deals-error", read.message);
      byId("deals-status").textContent = "";
      byId("open").readOnly = false;
      render();
      return;
    }
    state.read = read;
    showError("deals-error", "");
    var by = read.skippedBy;
    var status = "Read " + F.plural(read.deals.length, "open deal", "open deals") + " from " + F.plural(read.rows, "row", "rows") + ".";
    if (read.skipped > 0)
      status +=
        " Skipped " + F.plural(read.skipped, "row", "rows") + " that could not be read: " + F.count(by.amount) + " for the amount, " +
        F.count(by.close) + " for the close date, " + F.count(by.created) + " for the created date.";
    if (read.closedLeftOut > 0) status += " Left out " + F.plural(read.closedLeftOut, "row", "rows") + " in a closed, won or lost stage.";
    if (state.table.truncated) status += " Only the first " + F.count(Deals.MAX_ROWS) + " rows were read.";
    if (!read.datesSettled) status += " Dates such as 03/04/2027 were read as month first. Change the date order if that is wrong.";
    byId("deals-status").textContent = status;

    // The open pipeline is now the total of the deals, so the typed figure
    // gives way to it.
    var total = 0;
    read.deals.forEach(function (deal) {
      total += deal.amount === null ? 0 : deal.amount;
    });
    byId("open").value = String(Math.round(total * 100) / 100);
    byId("open").readOnly = true;
    byId("open-help").textContent = "The total of the deals loaded below. Remove the deals to type a figure.";
    analyseEarlier();
    render();
  }

  // Reads the earlier file with the columns that carry the same headers as
  // the ones picked above, and the same date order. It cannot be compared
  // until a deal ID column is picked.
  function analyseEarlier() {
    state.earlier = null;
    showError("earlier-error", "");
    byId("earlier-status").textContent = "";
    if (!state.earlierTable || !state.read) return;
    if (!state.read.has.id) {
      showError("earlier-error", "Pick the Deal ID column above. The deals in the two files are matched by it.");
      return;
    }
    var same = Deals.sameColumns(state.table.headers, pickedColumns(), state.earlierTable.headers);
    var missing = same.missing.map(function (id) {
      return headerOf(id, id);
    });
    if (same.mapping.id === -1 || same.mapping.amount === -1) {
      showError("earlier-error", "The earlier file needs the same headers as the file loaded now. It has no column named " + missing.join(", or ") + ".");
      return;
    }
    var read = Deals.read(state.earlierTable, same.mapping, { dateOrder: state.read.dayFirst ? "dmy" : "mdy" });
    if (read.ok && read.deals.length === 0) read = { ok: false, message: "No open deals could be read from the earlier file." };
    if (!read.ok) {
      showError("earlier-error", read.message);
      return;
    }
    state.earlier = read;
    var status = "Read " + F.plural(read.deals.length, "open deal", "open deals") + " from " + F.plural(read.rows, "row", "rows") + " of the earlier file.";
    if (read.skipped > 0) status += " Skipped " + F.plural(read.skipped, "row", "rows") + " that could not be read. A skipped deal can show as added or removed.";
    if (read.closedLeftOut > 0) status += " Left out " + F.plural(read.closedLeftOut, "row", "rows") + " in a closed, won or lost stage.";
    if (state.earlierTable.truncated) status += " Only the first " + F.count(Deals.MAX_ROWS) + " rows were read.";
    if (missing.length > 0) status += " It has no column named " + missing.join(", or ") + ", so nothing is compared by that.";
    if (state.isExample) status += " The earlier file is made up too.";
    byId("earlier-status").textContent = status;
  }

  function removeEarlier() {
    state.earlierTable = null;
    state.earlier = null;
    byId("earlier-paste").value = "";
    byId("earlierClosed").value = "";
    byId("earlier-status").textContent = "";
    showError("earlier-error", "");
    showError("earlierClosed-error", "");
  }

  function removeDeals() {
    state.table = null;
    state.read = null;
    state.isExample = false;
    state.stageRates = new Map();
    state.stageSlips = new Map();
    state.ownerTargets = new Map();
    state.groupTargets = new Map();
    state.stageCells = [];
    state.ownerCells = [];
    state.groupCells = [];
    state.monthTargets = new Map();
    state.monthCells = [];
    state.monthKeys = "";
    empty(byId("month-rows"));
    removeEarlier();
    byId("agingDays").value = "";
    showError("agingDays-error", "");
    byId("deals-loaded").hidden = true;
    byId("deals-status").textContent = "";
    byId("deals-paste").value = "";
    showError("deals-error", "");
    showError("stage-rates-error", "");
    byId("open").readOnly = false;
    byId("open-help").textContent = "The total of all open deals. Filled in for you when you load deals below.";
  }

  // Takes CSV text from a file, the paste box or the example. `earlier` is
  // true when it is the earlier file to compare with, which is read the same
  // way and kept beside the deals loaded now.
  function loadText(text, isExample, earlier) {
    var errorId = earlier ? "earlier-error" : "deals-error";
    if (typeof text !== "string" || text.length > Deals.MAX_BYTES) {
      showError(errorId, "That is over 5 MB. Export open deals only, with fewer columns, and try again.");
      return;
    }
    var table = Csv.parse(text, { maxRows: Deals.MAX_ROWS });
    if (!table.ok) {
      showError(errorId, table.message);
      return;
    }
    if (earlier) {
      state.earlierTable = table;
      analyseEarlier();
      render();
      return;
    }
    removeDeals();
    state.table = table;
    state.isExample = isExample;
    byId("date-order").value = "auto";
    fillPickers(table.headers, Deals.guessColumns(table.headers));
    byId("deals-loaded").hidden = false;
    analyse();
  }

  function loadFile(file, earlier) {
    if (!file) return;
    var errorId = earlier ? "earlier-error" : "deals-error";
    if (file.size > Deals.MAX_BYTES) {
      showError(errorId, "That file is over 5 MB. Export open deals only, with fewer columns, and try again.");
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      loadText(String(reader.result), false, earlier);
    };
    reader.onerror = function () {
      showError(errorId, "That file could not be read.");
    };
    reader.readAsText(file);
  }

  // Shows text in a read-only box to copy by hand, for when the clipboard is not available.
  function showCopyBox(text, label) {
    byId("copy-box-label").textContent = label;
    var area = byId("copy-text");
    area.value = text;
    byId("copy-box").hidden = false;
    area.focus();
    area.select();
  }

  function copyText(text, doneMessage, boxLabel) {
    function done() {
      setStatus("copy-status", doneMessage);
    }
    function fallback() {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.className = "offscreen";
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (error) {}
      document.body.removeChild(area);
      if (ok) done();
      else showCopyBox(text, boxLabel);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
  }

  // The download is built in the browser and saved straight to the device.
  // The file name is always the fixed name above.
  function saveFile(text, type, fileName, doneMessage) {
    try {
      var blob = new Blob([text], { type: type });
      var url = URL.createObjectURL(blob);
      var link = make("a", "offscreen");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
      setStatus("copy-status", doneMessage);
    } catch (error) {
      setStatus("copy-status", "The download did not work in this browser.");
    }
  }

  // The quick numbers travel in the part of the address after the "#", which
  // a browser never sends to a server. The link is only built when someone
  // asks for it. The address bar is never updated while typing, so the
  // numbers stay out of browser history. Deals, stage win rates, stage push
  // out rates, owner targets, group names and group figures are never part
  // of the link. Neither are an earlier file, month figures or aging days.
  function inputsLink() {
    var inputs = readInputs();
    inputs.currency = currency();
    inputs.asOf = F.isoDate(inputs.asOfDay);
    return location.href.split("#")[0] + "#" + Share.encode(inputs);
  }

  // Puts a set of quick numbers into the fields. Each value is a number, a
  // date or a currency code that has already been checked.
  function applyValues(values) {
    byId("currency").value = values.currency === null ? "USD" : values.currency;
    byId("asOf").value = values.asOf === null ? F.isoDate(today()) : values.asOf;
    NUMBER_FIELDS.forEach(function (field) {
      var value = values[field[0]];
      byId(field[0]).value = typeof value === "number" && isFinite(value) ? String(value) : "";
    });
  }

  // Fills the fields from a shared link, then removes the numbers from the
  // address. A fragment that is not a well formed link is left alone and ignored.
  function readHash() {
    var values = Share.decode(location.hash);
    if (values === null) return false;
    removeDeals();
    applyValues(values);
    try {
      history.replaceState(null, "", location.href.split("#")[0]);
    } catch (error) {
      // Some browsers refuse this for local files. The tool still works.
    }
    return true;
  }

  byId("asOf").value = F.isoDate(today());
  var opened = readHash();
  render();
  if (opened) setStatus("start-status", "Numbers loaded from the link.");

  window.addEventListener("hashchange", function () {
    if (readHash()) {
      render();
      setStatus("start-status", "Numbers loaded from the link.");
    }
  });

  byId("inputs").addEventListener("input", render);
  byId("inputs").addEventListener("change", render);

  byId("load-example").addEventListener("click", function () {
    var example = Sample.EXAMPLE;
    applyValues({
      currency: example.currency,
      asOf: example.asOf,
      target: example.target,
      closed: example.closed,
      open: null,
      winRate: example.winRate,
      cycleDays: example.cycleDays,
      daysLeft: example.daysLeft,
      avgDeal: example.avgDeal,
      slip: example.slip,
      periodDays: example.periodDays,
      nextTarget: example.nextTarget,
    });
    loadText(Sample.CSV, true, false);
    example.stageRates.forEach(function (entry) {
      state.stageRates.set(entry[0], String(entry[1]));
    });
    example.groupTargets.forEach(function (entry) {
      state.groupTargets.set(entry[0], String(entry[1]));
    });
    example.monthTargets.forEach(function (entry) {
      state.monthTargets.set(entry[0], String(entry[1]));
    });
    byId("earlierClosed").value = String(example.earlierClosed);
    state.stageCells = [];
    state.groupCells = [];
    state.monthKeys = "";
    loadText(Sample.CSV_EARLIER, true, true);
    setStatus("start-status", "Example loaded. The numbers and the 40 deals are made up.");
  });

  byId("clear").addEventListener("click", function () {
    removeDeals();
    applyValues({ currency: null, asOf: null });
    render();
    setStatus("start-status", "Cleared.");
  });

  byId("deals-file").addEventListener("change", function (event) {
    var file = event.target.files && event.target.files[0];
    loadFile(file, false);
    event.target.value = "";
  });

  byId("use-paste").addEventListener("click", function () {
    var text = byId("deals-paste").value;
    if (text.trim() === "") showError("deals-error", "Paste the rows first, with the header row on top.");
    else loadText(text, false, false);
  });

  byId("earlier-file").addEventListener("change", function (event) {
    var file = event.target.files && event.target.files[0];
    loadFile(file, true);
    event.target.value = "";
  });

  byId("use-earlier-paste").addEventListener("click", function () {
    var text = byId("earlier-paste").value;
    if (text.trim() === "") showError("earlier-error", "Paste the earlier rows first, with the header row on top.");
    else loadText(text, false, true);
  });

  byId("remove-earlier").addEventListener("click", function () {
    removeEarlier();
    render();
    setStatus("start-status", "Earlier file removed.");
  });

  byId("agingDays").addEventListener("input", render);
  byId("earlierClosed").addEventListener("input", render);

  Deals.FIELDS.forEach(function (field) {
    byId("col-" + field.id).addEventListener("change", function () {
      // A new grouping column changes the groups and nothing else, so what
      // was typed for the stages and the owners is kept.
      // The deal ID only matches the two files, so nothing typed depends on it.
      if (field.id !== "id") state.groupTargets = new Map();
      if (field.id !== "group" && field.id !== "id") {
        state.isExample = false;
        state.stageRates = new Map();
        state.stageSlips = new Map();
        state.ownerTargets = new Map();
      }
      analyse();
    });
  });
  byId("date-order").addEventListener("change", analyse);

  byId("remove-deals").addEventListener("click", function () {
    removeDeals();
    render();
    setStatus("start-status", "Deals removed.");
  });

  byId("copy-summary").addEventListener("click", function () {
    copyText(Report.buildSummary(lastResult, currency(), F), "Summary copied.", "Copy this summary by hand");
  });

  byId("copy-link").addEventListener("click", function () {
    copyText(inputsLink(), "Link copied. It holds the quick numbers only, never the deals.", "Copy this link by hand");
  });

  byId("save-csv").addEventListener("click", function () {
    var rows = Report.buildCsvRows(lastResult, currency(), F);
    saveFile("\ufeff" + Csv.serialize(rows), "text/csv;charset=utf-8", CSV_NAME, "Saved " + CSV_NAME + ".");
  });

  byId("print").addEventListener("click", function () {
    window.print();
  });
})();
