// The math. Numbers and a list of deals in, numbers out: no DOM, no network
// and no words. Every figure the page shows comes from calculate().
(function (root) {
  "use strict";

  var MAX_MONEY = 1e12;
  var MAX_DAYS = 3660;
  var MAX_OWNERS = 50;
  var OTHER_OWNERS = "All other owners";
  var MAX_GROUPS = 50;
  var OTHER_GROUPS = "All other groups";
  // The group of a deal whose cell in the grouping column was blank.
  var NO_GROUP = "(unassigned)";
  // The most flagged deals listed one by one. The counts cover all of them.
  var MAX_FLAGGED = 25;
  // The most deals listed by days open, longest first.
  var MAX_AGED = 25;
  // The most months the by month table holds. A longer period shows none.
  var MAX_MONTHS = 24;
  // The most deals listed for each kind of change between two files.
  var MAX_CHANGES = 25;
  var DAY_MS = 86400000;

  // A number of zero or more, capped at `max`. Anything else, such as a blank,
  // text, a negative number or infinity, is null: the input is missing.
  function clean(value, max) {
    var number = value;
    if (typeof value === "string" && /^\s*\d+(\.\d+)?\s*$/.test(value)) number = Number(value);
    if (typeof number !== "number" || !isFinite(number) || number < 0) return null;
    return Math.min(number, max);
  }

  function cleanDay(value) {
    return typeof value === "number" && isFinite(value) && Math.floor(value) === value && value >= 0 && value < 100000 ? value : null;
  }

  function lookup(map, key) {
    return map && typeof map.get === "function" ? clean(map.get(key), MAX_MONEY) : null;
  }

  function tally() {
    return { count: 0, amount: 0 };
  }

  function add(to, amount) {
    to.count++;
    to.amount += amount;
  }

  // One owner's share of the deals, as the deals are read.
  function bucket(name) {
    return { name: name, count: 0, amount: 0, usableAmount: 0, weighted: 0, weightedKnown: true };
  }

  // The buckets of a Map as a list, largest open pipeline first. Past `max`
  // of them, the smallest are added together in one row named `otherName`.
  function ranked(map, max, otherName) {
    var list = Array.from(map.values()).sort(function (a, b) {
      return b.amount - a.amount || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
    if (list.length > max) {
      var rest = list.slice(max - 1);
      list = list.slice(0, max - 1);
      var other = bucket(otherName);
      other.lumped = rest.length;
      rest.forEach(function (entry) {
        other.count += entry.count;
        other.amount += entry.amount;
        other.usableAmount += entry.usableAmount;
        other.weighted += entry.weighted;
        if (!entry.weightedKnown) other.weightedKnown = false;
      });
      list.push(other);
    }
    return list;
  }

  // Coverage and expected gap for one row, against what it still has to close.
  function settle(entry, target, isOwn) {
    entry.target = target;
    entry.targetIsOwn = isOwn;
    if (!entry.weightedKnown) entry.weighted = null;
    entry.coverage = target !== null && target > 0 ? entry.usableAmount / target : null;
    entry.gap = target === null || entry.weighted === null ? null : Math.max(0, target - entry.weighted);
    delete entry.weightedKnown;
  }

  // Where a weighted pipeline lands against the target, and the new pipeline
  // and deals it takes to close what is left. Used once for the pipeline as
  // it stands and once more for the slippage what-if.
  function outcome(weighted, closedSoFar, target, hasTarget, rate, avgDeal) {
    var out = {};
    out.landing = weighted === null ? null : closedSoFar + weighted;
    out.shortfall = hasTarget && out.landing !== null ? Math.max(0, target - out.landing) : null;
    out.surplus = hasTarget && out.landing !== null ? Math.max(0, out.landing - target) : null;
    out.short = out.shortfall !== null && out.shortfall > 0;
    // New pipeline closes at the overall win rate, so the amount to create is
    // the shortfall divided by it.
    out.newPipeline = null;
    out.newDeals = null;
    if (out.shortfall === 0) {
      out.newPipeline = 0;
      out.newDeals = 0;
    } else if (out.short && rate !== null && rate > 0) {
      out.newPipeline = out.shortfall / rate;
      if (avgDeal !== null && avgDeal > 0) out.newDeals = Math.ceil(out.newPipeline / avgDeal - 1e-9);
    }
    return out;
  }

  // The open pipeline it takes to close a gap, worked backwards from a win
  // rate, set beside the pipeline there is. `fraction` is the win rate as a
  // share from 0 to 1. Null when the gap or the rate is not known.
  function backwards(gap, fraction, have) {
    if (gap === null || fraction === null) return null;
    var out = {
      rate: fraction * 100,
      pipeline: null,
      coverage: null,
      have: have,
      haveCoverage: have !== null && gap > 0 ? have / gap : null,
      // The pipeline there is less the pipeline needed. Below zero is short.
      difference: null,
    };
    if (fraction > 0) {
      out.pipeline = gap / fraction;
      out.coverage = 1 / fraction;
      if (have !== null) out.difference = have - out.pipeline;
    }
    return out;
  }

  // The calendar month a day number falls in, counted in months from year 0.
  function monthOf(day) {
    var date = new Date(day * DAY_MS);
    return date.getUTCFullYear() * 12 + date.getUTCMonth();
  }

  function firstDayOf(month) {
    return Math.round(Date.UTC(Math.floor(month / 12), month % 12, 1) / DAY_MS);
  }

  // "2027-03" for a month counted from year 0. Made from numbers only, so it
  // is safe to use as the name of a typed figure.
  function monthKey(month) {
    var number = (month % 12) + 1;
    return Math.floor(month / 12) + "-" + (number < 10 ? "0" : "") + number;
  }

  // The deals of one file by their ID. A deal with no ID, or with an ID that
  // another row of the same file has too, cannot be matched with anything.
  function byId(deals) {
    var out = { map: new Map(), repeated: new Set(), blank: tally(), duplicate: tally(), count: 0, amount: 0 };
    var seen = new Map();
    deals.forEach(function (deal) {
      if (!deal || typeof deal !== "object") return;
      var amount = clean(deal.amount, MAX_MONEY);
      var entry = {
        id: typeof deal.id === "string" ? deal.id : "",
        row: typeof deal.row === "number" ? deal.row : null,
        amount: amount === null ? 0 : amount,
        stage: typeof deal.stage === "string" ? deal.stage : "",
        closeDay: cleanDay(deal.closeDay),
      };
      out.count++;
      out.amount += entry.amount;
      if (entry.id === "") add(out.blank, entry.amount);
      else if (seen.has(entry.id)) {
        out.repeated.add(entry.id);
        seen.get(entry.id).push(entry);
      } else seen.set(entry.id, [entry]);
    });
    seen.forEach(function (entries, id) {
      if (entries.length === 1) out.map.set(id, entries[0]);
      else
        entries.forEach(function (entry) {
          add(out.duplicate, entry.amount);
        });
    });
    return out;
  }

  // What changed between two files of open deals, matched by the deal ID.
  //   nowDeals, earlierDeals  lists from deals.js, each deal with an `id`
  //   options  { stageRates, nowClosed, hasStage, hasClose }
  //     stageRates  a Map from stage name to the win rate typed for it. A
  //                 stage counts as further along when its rate is higher.
  //                 With no rate typed for either stage, a move has no
  //                 direction.
  //     nowClosed   the rows of the file loaded now that were left out for
  //                 being in a closed, won or lost stage: { id, stage }.
  //     hasStage, hasClose  false when either file has no such column.
  // Each kind of change has a count, an amount, and the first few deals.
  function compare(nowDeals, earlierDeals, options) {
    var settings = options || {};
    var now = byId(Array.isArray(nowDeals) ? nowDeals : []);
    var earlier = byId(Array.isArray(earlierDeals) ? earlierDeals : []);
    var hasStage = settings.hasStage !== false;
    var hasClose = settings.hasClose !== false;
    var closedNow = new Map();
    if (Array.isArray(settings.nowClosed))
      settings.nowClosed.forEach(function (entry) {
        if (entry && typeof entry.id === "string" && !closedNow.has(entry.id)) closedNow.set(entry.id, typeof entry.stage === "string" ? entry.stage : "");
      });
    function kind() {
      return { count: 0, amount: 0, all: [] };
    }
    var kinds = {
      added: kind(),
      removed: kind(),
      amountUp: kind(),
      amountDown: kind(),
      stageForward: kind(),
      stageBack: kind(),
      stageMoved: kind(),
      closePushed: kind(),
      closePulled: kind(),
    };
    function note(name, amount, item) {
      kinds[name].count++;
      kinds[name].amount += amount;
      kinds[name].all.push(item);
    }
    var matched = 0;
    // An ID repeated in either file is left out of both sides.
    function usable(id) {
      return !now.repeated.has(id) && !earlier.repeated.has(id);
    }
    var skippedNow = tally();
    var skippedEarlier = tally();
    kinds.removed.nowClosed = tally();
    kinds.closePushed.days = 0;
    kinds.closePushed.longest = 0;
    kinds.closePulled.days = 0;
    kinds.closePulled.longest = 0;
    now.map.forEach(function (deal, id) {
      if (!usable(id)) {
        add(skippedNow, deal.amount);
        return;
      }
      var before = earlier.map.get(id);
      if (!before) {
        note("added", deal.amount, { id: id, row: deal.row, amount: deal.amount, value: deal.amount, before: null, after: deal.stage, days: null });
        return;
      }
      matched++;
      var change = deal.amount - before.amount;
      if (Math.abs(change) >= 0.005)
        note(change > 0 ? "amountUp" : "amountDown", Math.abs(change), { id: id, row: deal.row, amount: Math.abs(change), value: deal.amount, before: before.amount, after: deal.amount, days: null });
      if (hasStage && deal.stage !== before.stage) {
        var rateNow = lookup(settings.stageRates, deal.stage);
        var rateBefore = lookup(settings.stageRates, before.stage);
        var way = rateNow === null || rateBefore === null || rateNow === rateBefore ? "stageMoved" : rateNow > rateBefore ? "stageForward" : "stageBack";
        note(way, deal.amount, { id: id, row: deal.row, amount: deal.amount, value: deal.amount, before: before.stage, after: deal.stage, days: null });
      }
      if (hasClose && deal.closeDay !== null && before.closeDay !== null && deal.closeDay !== before.closeDay) {
        var days = Math.abs(deal.closeDay - before.closeDay);
        var moved = kinds[deal.closeDay > before.closeDay ? "closePushed" : "closePulled"];
        moved.days += days;
        moved.longest = Math.max(moved.longest, days);
        note(deal.closeDay > before.closeDay ? "closePushed" : "closePulled", deal.amount, { id: id, row: deal.row, amount: deal.amount, value: deal.amount, before: before.closeDay, after: deal.closeDay, days: days });
      }
    });
    earlier.map.forEach(function (deal, id) {
      if (!usable(id)) {
        add(skippedEarlier, deal.amount);
        return;
      }
      if (now.map.has(id)) return;
      var item = { id: id, row: deal.row, amount: deal.amount, value: deal.amount, before: deal.stage, after: null, days: null };
      // Where it went, when the file loaded now still has the row.
      if (closedNow.has(id)) {
        item.after = closedNow.get(id);
        add(kinds.removed.nowClosed, deal.amount);
      }
      note("removed", deal.amount, item);
    });
    Object.keys(kinds).forEach(function (name) {
      var entry = kinds[name];
      // Largest first, and by ID after that, so the list does not depend on
      // the order of the rows in a file.
      entry.all.sort(function (a, b) {
        return b.amount - a.amount || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      });
      entry.items = entry.all.slice(0, MAX_CHANGES);
      entry.more = entry.all.length - entry.items.length;
      delete entry.all;
    });
    ["closePushed", "closePulled"].forEach(function (name) {
      kinds[name].averageDays = kinds[name].count > 0 ? kinds[name].days / kinds[name].count : null;
    });
    // Rows that could not be matched, on each side: no ID, or an ID that is
    // there more than once.
    var left = {
      now: { blank: now.blank, duplicate: { count: now.duplicate.count + skippedNow.count, amount: now.duplicate.amount + skippedNow.amount } },
      earlier: { blank: earlier.blank, duplicate: { count: earlier.duplicate.count + skippedEarlier.count, amount: earlier.duplicate.amount + skippedEarlier.amount } },
    };
    var leftNow = left.now.blank.amount + left.now.duplicate.amount;
    var leftEarlier = left.earlier.blank.amount + left.earlier.duplicate.amount;
    return {
      matched: matched,
      nowCount: now.count,
      earlierCount: earlier.count,
      hasStage: hasStage,
      hasClose: hasClose,
      kinds: kinds,
      left: left,
      leftCount: left.now.blank.count + left.now.duplicate.count + left.earlier.blank.count + left.earlier.duplicate.count,
      // From the earlier open pipeline to the open pipeline now, step by step.
      bridge: {
        earlier: earlier.amount,
        added: kinds.added.amount,
        removed: kinds.removed.amount,
        up: kinds.amountUp.amount,
        down: kinds.amountDown.amount,
        other: leftNow - leftEarlier,
        now: now.amount,
      },
    };
  }

  // inputs: { target, closed, open, winRate, cycleDays, daysLeft, avgDeal, asOfDay,
  //           slip, periodDays, nextTarget }
  //   winRate is a percent from 0 to 100. asOfDay is a day number.
  //   slip        the percent of usable pipeline, by amount, that the person
  //               expects to push out of the period. Their own assumption.
  //   periodDays  the length of a full period in days. The next period starts
  //               the day after this one ends and runs that many days.
  //   nextTarget  the target for the next period.
  //   agingDays   the number of days after which a deal counts as open too
  //               long. Left out, the average sales cycle is used.
  // loaded: null, or { deals, stageRates, stageSlips, ownerTargets, hasOwner,
  //                    groupTargets, hasGroup, hasCreated, monthTargets,
  //                    earlier, nowClosed }
  //   deals         the list from deals.js
  //   stageRates    a Map from stage name to a win rate percent. A stage that
  //                 is not in it uses the overall win rate.
  //   stageSlips    a Map from stage name to a push out percent. A stage that
  //                 is not in it uses the overall percent.
  //   ownerTargets  a Map from owner name to the amount that owner still has
  //                 to close. An owner that is not in it gets an even share
  //                 of what the typed figures leave of the gap.
  //   groupTargets  a Map from group name to the amount that group still has
  //                 to close. A group that is not in it has no figure, so it
  //                 gets no coverage and no gap: the gap is never split
  //                 between groups, because nothing says how it divides.
  //   hasGroup      true when the deals carry a group, from a column the
  //                 person picked.
  //   groupLabel    the header of that column, to name the table.
  //   hasCreated    true when a created date column is picked.
  //   monthTargets  a Map from a month, written as 2027-03, to the amount
  //                 that month still has to close. A month that is not in it
  //                 has no figure: a target is never split between months.
  //   earlier       null, or an earlier file of the same deals to compare
  //                 with: { deals, closed, hasStage, hasClose }. `closed` is
  //                 closed won on the day of that file, when it is known.
  //   nowClosed     the rows of the file loaded now that sit in a closed,
  //                 won or lost stage, as deals.js lists them.
  function calculate(inputs, loaded) {
    var source = inputs || {};
    var target = clean(source.target, MAX_MONEY);
    var closed = clean(source.closed, MAX_MONEY);
    var winRate = clean(source.winRate, 100);
    var cycleDays = clean(source.cycleDays, MAX_DAYS);
    var daysLeft = clean(source.daysLeft, MAX_DAYS);
    var avgDeal = clean(source.avgDeal, MAX_MONEY);
    var asOfDay = cleanDay(source.asOfDay);
    var slip = clean(source.slip, 100);
    var periodDays = clean(source.periodDays, MAX_DAYS);
    var nextTarget = clean(source.nextTarget, MAX_MONEY);
    var agingDays = clean(source.agingDays, MAX_DAYS);
    if (agingDays !== null) agingDays = Math.floor(agingDays);
    if (daysLeft !== null) daysLeft = Math.floor(daysLeft);
    if (cycleDays !== null) cycleDays = Math.ceil(cycleDays);
    if (periodDays !== null) periodDays = Math.floor(periodDays);
    if (periodDays !== null && periodDays < 1) periodDays = null;

    var deals = loaded && Array.isArray(loaded.deals) ? loaded.deals : null;
    var closedSoFar = closed === null ? 0 : closed;
    var hasTarget = target !== null && target > 0;
    var remaining = hasTarget ? Math.max(0, target - closedSoFar) : null;
    var met = hasTarget && closedSoFar >= target;
    var periodEndDay = asOfDay !== null && daysLeft !== null ? asOfDay + daysLeft : null;
    var rate = winRate === null ? null : winRate / 100;

    var result = {
      mode: deals ? "deals" : "quick",
      inputs: {
        target: target,
        closed: closed,
        winRate: winRate,
        cycleDays: cycleDays,
        daysLeft: daysLeft,
        avgDeal: avgDeal,
        asOfDay: asOfDay,
        slip: slip,
        periodDays: periodDays,
        nextTarget: nextTarget,
        agingDays: agingDays,
      },
      hasTarget: hasTarget,
      met: met,
      remaining: remaining,
      over: met ? closedSoFar - target : 0,
      periodEndDay: periodEndDay,
      dealCount: 0,
      late: { afterEnd: tally(), tooNew: tally(), total: tally() },
      flags: { pastClose: tally(), noAmount: tally(), noCloseDate: tally(), total: 0, items: [], more: 0 },
      stages: [],
      owners: [],
      hasOwners: false,
      ownerSplit: null,
      groups: [],
      hasGroups: false,
      groupSplit: null,
      groupLabel: "",
      slip: null,
      next: null,
      aging: null,
      months: null,
      compare: null,
    };

    var open;
    var usable;
    var weighted;
    // The what-if: the pipeline that is left, and what it is worth weighted,
    // once the share the person expects to push out is taken off.
    var slipOn = slip !== null && slip > 0;
    var slipStages = [];
    var pushed = null;
    var usableAfter = null;
    var weightedAfter = null;
    if (deals) {
      // The next period, when its length is known: the same number of days,
      // starting the day after this one ends.
      var next =
        periodEndDay !== null && periodDays !== null
          ? { startDay: periodEndDay + 1, endDay: periodEndDay + periodDays, count: 0, amount: 0, weighted: 0, stages: [], beyond: tally() }
          : null;
      var nextMap = new Map();
      var stageRates = loaded.stageRates;
      var stageMap = new Map();
      var ownerMap = new Map();
      var hasGroup = loaded.hasGroup === true;
      var groupMap = new Map();
      // Days open: the as of date less the created date. A deal counts as
      // open too long past the person's own number of days, or their average
      // sales cycle when they typed none. There is no other threshold.
      var agingLimit = agingDays !== null ? agingDays : cycleDays;
      var aging = {
        threshold: agingLimit,
        thresholdIsOwn: agingDays !== null,
        dated: tally(),
        noCreated: tally(),
        future: tally(),
        over: tally(),
        days: 0,
        average: null,
        longest: null,
        stages: [],
        items: [],
        more: 0,
      };
      var agingMap = new Map();
      var aged = [];
      var anyCreated = false;
      // Usable pipeline by the month of the close date, from the as of date
      // to the end of the period.
      var months = null;
      if (asOfDay !== null && periodEndDay !== null) {
        var firstMonth = monthOf(asOfDay);
        var lastMonth = monthOf(periodEndDay);
        months = { fromDay: asOfDay, toDay: periodEndDay, tooMany: lastMonth - firstMonth + 1 > MAX_MONTHS, rows: [], split: null };
        if (!months.tooMany) {
          var monthRow = function (kind, month) {
            var row = bucket(kind === "month" ? monthKey(month) : kind);
            row.kind = kind;
            delete row.name;
            if (kind === "month") {
              row.key = monthKey(month);
              row.year = Math.floor(month / 12);
              row.month = (month % 12) + 1;
              // The part of the month that is inside the period.
              row.fromDay = Math.max(asOfDay, firstDayOf(month));
              row.toDay = Math.min(periodEndDay, firstDayOf(month + 1) - 1);
              row.whole = row.fromDay === firstDayOf(month) && row.toDay === firstDayOf(month + 1) - 1;
            }
            months.rows.push(row);
            return row;
          };
          months.passed = monthRow("passed");
          months.byMonth = [];
          for (var month = firstMonth; month <= lastMonth; month++) months.byMonth.push(monthRow("month", month));
          months.none = monthRow("none");
        }
      }
      open = 0;
      usable = 0;
      deals.forEach(function (deal) {
        if (!deal || typeof deal !== "object") return;
        var amount = clean(deal.amount, MAX_MONEY);
        var value = amount === null ? 0 : amount;
        var closeDay = cleanDay(deal.closeDay);
        var createdDay = cleanDay(deal.createdDay);
        var stageName = typeof deal.stage === "string" ? deal.stage : "";
        var ownerName = typeof deal.owner === "string" ? deal.owner : "";
        result.dealCount++;
        open += value;

        // Cannot close in time: the close date is after the period ends, or
        // the deal is so new that an average cycle runs past the end.
        var late = null;
        if (periodEndDay !== null && closeDay !== null && closeDay > periodEndDay) late = "afterEnd";
        else if (periodEndDay !== null && createdDay !== null && cycleDays !== null && createdDay + cycleDays > periodEndDay) late = "tooNew";
        if (late) {
          add(result.late[late], value);
          add(result.late.total, value);
        }

        var reasons = [];
        if (amount === null || amount === 0) {
          reasons.push("noAmount");
          add(result.flags.noAmount, 0);
        }
        if (asOfDay !== null && closeDay !== null && closeDay < asOfDay) {
          reasons.push("pastClose");
          add(result.flags.pastClose, value);
        }
        if (loaded.hasClose && closeDay === null) {
          reasons.push("noCloseDate");
          add(result.flags.noCloseDate, value);
        }
        if (reasons.length > 0) {
          result.flags.total++;
          if (result.flags.items.length < MAX_FLAGGED)
            result.flags.items.push({
              row: typeof deal.row === "number" ? deal.row : null,
              amount: amount,
              stage: stageName,
              owner: ownerName,
              closeDay: closeDay,
              reasons: reasons,
            });
          else result.flags.more++;
        }

        var stage = stageMap.get(stageName);
        if (!stage) {
          var typed = lookup(stageRates, stageName);
          stage = {
            name: stageName,
            count: 0,
            amount: 0,
            usableCount: 0,
            usableAmount: 0,
            rate: typed === null ? winRate : Math.min(typed, 100),
            rateIsOwn: typed !== null,
            weighted: 0,
          };
          stageMap.set(stageName, stage);
          result.stages.push(stage);
        }
        stage.count++;
        stage.amount += value;

        var owner = ownerMap.get(ownerName);
        if (!owner) {
          owner = bucket(ownerName);
          ownerMap.set(ownerName, owner);
        }
        // A deal counts once for its owner and once for its group, with the
        // same rules for both.
        var holders = [owner];
        if (hasGroup) {
          var groupName = typeof deal.group === "string" && deal.group !== "" ? deal.group : NO_GROUP;
          var group = groupMap.get(groupName);
          if (!group) {
            group = bucket(groupName);
            groupMap.set(groupName, group);
          }
          holders.push(group);
        }
        holders.forEach(function (holder) {
          holder.count++;
          holder.amount += value;
          if (late) return;
          holder.usableAmount += value;
          if (stage.rate === null) holder.weightedKnown = false;
          else holder.weighted += (value * stage.rate) / 100;
        });

        if (createdDay !== null) anyCreated = true;
        if (asOfDay !== null) {
          var agingStage = agingMap.get(stageName);
          if (!agingStage) {
            agingStage = { name: stageName, count: 0, amount: 0, days: 0, average: null, longest: null, over: tally(), noCreated: 0 };
            agingMap.set(stageName, agingStage);
            aging.stages.push(agingStage);
          }
          if (createdDay === null) {
            add(aging.noCreated, value);
            agingStage.noCreated++;
          } else if (createdDay > asOfDay) add(aging.future, value);
          else {
            var daysOpen = asOfDay - createdDay;
            var isOver = agingLimit !== null && daysOpen > agingLimit;
            add(aging.dated, value);
            add(agingStage, value);
            aging.days += daysOpen;
            agingStage.days += daysOpen;
            aging.longest = aging.longest === null ? daysOpen : Math.max(aging.longest, daysOpen);
            agingStage.longest = agingStage.longest === null ? daysOpen : Math.max(agingStage.longest, daysOpen);
            if (isOver) {
              add(aging.over, value);
              add(agingStage.over, value);
            }
            aged.push({
              row: typeof deal.row === "number" ? deal.row : null,
              id: typeof deal.id === "string" ? deal.id : "",
              stage: stageName,
              owner: ownerName,
              amount: amount,
              createdDay: createdDay,
              days: daysOpen,
              over: isOver,
            });
          }
        }

        if (!late && months && !months.tooMany) {
          var monthHolder =
            closeDay === null ? months.none : closeDay < asOfDay ? months.passed : months.byMonth[monthOf(closeDay) - monthOf(asOfDay)];
          // A deal that is not late has a close date on or before the day
          // the period ends, so there is always a row for it.
          if (monthHolder) {
            monthHolder.count++;
            monthHolder.amount += value;
            monthHolder.usableAmount += value;
            if (stage.rate === null) monthHolder.weightedKnown = false;
            else monthHolder.weighted += (value * stage.rate) / 100;
          }
        }

        if (!late) {
          usable += value;
          stage.usableCount++;
          stage.usableAmount += value;
          if (stage.rate !== null) stage.weighted += (value * stage.rate) / 100;
        } else if (next) {
          // A deal that cannot close in this period starts the next one when
          // its close date falls inside it. Any other is counted as beyond.
          if (closeDay !== null && closeDay >= next.startDay && closeDay <= next.endDay) {
            var nextStage = nextMap.get(stageName);
            if (!nextStage) {
              nextStage = { name: stageName, count: 0, amount: 0, rate: stage.rate, weighted: 0 };
              nextMap.set(stageName, nextStage);
              next.stages.push(nextStage);
            }
            add(next, value);
            add(nextStage, value);
          } else add(next.beyond, value);
        }
      });
      if (asOfDay !== null && (loaded.hasCreated === true || anyCreated)) {
        aging.average = aging.dated.count > 0 ? aging.days / aging.dated.count : null;
        aging.stages.forEach(function (entry) {
          entry.average = entry.count > 0 ? entry.days / entry.count : null;
        });
        // Longest open first, and by the row in the file after that.
        aged.sort(function (a, b) {
          return b.days - a.days || (a.row === null ? 0 : a.row) - (b.row === null ? 0 : b.row);
        });
        aging.items = aged.slice(0, MAX_AGED);
        aging.more = aged.length - aging.items.length;
        result.aging = aging;
      }

      if (months && (loaded.hasClose === true || months.tooMany || months.rows.some(function (row) { return row.kind !== "none" && row.count > 0; }))) {
        if (!months.tooMany) {
          // A month has a figure only when one is typed for it, as a group has.
          var monthTyped = 0;
          var monthTotal = 0;
          months.rows.forEach(function (row) {
            var typedMonth = row.kind === "month" ? lookup(loaded.monthTargets, row.key) : null;
            if (typedMonth !== null) {
              monthTyped++;
              monthTotal += typedMonth;
            }
            settle(row, typedMonth, typedMonth !== null);
            delete row.amount;
            delete row.targetIsOwn;
          });
          if (remaining !== null)
            months.split = {
              typedCount: monthTyped,
              typedTotal: monthTotal,
              restCount: months.byMonth.length - monthTyped,
              rest: Math.max(0, remaining - monthTotal),
              over: Math.max(0, monthTotal - remaining),
            };
          delete months.passed;
          delete months.none;
          delete months.byMonth;
        }
        result.months = months;
      }

      if (next) {
        next.stages.forEach(function (nextStage) {
          if (nextStage.rate === null) {
            nextStage.weighted = null;
            if (nextStage.amount > 0) next.weighted = null;
          } else {
            nextStage.weighted = (nextStage.amount * nextStage.rate) / 100;
            if (next.weighted !== null) next.weighted += nextStage.weighted;
          }
        });
        next.target = nextTarget;
        next.coverage = nextTarget !== null && nextTarget > 0 ? next.amount / nextTarget : null;
        result.next = next;
      }
      // The weighted total is the sum over the stages. It is unknown when a
      // stage has no rate of its own and there is no overall win rate either.
      weighted = 0;
      result.stages.forEach(function (stage) {
        if (stage.rate === null) {
          stage.weighted = null;
          if (stage.usableAmount > 0) weighted = null;
        } else if (weighted !== null) weighted += stage.weighted;
      });

      // Each stage loses its own push out percent, or the overall one.
      pushed = 0;
      usableAfter = 0;
      weightedAfter = 0;
      result.stages.forEach(function (stage) {
        var typedSlip = lookup(loaded.stageSlips, stage.name);
        var stageSlip = typedSlip === null ? (slip === null ? 0 : slip) : Math.min(typedSlip, 100);
        if (typedSlip !== null && stageSlip > 0) slipOn = true;
        var left = (stage.usableAmount * (100 - stageSlip)) / 100;
        var entry = {
          name: stage.name,
          usableAmount: stage.usableAmount,
          slipRate: stageSlip,
          slipIsOwn: typedSlip !== null,
          pushed: stage.usableAmount - left,
          usableAfter: left,
          rate: stage.rate,
          weightedAfter: stage.rate === null ? null : (left * stage.rate) / 100,
        };
        slipStages.push(entry);
        pushed += entry.pushed;
        usableAfter += left;
        if (entry.weightedAfter === null) {
          if (left > 0) weightedAfter = null;
        } else if (weightedAfter !== null) weightedAfter += entry.weightedAfter;
      });

      if (loaded.hasOwner) {
        var owners = ranked(ownerMap, MAX_OWNERS, OTHER_OWNERS);
        // What each owner typed comes off the gap first. What is left is
        // split evenly between the owners with no figure of their own.
        var typedCount = 0;
        var typedTotal = 0;
        owners.forEach(function (owner) {
          owner.typed = owner.lumped ? null : lookup(loaded.ownerTargets, owner.name);
          if (owner.typed !== null) {
            typedCount++;
            typedTotal += owner.typed;
          }
        });
        var restCount = owners.length - typedCount;
        var rest = remaining === null ? null : Math.max(0, remaining - typedTotal);
        var share = rest === null || restCount === 0 ? null : rest / restCount;
        owners.forEach(function (owner) {
          settle(owner, owner.typed === null ? share : owner.typed, owner.typed !== null);
          delete owner.typed;
        });
        result.owners = owners;
        result.hasOwners = true;
        if (remaining !== null)
          result.ownerSplit = {
            typedCount: typedCount,
            typedTotal: typedTotal,
            restCount: restCount,
            rest: rest,
            share: share,
            // More was typed than there is left to close.
            over: Math.max(0, typedTotal - remaining),
            // Every owner has a figure, and together they fall short of the gap.
            under: restCount === 0 ? Math.max(0, remaining - typedTotal) : 0,
          };
      }

      if (hasGroup) {
        // A group has a figure only when one is typed for it. The same math
        // as an owner row then applies. Nothing is shared out between groups.
        var groups = ranked(groupMap, MAX_GROUPS, OTHER_GROUPS);
        var groupTyped = 0;
        var groupTotal = 0;
        groups.forEach(function (group) {
          var typedGroup = group.lumped ? null : lookup(loaded.groupTargets, group.name);
          if (typedGroup !== null) {
            groupTyped++;
            groupTotal += typedGroup;
          }
          settle(group, typedGroup, typedGroup !== null);
        });
        result.groups = groups;
        result.hasGroups = true;
        // The header of the column picked, kept only to name the table.
        result.groupLabel = typeof loaded.groupLabel === "string" && loaded.groupLabel !== "" ? loaded.groupLabel : "Group";
        if (remaining !== null)
          result.groupSplit = {
            typedCount: groupTyped,
            typedTotal: groupTotal,
            restCount: groups.length - groupTyped,
            // What the typed figures leave of the gap, assigned to no group.
            rest: Math.max(0, remaining - groupTotal),
            over: Math.max(0, groupTotal - remaining),
          };
      }
    } else {
      open = clean(source.open, MAX_MONEY);
      usable = open;
      weighted = open === null || rate === null ? null : open * rate;
      if (open !== null && slip !== null) {
        usableAfter = (open * (100 - slip)) / 100;
        pushed = open - usableAfter;
        weightedAfter = rate === null ? null : usableAfter * rate;
      }
    }

    result.open = open;
    result.usable = usable;
    result.weighted = weighted;
    result.coverage = remaining !== null && remaining > 0 && open !== null ? open / remaining : null;
    result.usableCoverage = remaining !== null && remaining > 0 && usable !== null ? usable / remaining : null;
    // The coverage this team needs is one divided by its own win rate.
    result.neededCoverage = rate !== null && rate > 0 ? 1 / rate : null;
    result.zeroWinRate = rate === 0;

    // The same question asked as an amount: how much open pipeline closes
    // the gap. Once from the overall win rate, and once more from the stage
    // rates when at least one is typed. The stage version uses the blended
    // rate of the usable pipeline, its weighted amount over its amount, so
    // it assumes more pipeline would sit in the same mix of stages.
    var typedStage = result.stages.some(function (stage) {
      return stage.rateIsOwn;
    });
    result.needed = {
      overall: backwards(remaining, rate, usable),
      byStage: typedStage && weighted !== null && usable > 0 ? backwards(remaining, weighted / usable, usable) : null,
    };
    if (result.needed.byStage) {
      result.needed.byStage.weighted = weighted;
      // Written this way round so that no rounded rate sits in the middle.
      if (weighted > 0) result.needed.byStage.pipeline = (remaining * usable) / weighted;
      if (weighted > 0) result.needed.byStage.difference = usable - result.needed.byStage.pipeline;
    }

    var base = outcome(weighted, closedSoFar, target, hasTarget, rate, avgDeal);
    Object.keys(base).forEach(function (key) {
      result[key] = base[key];
    });

    // The same figures with the person's own slippage assumption applied.
    if (slipOn) {
      var after = outcome(weightedAfter, closedSoFar, target, hasTarget, rate, avgDeal);
      after.rate = slip;
      after.byStage = slipStages.some(function (entry) {
        return entry.slipIsOwn;
      });
      after.pushed = pushed;
      after.pushedShare = pushed !== null && usable !== null && usable > 0 ? (pushed / usable) * 100 : null;
      after.usable = usableAfter;
      after.usableCoverage = remaining !== null && remaining > 0 && usableAfter !== null ? usableAfter / remaining : null;
      after.weighted = weightedAfter;
      after.stages = slipStages;
      result.slip = after;
    }

    // What changed since an earlier file of the same deals. Both files are
    // measured with the same inputs, so the change is what the deals did.
    // Closed won may differ, when the person knows what it was on that day.
    if (deals && loaded.earlier && Array.isArray(loaded.earlier.deals)) {
      var earlierClosed = clean(loaded.earlier.closed, MAX_MONEY);
      var then = calculate(
        {
          target: target,
          closed: earlierClosed === null ? closed : earlierClosed,
          winRate: winRate,
          cycleDays: cycleDays,
          daysLeft: daysLeft,
          avgDeal: avgDeal,
          asOfDay: asOfDay,
        },
        { deals: loaded.earlier.deals, stageRates: loaded.stageRates, hasClose: loaded.hasClose }
      );
      var changes = compare(deals, loaded.earlier.deals, {
        stageRates: loaded.stageRates,
        nowClosed: loaded.nowClosed,
        hasStage: loaded.earlier.hasStage,
        hasClose: loaded.earlier.hasClose,
      });
      var side = function (from) {
        return {
          count: from.dealCount,
          open: from.open,
          late: from.late.total.amount,
          usable: from.usable,
          weighted: from.weighted,
          remaining: from.remaining,
          coverage: from.usableCoverage,
        };
      };
      changes.earlier = side(then);
      changes.now = side({ dealCount: result.dealCount, open: open, late: result.late, usable: usable, weighted: weighted, remaining: remaining, usableCoverage: result.usableCoverage });
      changes.closedIsOwn = earlierClosed !== null;
      changes.earlierClosed = earlierClosed;
      // Stage moves have a direction only where a win rate is typed.
      changes.ratesTyped = typedStage;
      // The header of the deal ID column, kept only to name it in the notes.
      changes.idLabel = typeof loaded.earlier.idLabel === "string" && loaded.earlier.idLabel !== "" ? loaded.earlier.idLabel : "Deal ID";
      result.compare = changes;
    }

    // The last day a deal can be created and still close in the period.
    result.createByDay = periodEndDay !== null && cycleDays !== null ? periodEndDay - cycleDays : null;
    result.createByPassed = result.createByDay !== null && result.createByDay < asOfDay;
    result.daysToCreate = result.createByDay === null ? null : result.createByDay - asOfDay;
    return result;
  }

  var api = {
    MAX_MONEY: MAX_MONEY,
    MAX_DAYS: MAX_DAYS,
    MAX_OWNERS: MAX_OWNERS,
    MAX_FLAGGED: MAX_FLAGGED,
    MAX_AGED: MAX_AGED,
    MAX_MONTHS: MAX_MONTHS,
    MAX_CHANGES: MAX_CHANGES,
    OTHER_OWNERS: OTHER_OWNERS,
    MAX_GROUPS: MAX_GROUPS,
    OTHER_GROUPS: OTHER_GROUPS,
    NO_GROUP: NO_GROUP,
    // The one win rate at which the "3x" rule of thumb is right.
    THREE_X_WIN_RATE: 100 / 3,
    clean: clean,
    compare: compare,
    calculate: calculate,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PipelineCoverageCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
