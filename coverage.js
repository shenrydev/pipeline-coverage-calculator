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

  // inputs: { target, closed, open, winRate, cycleDays, daysLeft, avgDeal, asOfDay,
  //           slip, periodDays, nextTarget }
  //   winRate is a percent from 0 to 100. asOfDay is a day number.
  //   slip        the percent of usable pipeline, by amount, that the person
  //               expects to push out of the period. Their own assumption.
  //   periodDays  the length of a full period in days. The next period starts
  //               the day after this one ends and runs that many days.
  //   nextTarget  the target for the next period.
  // loaded: null, or { deals, stageRates, stageSlips, ownerTargets, hasOwner,
  //                    groupTargets, hasGroup }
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
    OTHER_OWNERS: OTHER_OWNERS,
    MAX_GROUPS: MAX_GROUPS,
    OTHER_GROUPS: OTHER_GROUPS,
    NO_GROUP: NO_GROUP,
    // The one win rate at which the "3x" rule of thumb is right.
    THREE_X_WIN_RATE: 100 / 3,
    clean: clean,
    calculate: calculate,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PipelineCoverageCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
