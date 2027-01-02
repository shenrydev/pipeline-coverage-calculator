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
      })
      // A bare email address, or an at sign before a name, would become a
      // link or a mention. Renderers join the text around a backslash or an
      // entity again before they look for one, so neither stops it. An empty
      // HTML comment does: it shows nothing and splits the text in two.
      .replace(/@(?=[\p{L}\p{N}])/gu, "@<!-- -->");
  }

  var esc = escapeMarkdown;

  // A small number written out in plain digits, with `extra` digits kept
  // after its first one that is not a zero, and at least `least` decimals
  // looked at. A number too small to write out is left in scientific form.
  function digits(value, extra, least) {
    var places = Math.max(least, Math.ceil(-Math.log(value) / Math.LN10) + extra);
    if (places > 20) return value.toExponential(2);
    var text = value.toFixed(places);
    return text.indexOf(".") === -1 ? text : text.replace(/0+$/, "").replace(/\.$/, "");
  }

  // A win rate percent as the fraction the arithmetic uses: 25 is "0.25".
  // A rate far below 1% keeps enough decimals that it never reads as zero.
  function rateText(percent) {
    if (typeof percent !== "number" || !isFinite(percent) || percent < 0) return "";
    return percent === 0 ? "0" : digits(percent / 100, 2, 3);
  }

  // A win rate as a percent. One decimal place from 1% up, as everywhere
  // else, and enough decimals below 1% that a small rate is not shown as 0%.
  function percentText(value, F) {
    if (typeof value !== "number" || !isFinite(value) || value < 0) return "";
    return value === 0 || value >= 1 ? F.percent(value) : digits(value, 1, 1) + "%";
  }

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
      "The coverage you need is 1 divided by your win rate: 1 / " + rateText(rate) + " = " +
      F.ratio(result.neededCoverage) + ". The popular \"3x\" rule is only right at a 33.3% win rate.";
    if (Math.abs(rate - 100 / 3) < 0.05) return text + " That is your win rate, so 3x happens to fit.";
    return rate < 100 / 3
      ? text + " Your win rate is lower than that, so 3x would leave you short."
      : text + " Your win rate is higher than that, so you need less than 3x.";
  }

  // The headings of the worked backwards table: one for each win rate it
  // can be worked from. Empty when there is nothing to show.
  function neededColumns(result) {
    var needed = result.needed;
    if (!needed || !result.hasTarget || result.met) return [];
    var columns = [];
    if (needed.overall) columns.push({ key: "overall", heading: "From your overall win rate" });
    if (needed.byStage) columns.push({ key: "byStage", heading: "From your stage win rates" });
    return columns;
  }

  // Coverage needed, worked backwards, with the arithmetic written out:
  // { label, texts, values }. `texts` and `values` have one entry for each
  // column of neededColumns(). The values are plain numbers for the CSV.
  function neededRows(result, currency, F) {
    var columns = neededColumns(result);
    if (columns.length === 0) return [];
    var money = function (value) {
      return F.money(value, currency);
    };
    var num = function (value) {
      return value === null || value === undefined ? "" : cents(value);
    };
    var inputs = result.inputs;
    var gap = result.remaining;
    var deals = result.mode === "deals";
    var rows = [];
    function row(label, text, value) {
      rows.push({
        label: label,
        texts: columns.map(function (column) {
          return text(result.needed[column.key], column.key === "byStage");
        }),
        values: columns.map(function (column) {
          return value(result.needed[column.key]);
        }),
      });
    }
    var none = "No amount is enough at a 0% win rate";
    row("Gap to target (target - closed won)", function () {
      return money(inputs.target) + " - " + money(inputs.closed === null ? 0 : inputs.closed) + " = " + money(gap);
    }, function () {
      return num(gap);
    });
    row("Win rate used", function (part, stage) {
      return stage
        ? percentText(part.rate, F) + ", weighted pipeline / usable pipeline: " + money(part.weighted) + " / " + money(part.have)
        : percentText(part.rate, F) + ", your overall win rate";
    }, function (part) {
      return num(part.rate);
    });
    row("Open pipeline needed (gap / win rate)", function (part, stage) {
      if (part.pipeline === null) return none;
      return stage
        ? money(gap) + " x " + money(part.have) + " / " + money(part.weighted) + " = " + money(part.pipeline)
        : money(gap) + " / " + rateText(part.rate) + " = " + money(part.pipeline);
    }, function (part) {
      return num(part.pipeline);
    });
    row("Coverage needed (pipeline needed / gap)", function (part) {
      return part.pipeline === null ? none : money(part.pipeline) + " / " + money(gap) + " = " + F.ratio(part.coverage);
    }, function (part) {
      return num(part.coverage);
    });
    row(deals ? "Pipeline you have (usable)" : "Pipeline you have (open)", function (part) {
      return part.have === null ? NEEDS_MORE : money(part.have) + ", which is " + F.ratio(part.haveCoverage) + " the gap";
    }, function (part) {
      return num(part.have);
    });
    row("Pipeline short of what is needed (needed - have)", function (part) {
      if (part.pipeline === null) return none;
      if (part.have === null) return NEEDS_MORE;
      // Half a unit rounds away from zero, as F.money rounds the amounts
      // beside it, so a shortfall reads the same here as in the verdict.
      var whole = Math.round(Math.abs(part.difference));
      if (whole > 0 && part.difference > 0) return "None. You have " + money(whole) + " more than the " + money(part.pipeline) + " needed";
      return money(part.pipeline) + " - " + money(part.have) + " = " + money(whole) + (whole === 0 ? ", exactly what is needed" : " short");
    }, function (part) {
      return part.difference === null ? "" : num(Math.max(0, -part.difference));
    });
    return rows;
  }

  // What the worked backwards table is, and what its stage column assumes.
  function neededNote(result, F) {
    if (!result.hasTarget) return "";
    if (result.met) return "The target is met, so no more open pipeline is needed.";
    var columns = neededColumns(result);
    if (columns.length === 0) return "Type a win rate to see how much open pipeline the gap takes.";
    var text = "Worked backwards from your own numbers: the gap to target divided by your win rate is the open pipeline it takes to close the gap, and that amount divided by the gap is the coverage you need. No rule of thumb is used.";
    if (result.needed.byStage)
      text +=
        " The stage column uses the win rates you typed for the stages, blended over the usable pipeline you have now. It assumes more pipeline would sit in the same mix of stages. A deal that does not exist yet has no stage, so the new pipeline needed in the table above still uses your overall win rate.";
    else if (result.mode === "deals") text += " Type a win rate for a stage to see the same figures worked from your stage rates.";
    return text;
  }

  // The rows of the results table: { label, text, value }. `value` is the
  // plain number for the CSV download, or "" when there is none.
  function measures(result, currency, F) {
    var money = function (value) {
      return value === null ? NEEDS_MORE : F.money(value, currency);
    };
    var num = function (value) {
      return value === null ? "" : cents(value);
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
          : F.ratio(result.neededCoverage) + " at a " + percentText(inputs.winRate, F) + " win rate",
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

  // How what is still to close was shared between the owners, in words.
  function ownerNote(result, currency, F) {
    var split = result.ownerSplit;
    if (!result.hasOwners) return "";
    if (!split) return "Type a target to see what each owner still has to close.";
    var money = function (value) {
      return F.money(value, currency);
    };
    var gap = money(result.remaining) + " still to close";
    var others = F.plural(split.restCount, "owner", "owners");
    if (split.typedCount === 0)
      return "The " + gap + " is split evenly between the " + others + " in the file. Type an owner's own figure to replace their share.";
    var typed = "You typed " + money(split.typedTotal) + " for " + F.plural(split.typedCount, "owner", "owners") + ".";
    if (split.over > 0)
      return (
        typed + " That is " + money(split.over) + " more than the " + gap + "." +
        (split.restCount > 0 ? " Nothing is left to split, so the other " + others + " " + (split.restCount === 1 ? "has" : "have") + " " + money(0) + " to close." : "") +
        " Check the figures."
      );
    if (split.restCount === 0)
      return split.under > 0
        ? typed + " That is " + money(split.under) + " less than the " + gap + ", and no owner is left to carry the difference."
        : typed + " That adds up to the " + gap + ".";
    return (
      typed + " The " + money(split.rest) + " that is left of the " + gap + " is split evenly between the other " + others + ": " +
      money(split.share) + (split.restCount === 1 ? "." : " each.")
    );
  }

  // What the group table shows, and how the figures typed for the groups
  // compare with the gap. `label` is the name of the column, already made
  // safe when the words are going into Markdown.
  function groupNote(result, currency, F, label) {
    if (!result.hasGroups) return "";
    var name = label === undefined ? result.groupLabel : label;
    var split = result.groupSplit;
    var money = function (value) {
      return F.money(value, currency);
    };
    var ask = "Type what a group still has to close to see its coverage and expected gap.";
    var start = "Usable and weighted pipeline for each value in the column " + name + ".";
    if (!split) return start + " " + ask;
    var gap = money(result.remaining) + " still to close";
    if (split.typedCount === 0)
      return start + " The " + gap + " is not split between them, because nothing in the file says how your target divides. " + ask;
    var text = "You typed " + money(split.typedTotal) + " for " + F.plural(split.typedCount, "group", "groups") + ".";
    if (split.over > 0) text += " That is " + money(split.over) + " more than the " + gap + ". Check the figures.";
    else if (split.rest === 0) text += " That adds up to the " + gap + ".";
    else text += " That leaves " + money(split.rest) + " of the " + gap + " with no group.";
    if (split.restCount > 0)
      text +=
        " The " + F.plural(split.restCount, "group", "groups") + " with no figure " + (split.restCount === 1 ? "shows" : "show") +
        " no coverage and no gap, because the gap is never split between groups.";
    return text;
  }

  // A copy of the result with the slippage what-if's figures in place of
  // the ones as they stand, so the same words can describe both.
  function withSlip(result) {
    var copy = {};
    Object.keys(result).forEach(function (key) {
      copy[key] = result[key];
    });
    ["usable", "usableCoverage", "weighted", "landing", "shortfall", "surplus", "short", "newPipeline", "newDeals"].forEach(function (key) {
      copy[key] = result.slip[key];
    });
    return copy;
  }

  // The words for the size of the assumption: "20%", or the blend when
  // stages have their own rates.
  function slipLabel(result, F) {
    var slip = result.slip;
    if (!slip.byStage) return F.percent(slip.rate);
    return slip.pushedShare === null ? "stage rates" : F.percent(slip.pushedShare) + " overall, by stage";
  }

  // Says whose number the slippage is. Empty when no slippage is set.
  function slipNote(result, currency, F) {
    var slip = result.slip;
    if (!slip) return "";
    var amount = slip.pushed === null ? "" : " That is " + F.money(slip.pushed, currency) + ".";
    var start = slip.byStage
      ? "Your own assumption: each stage loses the push out percent you typed for it"
      : "Your own assumption: " + F.percent(slip.rate) + " of " + (result.mode === "deals" ? "usable" : "open") + " pipeline, by amount, pushes out of this period";
    return (
      start + (slip.byStage && slip.rate !== null && slip.rate > 0 ? ", and " + F.percent(slip.rate) + " for a stage left blank." : ".") +
      amount + " It is a what-if, not a measured rate, and it is not part of the short answer above."
    );
  }

  // The slippage what-if, side by side: { label, before, after, beforeValue,
  // afterValue }. The values are plain numbers for the CSV download. Empty
  // when no slippage is set.
  function slipRows(result, currency, F) {
    if (!result.slip) return [];
    var after = withSlip(result);
    var money = function (value) {
      return value === null ? NEEDS_MORE : F.money(value, currency);
    };
    var num = function (value) {
      return value === null || value === undefined ? "" : cents(value);
    };
    var deals = result.mode === "deals";
    var rows = [];
    function row(label, text, value) {
      rows.push({ label: label, before: text(result), after: text(after), beforeValue: value ? value(result) : "", afterValue: value ? value(after) : "" });
    }
    row("The short answer", function (r) {
      return verdict(r, currency, F);
    });
    rows.push({
      label: "Pipeline pushed out of the period",
      before: money(0),
      after: result.slip.pushed === null ? NEEDS_MORE : money(result.slip.pushed) + " (" + slipLabel(result, F) + ")",
      beforeValue: 0,
      afterValue: num(result.slip.pushed),
    });
    row(deals ? "Usable pipeline" : "Open pipeline", function (r) {
      return money(r.usable);
    }, function (r) {
      return num(r.usable);
    });
    row("Coverage you have", function (r) {
      return r.met ? "Not needed, target met" : r.usableCoverage === null ? NEEDS_MORE : F.ratio(r.usableCoverage);
    }, function (r) {
      return num(r.usableCoverage);
    });
    row("Weighted pipeline", function (r) {
      return money(r.weighted);
    }, function (r) {
      return num(r.weighted);
    });
    row("Expected landing", function (r) {
      return money(r.landing);
    }, function (r) {
      return num(r.landing);
    });
    row("Short of target by", function (r) {
      return r.shortfall === null ? NEEDS_MORE : r.surplus > 0 ? money(0) + " (over by " + money(r.surplus) + ")" : money(r.shortfall);
    }, function (r) {
      return num(r.shortfall);
    });
    row("New pipeline needed", function (r) {
      return r.short && r.zeroWinRate ? "No amount is enough at a 0% win rate" : money(r.newPipeline);
    }, function (r) {
      return num(r.newPipeline);
    });
    row("New deals needed", function (r) {
      return r.newDeals === null ? NEEDS_MORE : F.count(r.newDeals);
    }, function (r) {
      return num(r.newDeals);
    });
    return rows;
  }

  // The heading of the column that holds the what-if.
  function slipHeading(result, F) {
    if (!result.slip) return "";
    return result.slip.byStage ? "With your stage percents pushed out" : "With " + F.percent(result.slip.rate) + " pushed out";
  }

  // What the next period view says before its table, or instead of it.
  function nextNote(result, currency, F) {
    if (result.mode !== "deals") return "";
    var next = result.next;
    if (!next)
      return result.periodEndDay === null
        ? "Type the days left in the period and the days in a full period to see what the next period starts with."
        : "Type the days in a full period to see what the next period starts with.";
    var text =
      "The next period runs from " + F.date(next.startDay) + " to " + F.date(next.endDay) + ". " +
      (next.count === 0
        ? "No loaded deal that cannot close in this period has a close date inside it."
        : F.plural(next.count, "deal", "deals") + " worth " + F.money(next.amount, currency) + " cannot close in this period and " +
          (next.count === 1 ? "has" : "have") + " a close date inside it. That is its starting pipeline.");
    if (next.beyond.count > 0)
      text +=
        " " + F.plural(next.beyond.count, "more deal", "more deals") + " worth " + F.money(next.beyond.amount, currency) +
        " cannot close in this period and " + (next.beyond.count === 1 ? "has" : "have") + " no close date inside the next one, so " +
        (next.beyond.count === 1 ? "it is" : "they are") + " left out.";
    return text;
  }

  // The rows of the next period table: { label, text, value }. Empty when
  // the next period is not known.
  function nextRows(result, currency, F) {
    var next = result.next;
    if (!next) return [];
    var money = function (value) {
      return value === null ? NEEDS_MORE : F.money(value, currency);
    };
    var num = function (value) {
      return value === null ? "" : cents(value);
    };
    var rows = [];
    function row(label, text, value) {
      rows.push({ label: label, text: text, value: value });
    }
    row("Next period starts", F.date(next.startDay), F.isoDate(next.startDay));
    row("Next period ends", F.date(next.endDay), F.isoDate(next.endDay));
    row("Starting pipeline", money(next.amount) + " in " + F.plural(next.count, "deal", "deals"), num(next.amount));
    row("Target for the next period", next.target === null ? "Type a target for the next period" : money(next.target), num(next.target));
    row(
      "Coverage at the start (starting pipeline / target)",
      next.coverage === null ? (next.target === null ? "Type a target for the next period" : NEEDS_MORE) : F.ratio(next.coverage),
      num(next.coverage)
    );
    row(
      "Coverage you need (1 / win rate)",
      result.zeroWinRate ? "No amount is enough at a 0% win rate" : result.neededCoverage === null ? NEEDS_MORE : F.ratio(result.neededCoverage),
      num(result.neededCoverage)
    );
    row("Weighted starting pipeline (by stage)", money(next.weighted), num(next.weighted));
    return rows;
  }

  // "Feb 15" for a day number: the date with its year left off.
  function shortDate(day, F) {
    return F.date(day).split(",")[0];
  }

  // A number for the CSV, to the cent. Half a cent rounds away from zero,
  // so a decrease keeps the same cents as an increase of the same size.
  function cents(value) {
    var rounded = Math.round(Math.abs(value) * 100) / 100;
    return value < 0 && rounded > 0 ? -rounded : rounded;
  }

  // A change in an amount, with its sign: "+$6,000", "-$9,000" or "No change".
  function signedMoney(value, currency, F) {
    if (value === null) return NEEDS_MORE;
    // Half a unit rounds away from zero, up or down, as F.money does, so a
    // decrease reads the same here as in the table of kinds.
    var whole = Math.round(Math.abs(value));
    return whole === 0 ? "No change" : (value > 0 ? "+" : "-") + F.money(whole, currency);
  }

  // The name of one row of the by month table.
  function monthLabel(row, F) {
    if (row.kind === "passed") return "Close date has passed";
    if (row.kind === "none") return "No close date";
    var name = F.MONTHS[row.month - 1] + " " + row.year;
    return row.whole ? name : name + " (" + shortDate(row.fromDay, F) + " to " + shortDate(row.toDay, F) + ")";
  }

  // What the by month table shows, and how the figures typed for the months
  // compare with the gap.
  function monthNote(result, currency, F) {
    if (result.mode !== "deals") return "";
    var months = result.months;
    if (!months)
      return result.periodEndDay === null
        ? "Type the days left in the period to see usable pipeline by close month."
        : "Pick a close date column to see usable pipeline by close month.";
    if (months.tooMany) return "The period runs over more than 24 months, so the by month table is not shown.";
    var money = function (value) {
      return F.money(value, currency);
    };
    var ask = "Type what a month still has to close to see its coverage and expected gap.";
    var start =
      "Usable pipeline by the month of the close date, from " + F.date(months.fromDay) + " to " + F.date(months.toDay) +
      ". A month the period starts or ends inside is counted in part, and its row says which days.";
    var split = months.split;
    if (!split) return start + " " + ask;
    var gap = money(result.remaining) + " still to close";
    if (split.typedCount === 0)
      return start + " The " + gap + " is not split between the months, because nothing in the file says how your target divides. " + ask;
    var text = start + " You typed " + money(split.typedTotal) + " for " + F.plural(split.typedCount, "month", "months") + ".";
    if (split.over > 0) text += " That is " + money(split.over) + " more than the " + gap + ". Check the figures.";
    else if (split.rest === 0) text += " That adds up to the " + gap + ".";
    else text += " That leaves " + money(split.rest) + " of the " + gap + " with no month.";
    if (split.restCount > 0)
      text +=
        " The " + F.plural(split.restCount, "month", "months") + " with no figure " + (split.restCount === 1 ? "shows" : "show") +
        " no coverage and no gap, because a target is never split between months.";
    return text;
  }

  // The rows of the by month table, as text: the month, deals, usable
  // pipeline, weighted pipeline, the figure typed, coverage and expected gap.
  function monthRows(result, currency, F) {
    var months = result.months;
    if (!months || months.tooMany) return [];
    var money = function (value) {
      return value === null ? NEEDS_MORE : F.money(value, currency);
    };
    return months.rows.map(function (row) {
      return [
        monthLabel(row, F),
        F.count(row.count),
        money(row.usableAmount),
        money(row.weighted),
        row.kind !== "month" ? "" : row.target === null ? "Not typed" : money(row.target),
        row.coverage === null ? "" : F.ratio(row.coverage),
        row.target === null ? "" : money(row.gap),
      ];
    });
  }

  // How long the deals have been open, and how many are past the person's
  // own number of days, in words.
  function agingNote(result, currency, F) {
    if (result.mode !== "deals") return "";
    var aging = result.aging;
    if (!aging) return "Pick a created date column to see how long each deal has been open.";
    var money = function (value) {
      return F.money(value, currency);
    };
    var days = function (value) {
      return F.plural(Math.round(value), "day", "days");
    };
    var text = "Days open is the as of date, " + F.date(result.inputs.asOfDay) + ", less the created date.";
    if (aging.dated.count === 0) text += " No loaded deal has a created date on or before the as of date.";
    else {
      text +=
        " The " + F.plural(aging.dated.count, "deal", "deals") + " with a created date " + (aging.dated.count === 1 ? "has" : "have") +
        " been open " + days(aging.average) + " on average, and " + days(aging.longest) + " at most.";
      if (aging.threshold === null)
        text += " Type an average sales cycle, or a number of days for this table, to count the deals open longer than that.";
      else {
        var limit = days(aging.threshold) + ", " + (aging.thresholdIsOwn ? "the number of days you typed" : "your average sales cycle");
        text +=
          aging.over.count === 0
            ? " None has been open longer than " + limit + "."
            : " " + F.plural(aging.over.count, "deal", "deals") + " worth " + money(aging.over.amount) + " " +
              (aging.over.count === 1 ? "has" : "have") + " been open longer than " + limit + ". The tables call that open too long.";
        text += " That number is yours. No other threshold is used.";
      }
    }
    if (aging.noCreated.count > 0)
      text +=
        " " + F.plural(aging.noCreated.count, "deal", "deals") + " worth " + money(aging.noCreated.amount) + " " +
        (aging.noCreated.count === 1 ? "has" : "have") + " no created date and " + (aging.noCreated.count === 1 ? "is" : "are") + " left out.";
    if (aging.future.count > 0)
      text +=
        " " + F.plural(aging.future.count, "deal", "deals") + " worth " + money(aging.future.amount) + " " +
        (aging.future.count === 1 ? "has" : "have") + " a created date after the as of date and " + (aging.future.count === 1 ? "is" : "are") + " left out.";
    return text;
  }

  // Aging by stage, as text: the stage, deals with a created date, average
  // days open, the longest, and the deals and amount open too long.
  function agingStageRows(result, currency, F) {
    var aging = result.aging;
    if (!aging) return [];
    return aging.stages.map(function (stage) {
      var known = aging.threshold !== null && stage.count > 0;
      return [
        stage.name,
        F.count(stage.count),
        stage.average === null ? "" : F.count(Math.round(stage.average)),
        stage.longest === null ? "" : F.count(stage.longest),
        known ? F.count(stage.over.count) : "",
        known ? F.money(stage.over.amount, currency) : "",
      ];
    });
  }

  // The deals open longest, as text: the row in the file, the deal ID, the
  // stage, the owner, the amount, the created date, days open, and whether
  // that is past the person's number of days.
  function agingDealRows(result, currency, F) {
    var aging = result.aging;
    if (!aging) return [];
    return aging.items.map(function (item) {
      return [
        item.row === null ? "" : String(item.row),
        item.id,
        item.stage,
        item.owner,
        item.amount === null ? "None" : F.money(item.amount, currency),
        F.date(item.createdDay),
        F.count(item.days),
        item.over ? "Yes" : aging.threshold === null ? "" : "No",
      ];
    });
  }

  function agingMore(result, F) {
    var aging = result.aging;
    if (!aging || aging.more === 0) return "";
    return "The " + F.count(aging.items.length) + " deals open longest are listed. " + F.plural(aging.more, "more deal is", "more deals are") + " counted above and not listed.";
  }

  // The kinds of change between two files, in the order they are shown.
  var CHANGES = [
    ["added", "Added", "Added: in the file now, not in the earlier one"],
    ["removed", "Removed", "Removed: in the earlier file, not in the file now"],
    ["amountUp", "Amount went up", "Amount went up"],
    ["amountDown", "Amount went down", "Amount went down"],
    ["stageForward", "Stage moved forward", "Stage moved forward"],
    ["stageBack", "Stage moved back", "Stage moved back"],
    ["stageMoved", "Stage changed", "Stage changed, direction not known"],
    ["closePushed", "Close date pushed out", "Close date pushed out"],
    ["closePulled", "Close date pulled in", "Close date pulled in"],
  ];

  // The kinds of change this comparison can show. Stage moves need a stage
  // column in both files, and close date moves a close date column. A stage
  // change with no direction is only listed when there is one.
  function changeKinds(compare) {
    return CHANGES.filter(function (entry) {
      if (/^stage/.test(entry[0]) && !compare.hasStage) return false;
      if (/^close/.test(entry[0]) && !compare.hasClose) return false;
      return entry[0] !== "stageMoved" || compare.kinds.stageMoved.count > 0;
    });
  }

  // How the two files were matched, and what could not be. `label` is the
  // header of the deal ID column, already made safe when the words are going
  // into Markdown.
  function compareNote(result, currency, F, label) {
    var compare = result.compare;
    if (!compare) return "";
    var name = label === undefined ? compare.idLabel : label;
    var text =
      "Deals are matched by the column " + name + ". The earlier file has " + F.plural(compare.earlierCount, "open deal", "open deals") +
      " and the file loaded now has " + F.count(compare.nowCount) + ". " + F.plural(compare.matched, "deal is", "deals are") + " in both.";
    if (compare.leftCount > 0) {
      var blank = compare.left.now.blank.count + compare.left.earlier.blank.count;
      var twice = compare.left.now.duplicate.count + compare.left.earlier.duplicate.count;
      var parts = [];
      if (blank > 0) parts.push(F.count(blank) + " with no ID");
      if (twice > 0) parts.push(F.count(twice) + " with an ID that a file holds more than once");
      text += " " + F.plural(compare.leftCount, "row", "rows") + " could not be matched and " + (compare.leftCount === 1 ? "is" : "are") + " left out of the changes: " + parts.join(", and ") + ".";
    }
    if (!compare.hasStage) text += " Stage moves are not shown, because one of the files has no stage column.";
    else if (!compare.ratesTyped) text += " Type a win rate for each stage to see which stage moves are forward and which are back. A stage counts as further along when its win rate is higher.";
    else {
      text += " A stage counts as further along when the win rate typed for it is higher.";
      if (compare.kinds.stageMoved.count > 0)
        text +=
          " " + F.plural(compare.kinds.stageMoved.count, "stage change has", "stage changes have") +
          " no direction, because one of the two stages has no win rate typed, or both have the same.";
    }
    if (!compare.hasClose) text += " Close date moves are not shown, because one of the files has no close date column.";
    return text;
  }

  // What both files are measured with.
  function compareTotalsNote(result, currency, F) {
    var compare = result.compare;
    if (!compare) return "";
    return (
      "Both files are measured with the numbers typed above: the same period end, cycle length and win rates. " +
      (compare.closedIsOwn
        ? "The earlier file is set against the gap on its own day, from the " + F.money(compare.earlierClosed, currency) + " closed won you typed for it."
        : "Both use the gap as it is now, because no closed won figure is typed for the earlier file.")
    );
  }

  // The two files side by side: { label, earlier, now, change, values }.
  // `values` holds the three plain numbers for the CSV download.
  function compareTotalRows(result, currency, F) {
    var compare = result.compare;
    if (!compare) return [];
    var num = function (value) {
      return value === null || value === undefined ? "" : cents(value);
    };
    var rows = [];
    function row(label, key, text, change) {
      var before = compare.earlier[key];
      var after = compare.now[key];
      var known = before !== null && after !== null;
      rows.push({
        label: label,
        earlier: before === null ? NEEDS_MORE : text(before),
        now: after === null ? NEEDS_MORE : text(after),
        change: known ? change(after - before) : NEEDS_MORE,
        values: [num(before), num(after), known ? num(after - before) : ""],
      });
    }
    var money = function (value) {
      return F.money(value, currency);
    };
    var moneyChange = function (value) {
      return signedMoney(value, currency, F);
    };
    row("Open deals", "count", F.count, function (value) {
      return value === 0 ? "No change" : (value > 0 ? "+" : "") + F.count(value);
    });
    row("Open pipeline", "open", money, moneyChange);
    row("Cannot close in time", "late", money, moneyChange);
    row("Usable pipeline", "usable", money, moneyChange);
    row("Weighted pipeline (by stage)", "weighted", money, moneyChange);
    row("Gap to target", "remaining", money, moneyChange);
    row("Coverage you have (usable pipeline / gap)", "coverage", F.ratio, function (value) {
      // Half a tenth rounds away from zero, so a fall reads the same as a
      // rise of the same size.
      var tenths = Math.round(Math.abs(value) * 10) / 10;
      return tenths === 0 ? "No change" : (value > 0 ? "+" : "-") + F.ratio(tenths);
    });
    return rows;
  }

  // One row for each kind of change: { key, label, count, amount, text,
  // detail }. `amount` is the plain number and `text` the same in words.
  function compareKindRows(result, currency, F) {
    var compare = result.compare;
    if (!compare) return [];
    var days = function (value) {
      return F.plural(Math.round(value), "day", "days");
    };
    return changeKinds(compare).map(function (entry) {
      var kind = compare.kinds[entry[0]];
      var text = F.money(kind.amount, currency);
      var detail = "";
      if (entry[0] === "amountUp" && kind.count > 0) text = "+" + text;
      if (entry[0] === "amountDown" && kind.count > 0) text = "-" + text;
      if (entry[0] === "removed" && kind.nowClosed.count > 0)
        detail = F.plural(kind.nowClosed.count, "deal is", "deals are") + " in a closed, won or lost stage in the file loaded now";
      if ((entry[0] === "closePushed" || entry[0] === "closePulled") && kind.count > 0)
        detail = kind.count === 1 ? "By " + days(kind.longest) : "By " + days(kind.averageDays) + " on average, and " + days(kind.longest) + " at most";
      if (entry[0] === "amountUp" || entry[0] === "amountDown") detail = kind.count > 0 ? "The total change in amount" : "";
      return { key: entry[0], label: entry[2], count: kind.count, amount: kind.amount, text: text, detail: detail };
    });
  }

  // From the earlier open pipeline to the open pipeline now, one step for
  // each kind of change: { label, text, value }.
  function compareBridgeRows(result, currency, F) {
    var compare = result.compare;
    if (!compare) return [];
    var bridge = compare.bridge;
    var num = function (value) {
      return cents(value);
    };
    var rows = [];
    function row(label, value, signed) {
      rows.push({ label: label, text: signed ? signedMoney(value, currency, F) : F.money(value, currency), value: num(value) });
    }
    row("Open pipeline in the earlier file", bridge.earlier, false);
    row("Deals added", bridge.added, true);
    row("Deals removed", -bridge.removed, true);
    row("Amounts that went up", bridge.up, true);
    row("Amounts that went down", -bridge.down, true);
    if (compare.leftCount > 0) row("Rows that could not be matched, net", bridge.other, true);
    row("Open pipeline now", bridge.now, false);
    return rows;
  }

  // The changed deals, as text: the deal ID, the deal's amount, what
  // changed, how it stood in the earlier file and how it stands now. Every
  // kind lists its largest deals first.
  function compareDealRows(result, currency, F) {
    var compare = result.compare;
    if (!compare) return [];
    var money = function (value) {
      return F.money(value, currency);
    };
    var rows = [];
    changeKinds(compare).forEach(function (entry) {
      var key = entry[0];
      compare.kinds[key].items.forEach(function (item) {
        var what = entry[1];
        var before;
        var after;
        if (key === "added") {
          before = "Not in the file";
          after = item.after;
        } else if (key === "removed") {
          before = item.before;
          after = item.after === null ? "Not in the file" : "In the stage " + item.after + ", which is not open pipeline";
        } else if (key === "amountUp" || key === "amountDown") {
          what += " by " + money(item.amount);
          before = money(item.before);
          after = money(item.after);
        } else if (key === "closePushed" || key === "closePulled") {
          what += " by " + F.plural(item.days, "day", "days");
          before = F.date(item.before);
          after = F.date(item.after);
        } else {
          before = item.before;
          after = item.after;
        }
        rows.push([item.id, money(item.value), what, before, after]);
      });
    });
    return rows;
  }

  function compareMore(result, F) {
    var compare = result.compare;
    if (!compare) return "";
    var more = 0;
    changeKinds(compare).forEach(function (entry) {
      more += compare.kinds[entry[0]].more;
    });
    return more === 0 ? "" : "The largest 25 deals of each kind are listed. " + F.plural(more, "more change is", "more changes are") + " counted above and not listed.";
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

    var columns = neededColumns(result);
    if (columns.length > 0) {
      lines.push("", "### Coverage needed, worked backwards", "", neededNote(result, F), "");
      lines.push("| Measure | " + columns.map(function (column) { return column.heading; }).join(" | ") + " |");
      lines.push("| --- |" + columns.map(function () { return " --- |"; }).join(""));
      neededRows(result, currency, F).forEach(function (row) {
        lines.push("| " + esc(row.label) + " | " + row.texts.map(function (text) { return esc(text); }).join(" | ") + " |");
      });
    }

    if (result.slip) {
      lines.push("", "### What if some pipeline pushes out", "", slipNote(result, currency, F), "", "| Measure | As it stands | " + esc(slipHeading(result, F)) + " |", "| --- | --- | --- |");
      slipRows(result, currency, F).forEach(function (row) {
        lines.push("| " + esc(row.label) + " | " + esc(row.before) + " | " + esc(row.after) + " |");
      });
      if (result.mode === "deals") {
        lines.push("", "| Stage | Usable pipeline | Pushed out | Left in the period | Weighted |", "| --- | --- | --- | --- | --- |");
        result.slip.stages.forEach(function (stage) {
          lines.push(
            "| " + esc(stage.name) + " | " + money(stage.usableAmount) + " | " + money(stage.pushed) + " (" + F.percent(stage.slipRate) + ") | " +
              money(stage.usableAfter) + " | " + money(stage.weightedAfter) + " |"
          );
        });
      }
    }

    if (result.mode === "deals") {
      lines.push("", "### Weighted pipeline by stage", "", "| Stage | Deals | Open pipeline | Usable pipeline | Win rate | Weighted |", "| --- | --- | --- | --- | --- | --- |");
      result.stages.forEach(function (stage) {
        lines.push(
          "| " + esc(stage.name) + " | " + F.count(stage.count) + " | " + money(stage.amount) + " | " + money(stage.usableAmount) + " | " +
            (stage.rate === null ? NEEDS_MORE : percentText(stage.rate, F)) + " | " + money(stage.weighted) + " |"
        );
      });
      lines.push("", "### Pipeline that cannot close in time", "", lateNote(result, currency, F));

      if (result.next) {
        lines.push("", "### Next period, from the same deals", "", nextNote(result, currency, F), "", "| Measure | Value |", "| --- | --- |");
        nextRows(result, currency, F).forEach(function (row) {
          lines.push("| " + esc(row.label) + " | " + esc(row.text) + " |");
        });
        if (result.next.stages.length > 0) {
          lines.push("", "| Stage | Deals | Starting pipeline | Win rate | Weighted |", "| --- | --- | --- | --- | --- |");
          result.next.stages.forEach(function (stage) {
            lines.push(
              "| " + esc(stage.name) + " | " + F.count(stage.count) + " | " + money(stage.amount) + " | " +
                (stage.rate === null ? NEEDS_MORE : percentText(stage.rate, F)) + " | " + money(stage.weighted) + " |"
            );
          });
        }
      }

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
        lines.push("", "### By owner", "", ownerNote(result, currency, F), "", "| Owner | Deals | Usable pipeline | Weighted | Still to close | Coverage | Expected gap |", "| --- | --- | --- | --- | --- | --- | --- |");
        result.owners.forEach(function (owner) {
          lines.push(
            "| " + esc(owner.name) + " | " + F.count(owner.count) + " | " + money(owner.usableAmount) + " | " + money(owner.weighted) + " | " +
              money(owner.target) + (owner.target === null || owner.targetIsOwn ? "" : result.ownerSplit && result.ownerSplit.typedCount > 0 ? " (even share of the rest)" : " (even share)") + " | " +
              (owner.coverage === null ? "" : F.ratio(owner.coverage)) + " | " + money(owner.gap) + " |"
          );
        });
      }

      if (result.hasGroups) {
        var label = esc(result.groupLabel);
        lines.push("", "### By " + label, "", groupNote(result, currency, F, label), "", "| " + label + " | Deals | Usable pipeline | Weighted | Still to close | Coverage | Expected gap |", "| --- | --- | --- | --- | --- | --- | --- |");
        result.groups.forEach(function (group) {
          lines.push(
            "| " + esc(group.name) + " | " + F.count(group.count) + " | " + money(group.usableAmount) + " | " + money(group.weighted) + " | " +
              (group.target === null ? "Not typed" : money(group.target)) + " | " + (group.coverage === null ? "" : F.ratio(group.coverage)) + " | " +
              (group.target === null ? "" : money(group.gap)) + " |"
          );
        });
      }

      if (result.months) {
        lines.push("", "### Usable pipeline by close month", "", monthNote(result, currency, F));
        if (!result.months.tooMany) {
          lines.push("", "| Close month | Deals | Usable pipeline | Weighted | Still to close | Coverage | Expected gap |", "| --- | --- | --- | --- | --- | --- | --- |");
          monthRows(result, currency, F).forEach(function (row) {
            lines.push("| " + row.map(function (text) { return esc(text); }).join(" | ") + " |");
          });
        }
      }

      if (result.aging) {
        lines.push("", "### Deal aging", "", agingNote(result, currency, F));
        if (result.aging.dated.count > 0) {
          lines.push("", "| Stage | Deals | Average days open | Most days open | Open too long | Amount open too long |", "| --- | --- | --- | --- | --- | --- |");
          agingStageRows(result, currency, F).forEach(function (row) {
            lines.push("| " + row.map(function (text) { return esc(text); }).join(" | ") + " |");
          });
          lines.push("", "| Row in the file | Deal ID | Stage | Owner | Amount | Created | Days open | Open too long |", "| --- | --- | --- | --- | --- | --- | --- | --- |");
          agingDealRows(result, currency, F).forEach(function (row) {
            lines.push("| " + row.map(function (text) { return esc(text); }).join(" | ") + " |");
          });
          if (result.aging.more > 0) lines.push("", agingMore(result, F));
        }
      }

      if (result.compare) {
        lines.push("", "### What changed since the earlier file", "", compareNote(result, currency, F, esc(result.compare.idLabel)), "", "| Measure | Earlier file | Now | Change |", "| --- | --- | --- | --- |");
        compareTotalRows(result, currency, F).forEach(function (row) {
          lines.push("| " + esc(row.label) + " | " + esc(row.earlier) + " | " + esc(row.now) + " | " + esc(row.change) + " |");
        });
        lines.push("", compareTotalsNote(result, currency, F), "", "| What changed | Deals | Amount | Detail |", "| --- | --- | --- | --- |");
        compareKindRows(result, currency, F).forEach(function (row) {
          lines.push("| " + esc(row.label) + " | " + F.count(row.count) + " | " + esc(row.text) + " | " + esc(row.detail) + " |");
        });
        lines.push("", "| From the earlier file to now | Open pipeline |", "| --- | --- |");
        compareBridgeRows(result, currency, F).forEach(function (row) {
          lines.push("| " + esc(row.label) + " | " + esc(row.text) + " |");
        });
        var changed = compareDealRows(result, currency, F);
        if (changed.length > 0) {
          lines.push("", "| Deal ID | Amount | What changed | Earlier file | Now |", "| --- | --- | --- | --- | --- |");
          changed.forEach(function (row) {
            lines.push("| " + row.map(function (text) { return esc(text); }).join(" | ") + " |");
          });
          if (compareMore(result, F) !== "") lines.push("", compareMore(result, F));
        }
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
      return value === null || value === undefined ? "" : cents(value);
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
    neededColumns(result).forEach(function (column, index) {
      neededRows(result, currency, F).forEach(function (row) {
        pad(["Coverage needed, " + column.heading.charAt(0).toLowerCase() + column.heading.slice(1), row.label, row.values[index] === "" ? row.texts[index] : row.values[index]]);
      });
    });
    if (result.slip) {
      pad(["Slippage what-if", "Push out percent, your own assumption", num(result.slip.byStage ? result.slip.pushedShare : result.slip.rate)]);
      slipRows(result, currency, F).forEach(function (row) {
        pad(["Slippage what-if, as it stands", row.label, row.beforeValue === "" ? row.before : row.beforeValue]);
        pad(["Slippage what-if, with pipeline pushed out", row.label, row.afterValue === "" ? row.after : row.afterValue]);
      });
      if (result.mode === "deals")
        result.slip.stages.forEach(function (stage) {
          pad(["Slippage percent by stage", stage.name, num(stage.slipRate)]);
          pad(["Slippage by stage, amount pushed out", stage.name, num(stage.pushed), "", num(stage.usableAmount), num(stage.usableAfter), num(stage.rate), num(stage.weightedAfter)]);
        });
    }
    if (result.next) {
      nextRows(result, currency, F).forEach(function (row) {
        pad(["Next period", row.label, row.value]);
      });
      pad(["Next period", "Cannot close in this period, with no close date in the next one", num(result.next.beyond.amount), result.next.beyond.count]);
      result.next.stages.forEach(function (stage) {
        pad(["Next period stage", stage.name, "", stage.count, num(stage.amount), "", num(stage.rate), num(stage.weighted)]);
      });
    }
    if (result.mode === "deals") {
      pad(["Cannot close in time", "Close date after the period ends", num(result.late.afterEnd.amount), result.late.afterEnd.count]);
      pad(["Cannot close in time", "Created too recently to close in an average cycle", num(result.late.tooNew.amount), result.late.tooNew.count]);
      pad(["Deals to check", REASONS.pastClose, num(result.flags.pastClose.amount), result.flags.pastClose.count]);
      pad(["Deals to check", REASONS.noCloseDate, num(result.flags.noCloseDate.amount), result.flags.noCloseDate.count]);
      pad(["Deals to check", REASONS.noAmount, 0, result.flags.noAmount.count]);
      result.stages.forEach(function (stage) {
        pad(["Stage", stage.name, "", stage.count, num(stage.amount), num(stage.usableAmount), num(stage.rate), num(stage.weighted)]);
      });
      if (result.ownerSplit && result.ownerSplit.typedCount > 0) {
        pad(["Owner split", "Typed owner figures, total", num(result.ownerSplit.typedTotal), result.ownerSplit.typedCount]);
        pad(["Owner split", "Left of the gap, split evenly between the other owners", num(result.ownerSplit.rest), result.ownerSplit.restCount]);
        pad(["Owner split", "Typed owner figures over the gap", num(result.ownerSplit.over)]);
      }
      result.owners.forEach(function (owner) {
        pad(["Owner", owner.name, "", owner.count, num(owner.amount), num(owner.usableAmount), "", num(owner.weighted), num(owner.target), num(owner.coverage), num(owner.gap)]);
      });
      if (result.hasGroups) {
        pad(["Group by", "Column", result.groupLabel]);
        if (result.groupSplit && result.groupSplit.typedCount > 0) {
          pad(["Group split", "Typed group figures, total", num(result.groupSplit.typedTotal), result.groupSplit.typedCount]);
          pad(["Group split", "Left of the gap, with no group", num(result.groupSplit.rest), result.groupSplit.restCount]);
          pad(["Group split", "Typed group figures over the gap", num(result.groupSplit.over)]);
        }
        result.groups.forEach(function (group) {
          pad(["Group", group.name, "", group.count, num(group.amount), num(group.usableAmount), "", num(group.weighted), num(group.target), num(group.coverage), num(group.gap)]);
        });
      }

      // Newer sections go after everything a file from an earlier version
      // holds, so the rows it had stay where they were.
      if (result.months && !result.months.tooMany) {
        var monthSplit = result.months.split;
        if (monthSplit && monthSplit.typedCount > 0) {
          pad(["Close month split", "Typed month figures, total", num(monthSplit.typedTotal), monthSplit.typedCount]);
          pad(["Close month split", "Left of the gap, with no month", num(monthSplit.rest), monthSplit.restCount]);
          pad(["Close month split", "Typed month figures over the gap", num(monthSplit.over)]);
        }
        result.months.rows.forEach(function (row) {
          pad(["Close month", monthLabel(row, F), row.kind === "month" ? row.key : "", row.count, "", num(row.usableAmount), "", num(row.weighted), num(row.target), num(row.coverage), num(row.gap)]);
        });
      }
      if (result.aging) {
        var aging = result.aging;
        pad(["Deal aging", "Counted as open too long after, in days", num(aging.threshold)]);
        pad(["Deal aging", "That number of days is", aging.threshold === null ? "" : aging.thresholdIsOwn ? "Typed for this table" : "The average sales cycle"]);
        pad(["Deal aging", "Average days open", num(aging.average)]);
        pad(["Deal aging", "Longest open, in days", num(aging.longest)]);
        pad(["Deal aging", "Deals with a created date", "", aging.dated.count, num(aging.dated.amount)]);
        pad(["Deal aging", "Open too long", "", aging.threshold === null ? "" : aging.over.count, aging.threshold === null ? "" : num(aging.over.amount)]);
        pad(["Deal aging", "No created date, left out", "", aging.noCreated.count, num(aging.noCreated.amount)]);
        pad(["Deal aging", "Created after the as of date, left out", "", aging.future.count, num(aging.future.amount)]);
        aging.stages.forEach(function (stage) {
          pad(["Deal aging by stage, average days open", stage.name, num(stage.average), stage.count, num(stage.amount)]);
          pad(["Deal aging by stage, longest open in days", stage.name, num(stage.longest)]);
          if (aging.threshold !== null) pad(["Deal aging by stage, open too long", stage.name, "", stage.over.count, num(stage.over.amount)]);
        });
        aging.items.forEach(function (item) {
          pad(["Days open by deal" + (item.over ? ", open too long" : ""), item.id !== "" ? item.id : "Row " + (item.row === null ? "" : item.row) + " in the file", item.days, "", num(item.amount)]);
        });
        if (aging.more > 0) pad(["Days open by deal", "Deals counted and not listed", aging.more]);
      }
      if (result.compare) {
        var compare = result.compare;
        pad(["Earlier file", "Deals matched by the column", compare.idLabel]);
        pad(["Earlier file", "Deals in both files", compare.matched]);
        pad(["Earlier file", "Rows that could not be matched", compare.leftCount]);
        pad(["Earlier file", "Closed won typed for the earlier file", num(compare.earlierClosed)]);
        compareTotalRows(result, currency, F).forEach(function (row) {
          pad(["Earlier file and now", row.label + ", earlier file", row.values[0]]);
          pad(["Earlier file and now", row.label + ", now", row.values[1]]);
          pad(["Earlier file and now", row.label + ", change", row.values[2]]);
        });
        compareKindRows(result, currency, F).forEach(function (row) {
          pad(["Changes since the earlier file", row.label, num(row.key === "amountDown" ? -row.amount : row.amount), row.count]);
          var kind = compare.kinds[row.key];
          if (row.key === "removed") pad(["Changes since the earlier file", "Removed, and in a closed, won or lost stage now", num(kind.nowClosed.amount), kind.nowClosed.count]);
          if (row.key === "closePushed" || row.key === "closePulled") {
            pad(["Changes since the earlier file", row.label + ", average days", num(kind.averageDays)]);
            pad(["Changes since the earlier file", row.label + ", most days", kind.count > 0 ? kind.longest : ""]);
          }
        });
        compareBridgeRows(result, currency, F).forEach(function (row) {
          pad(["Open pipeline, from the earlier file to now", row.label, row.value]);
        });
        compareDealRows(result, currency, F).forEach(function (row) {
          pad(["Changed deal", row[0], row[2] + ". Earlier file: " + row[3] + ". Now: " + row[4] + "."]);
        });
      }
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
    rateText: rateText,
    percentText: percentText,
    dayDistance: dayDistance,
    verdict: verdict,
    coverageNote: coverageNote,
    measures: measures,
    neededColumns: neededColumns,
    neededRows: neededRows,
    neededNote: neededNote,
    chartRows: chartRows,
    reasonText: reasonText,
    lateNote: lateNote,
    ownerNote: ownerNote,
    groupNote: groupNote,
    slipNote: slipNote,
    slipRows: slipRows,
    slipHeading: slipHeading,
    nextNote: nextNote,
    nextRows: nextRows,
    monthLabel: monthLabel,
    monthNote: monthNote,
    monthRows: monthRows,
    agingNote: agingNote,
    agingStageRows: agingStageRows,
    agingDealRows: agingDealRows,
    agingMore: agingMore,
    compareNote: compareNote,
    compareTotalsNote: compareTotalsNote,
    compareTotalRows: compareTotalRows,
    compareKindRows: compareKindRows,
    compareBridgeRows: compareBridgeRows,
    compareDealRows: compareDealRows,
    compareMore: compareMore,
    buildSummary: buildSummary,
    buildCsvRows: buildCsvRows,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PipelineCoverageReport = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
