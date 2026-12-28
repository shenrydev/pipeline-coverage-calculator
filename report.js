// Builds the words: the verdict line, the rows of the results table, the
// notes, the Markdown summary and the rows of the CSV download. Pure data in,
// pure text out: no DOM and no network. Stage and owner names come from a
// file, so each one is escaped before it goes into Markdown.
//
// Every function takes the result of calculate() in coverage.js, a currency
// code and the functions in format.js.
(function (root) {
  "use strict";

  var TITLE = "Pipeline Coverage Calculator";
  var NEEDS_MORE = "Needs more inputs";
  var DISCLAIMER =
    "An estimate from the numbers typed in and the deals loaded. It assumes the past win rate and cycle length hold. It is not a forecast.";
  var REASONS = {
    noAmount: "No amount",
    pastClose: "Close date has passed",
    noCloseDate: "No close date",
  };

  // Cuts text to a limit without splitting a character in two.
  function cut(text, limit) {
    if (text.length <= limit) return text;
    var kept = text.slice(0, limit);
    var last = kept.charCodeAt(kept.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) kept = kept.slice(0, -1);
    return kept + "...";
  }

  // Makes one value safe to place in Markdown. Backslash goes first so the
  // escapes added after it are not escaped again.
  function escapeMarkdown(value, limit) {
    var text = String(value === undefined || value === null ? "" : value);
    text = text.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").trim();
    text = cut(text, limit > 0 ? limit : 200);
    return text
      .replace(/\\/g, "\\\\")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/[|`*_\[\]~#]/g, "\\$&")
      .replace(/\b(https?|ftp|mailto):/gi, "$1\\:")
      .replace(/\bwww\./gi, function (match) {
        return match.slice(0, 3) + "\\.";
      });
  }

  var esc = escapeMarkdown;

  // "in 4 days", "today" or "3 days ago".
  function dayDistance(days, F) {
    if (days === 0) return "today";
    return days > 0 ? "in " + F.plural(days, "day", "days") : F.plural(-days, "day", "days") + " ago";
  }

  // The one line that answers the question.
  function verdict(result, currency, F) {
    var money = function (value) {
      return F.money(value, currency);
    };
    if (!result.hasTarget) return "Type a target to see where you stand.";
    if (result.met)
      return result.over > 0
        ? "Target already met. Closed won is " + money(result.over) + " over the target."
        : "Target already met. Closed won equals the target.";
    if (result.landing === null)
      return money(result.remaining) + " still to close. Type your open pipeline and win rate to see where you are likely to land.";
    if (!result.short)
      return result.surplus > 0
        ? "On pace. Expected landing is " + money(result.landing) + ", which is " + money(result.surplus) + " over the target."
        : "On pace. Expected landing is " + money(result.landing) + ", which meets the target.";

    var start = "Short by " + money(result.shortfall) + ".";
    if (result.zeroWinRate) return start + " At a 0% win rate no amount of new pipeline closes that. Check the win rate.";
    if (result.newPipeline === null) return start + " Type your overall win rate to see how much new pipeline that takes.";
    var need =
      result.newDeals === null
        ? money(result.newPipeline) + " of new pipeline"
        : F.plural(result.newDeals, "more deal", "more deals");
    if (result.createByDay === null) return start + " You need " + need + ".";
    if (result.createByPassed)
      return (
        start + " That takes " + need + ", but the last day to create a deal and still close it in this period was " +
        F.date(result.createByDay) + ". A new deal has to close faster than your average of " +
        F.plural(result.inputs.cycleDays, "day", "days") + "."
      );
    return start + " You need " + need + " created by " + F.date(result.createByDay) + ".";
  }

  // Why the popular rule of thumb does or does not fit this team.
  function coverageNote(result, F) {
    var rate = result.inputs.winRate;
    if (rate === null) return "Type a win rate to see the coverage this team needs.";
    if (rate === 0)
      return "At a 0% win rate no amount of pipeline is enough, because none of it closes. Check the win rate.";
    var text =
      "The coverage you need is 1 divided by your win rate: 1 / " + (Math.round(rate * 10) / 1000) + " = " +
      F.ratio(result.neededCoverage) + ". The popular \"3x\" rule is only right at a 33.3% win rate.";
    if (Math.abs(rate - 100 / 3) < 0.05) return text + " That is your win rate, so 3x happens to fit.";
    return rate < 100 / 3
      ? text + " Your win rate is lower than that, so 3x would leave you short."
      : text + " Your win rate is higher than that, so you need less than 3x.";
  }

  // The rows of the results table: { label, text, value }. `value` is the
  // plain number for the CSV download, or "" when there is none.
  function measures(result, currency, F) {
    var money = function (value) {
      return value === null ? NEEDS_MORE : F.money(value, currency);
    };
    var num = function (value) {
      return value === null ? "" : Math.round(value * 100) / 100;
    };
    var inputs = result.inputs;
    var deals = result.mode === "deals";
    var rows = [];
    function row(label, text, value) {
      rows.push({ label: label, text: text, value: value });
    }

    row("Target", inputs.target === null ? NEEDS_MORE : money(inputs.target), num(inputs.target));
    row("Closed won so far", money(inputs.closed === null ? 0 : inputs.closed), num(inputs.closed === null ? 0 : inputs.closed));
    row(
      "Gap to target",
      !result.hasTarget ? NEEDS_MORE : result.met ? money(0) + " (target met)" : money(result.remaining),
      num(result.remaining)
    );
    row(
      "Open pipeline",
      result.open === null ? NEEDS_MORE : money(result.open) + (deals ? " in " + F.plural(result.dealCount, "deal", "deals") : ""),
      num(result.open)
    );
    if (deals) {
      row(
        "Cannot close in time",
        money(result.late.total.amount) + " in " + F.plural(result.late.total.count, "deal", "deals"),
        num(result.late.total.amount)
      );
      row("Usable pipeline", money(result.usable), num(result.usable));
    }
    row(
      deals ? "Coverage you have (usable pipeline / gap)" : "Coverage you have (open pipeline / gap)",
      result.met ? "Not needed, target met" : result.usableCoverage === null ? NEEDS_MORE : F.ratio(result.usableCoverage),
      num(result.usableCoverage)
    );
    row(
      "Coverage you need (1 / win rate)",
      result.zeroWinRate
        ? "No amount is enough at a 0% win rate"
        : result.neededCoverage === null
          ? NEEDS_MORE
          : F.ratio(result.neededCoverage) + " at a " + F.percent(inputs.winRate) + " win rate",
      num(result.neededCoverage)
    );
    row(deals ? "Weighted pipeline (by stage)" : "Weighted pipeline (open pipeline x win rate)", money(result.weighted), num(result.weighted));
    row("Expected landing (closed won + weighted)", money(result.landing), num(result.landing));
    if (result.surplus !== null && result.surplus > 0) row("Over target by", money(result.surplus), num(result.surplus));
    else row("Short of target by", result.hasTarget ? money(result.shortfall) : NEEDS_MORE, num(result.shortfall));
    row(
      "New pipeline needed",
      result.short && result.zeroWinRate ? "No amount is enough at a 0% win rate" : result.hasTarget ? money(result.newPipeline) : NEEDS_MORE,
      num(result.newPipeline)
    );
    row(
      "New deals needed",
      result.newDeals === null
        ? result.short && !result.zeroWinRate && inputs.winRate !== null
          ? "Type an average deal size"
          : NEEDS_MORE
        : result.newDeals === 0
          ? "0"
          : F.count(result.newDeals) + " at " + F.money(inputs.avgDeal, currency) + " each",
      num(result.newDeals)
    );
    row(
      "Last day to create a deal that can close in time",
      result.createByDay === null
        ? NEEDS_MORE
        : F.date(result.createByDay) + " (" + dayDistance(result.daysToCreate, F) + ")",
      result.createByDay === null ? "" : F.isoDate(result.createByDay)
    );
    row(
      "Period ends",
      result.periodEndDay === null
        ? NEEDS_MORE
        : F.date(result.periodEndDay) + " (" + dayDistance(inputs.daysLeft, F) + ")",
      result.periodEndDay === null ? "" : F.isoDate(result.periodEndDay)
    );
    return rows;
  }

  // The four bars of the chart: target, closed won, weighted pipeline, gap.
  function chartRows(result, currency, F) {
    var list = [
      ["Target", result.inputs.target],
      ["Closed won", result.inputs.closed === null ? 0 : result.inputs.closed],
      ["Weighted pipeline", result.weighted],
      ["Gap left", result.shortfall],
    ];
    return list.map(function (entry) {
      var value = typeof entry[1] === "number" && isFinite(entry[1]) ? Math.max(0, entry[1]) : null;
      return { label: entry[0], value: value, text: value === null ? "No figure yet" : F.money(value, currency) };
    });
  }

  function reasonText(reasons) {
    return reasons
      .map(function (reason) {
        return Object.prototype.hasOwnProperty.call(REASONS, reason) ? REASONS[reason] : "";
      })
      .join(", ");
  }

  // What the timing rules took out, in one sentence. Deals only.
  function lateNote(result, currency, F) {
    if (result.mode !== "deals") return "";
    if (result.periodEndDay === null) return "Type the days left in the period to see which deals cannot close in time.";
    var late = result.late;
    if (late.total.count === 0) return "Every loaded deal can still close by " + F.date(result.periodEndDay) + ".";
    var parts = [];
    if (late.afterEnd.count > 0)
      parts.push(
        F.plural(late.afterEnd.count, "deal", "deals") + " worth " + F.money(late.afterEnd.amount, currency) +
          " with a close date after " + F.date(result.periodEndDay)
      );
    if (late.tooNew.count > 0)
      parts.push(
        F.plural(late.tooNew.count, "deal", "deals") + " worth " + F.money(late.tooNew.amount, currency) +
          " created so recently that an average cycle of " + F.plural(result.inputs.cycleDays, "day", "days") + " runs past the end"
      );
    return "Left out of usable pipeline: " + parts.join(", and ") + ".";
  }

  // The Markdown summary.
  function buildSummary(result, currency, F) {
    var money = function (value) {
      return value === null ? NEEDS_MORE : F.money(value, currency);
    };
    var lines = ["## " + TITLE, "", "**" + verdict(result, currency, F) + "**", ""];
    if (result.inputs.asOfDay !== null) lines.push("As of " + F.date(result.inputs.asOfDay) + ". " + DISCLAIMER, "");
    else lines.push(DISCLAIMER, "");

    lines.push("| Measure | Value |", "| --- | --- |");
    measures(result, currency, F).forEach(function (row) {
      lines.push("| " + esc(row.label) + " | " + esc(row.text) + " |");
    });
    lines.push("", coverageNote(result, F));

    if (result.mode === "deals") {
      lines.push("", "### Weighted pipeline by stage", "", "| Stage | Deals | Open pipeline | Usable pipeline | Win rate | Weighted |", "| --- | --- | --- | --- | --- | --- |");
      result.stages.forEach(function (stage) {
        lines.push(
          "| " + esc(stage.name) + " | " + F.count(stage.count) + " | " + money(stage.amount) + " | " + money(stage.usableAmount) + " | " +
            (stage.rate === null ? NEEDS_MORE : F.percent(stage.rate)) + " | " + money(stage.weighted) + " |"
        );
      });
      lines.push("", "### Pipeline that cannot close in time", "", lateNote(result, currency, F));

      lines.push("", "### Deals to check", "");
      var flags = result.flags;
      if (flags.total === 0) lines.push("No loaded deal has a close date in the past, a missing close date or a missing amount.");
      else {
        if (flags.pastClose.count > 0)
          lines.push("- " + F.plural(flags.pastClose.count, "deal", "deals") + " worth " + money(flags.pastClose.amount) + " with a close date that has passed. Still counted as usable.");
        if (flags.noCloseDate.count > 0)
          lines.push("- " + F.plural(flags.noCloseDate.count, "deal", "deals") + " worth " + money(flags.noCloseDate.amount) + " with no close date. Still counted as usable.");
        if (flags.noAmount.count > 0) lines.push("- " + F.plural(flags.noAmount.count, "deal", "deals") + " with no amount. Counted as zero.");
      }

      if (result.hasOwners) {
        lines.push("", "### By owner", "", "| Owner | Deals | Usable pipeline | Weighted | Still to close | Coverage | Expected gap |", "| --- | --- | --- | --- | --- | --- | --- |");
        result.owners.forEach(function (owner) {
          lines.push(
            "| " + esc(owner.name) + " | " + F.count(owner.count) + " | " + money(owner.usableAmount) + " | " + money(owner.weighted) + " | " +
              money(owner.target) + (owner.target !== null && !owner.targetIsOwn ? " (even share)" : "") + " | " +
              (owner.coverage === null ? "" : F.ratio(owner.coverage)) + " | " + money(owner.gap) + " |"
          );
        });
      }
    }
    return lines.join("\n") + "\n";
  }

  var CSV_HEADERS = ["Section", "Item", "Value", "Deals", "Open pipeline", "Usable pipeline", "Win rate %", "Weighted", "Still to close", "Coverage", "Expected gap"];

  // The rows of the CSV download: the summary, then one row for each stage
  // and each owner. Numbers stay numbers. csv.js makes every text cell safe
  // before it is written.
  function buildCsvRows(result, currency, F) {
    var num = function (value) {
      return value === null || value === undefined ? "" : Math.round(value * 100) / 100;
    };
    var rows = [CSV_HEADERS];
    function pad(row) {
      while (row.length < CSV_HEADERS.length) row.push("");
      rows.push(row);
    }
    pad(["Summary", "Verdict", verdict(result, currency, F)]);
    pad(["Summary", "Currency", Object.prototype.hasOwnProperty.call(F.CURRENCIES, currency) ? currency : "USD"]);
    pad(["Summary", "As of", result.inputs.asOfDay === null ? "" : F.isoDate(result.inputs.asOfDay)]);
    pad(["Summary", "Win rate %", num(result.inputs.winRate)]);
    pad(["Summary", "Average sales cycle days", num(result.inputs.cycleDays)]);
    pad(["Summary", "Days left in the period", num(result.inputs.daysLeft)]);
    pad(["Summary", "Average deal size", num(result.inputs.avgDeal)]);
    measures(result, currency, F).forEach(function (row) {
      pad(["Summary", row.label, row.value]);
    });
    if (result.mode === "deals") {
      pad(["Cannot close in time", "Close date after the period ends", num(result.late.afterEnd.amount), result.late.afterEnd.count]);
      pad(["Cannot close in time", "Created too recently to close in an average cycle", num(result.late.tooNew.amount), result.late.tooNew.count]);
      pad(["Deals to check", REASONS.pastClose, num(result.flags.pastClose.amount), result.flags.pastClose.count]);
      pad(["Deals to check", REASONS.noCloseDate, num(result.flags.noCloseDate.amount), result.flags.noCloseDate.count]);
      pad(["Deals to check", REASONS.noAmount, 0, result.flags.noAmount.count]);
      result.stages.forEach(function (stage) {
        pad(["Stage", stage.name, "", stage.count, num(stage.amount), num(stage.usableAmount), num(stage.rate), num(stage.weighted)]);
      });
      result.owners.forEach(function (owner) {
        pad(["Owner", owner.name, "", owner.count, num(owner.amount), num(owner.usableAmount), "", num(owner.weighted), num(owner.target), num(owner.coverage), num(owner.gap)]);
      });
    }
    return rows;
  }

  var api = {
    TITLE: TITLE,
    NEEDS_MORE: NEEDS_MORE,
    DISCLAIMER: DISCLAIMER,
    REASONS: REASONS,
    CSV_HEADERS: CSV_HEADERS,
    escapeMarkdown: escapeMarkdown,
    dayDistance: dayDistance,
    verdict: verdict,
    coverageNote: coverageNote,
    measures: measures,
    chartRows: chartRows,
    reasonText: reasonText,
    lateNote: lateNote,
    buildSummary: buildSummary,
    buildCsvRows: buildCsvRows,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PipelineCoverageReport = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
