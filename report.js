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
      .replace(/@(?=[A-Za-z0-9])/g, "@<!-- -->");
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
      return value === null || value === undefined ? "" : Math.round(value * 100) / 100;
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
      var whole = Math.round(part.difference);
      if (whole > 0) return "None. You have " + money(whole) + " more than the " + money(part.pipeline) + " needed";
      return money(part.pipeline) + " - " + money(part.have) + " = " + money(-whole) + (whole === 0 ? ", exactly what is needed" : " short");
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
      return value === null || value === undefined ? "" : Math.round(value * 100) / 100;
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
      return value === null ? "" : Math.round(value * 100) / 100;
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
    buildSummary: buildSummary,
    buildCsvRows: buildCsvRows,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PipelineCoverageReport = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
