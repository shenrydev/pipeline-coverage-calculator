// The math. Numbers and a list of deals in, numbers out: no DOM, no network
// and no words. Every figure the page shows comes from calculate().
(function (root) {
  "use strict";

  var MAX_MONEY = 1e12;
  var MAX_DAYS = 3660;
  var MAX_OWNERS = 50;
  var OTHER_OWNERS = "All other owners";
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

  // inputs: { target, closed, open, winRate, cycleDays, daysLeft, avgDeal, asOfDay }
  //   winRate is a percent from 0 to 100. asOfDay is a day number.
  // loaded: null, or { deals, stageRates, ownerTargets, hasOwner }
  //   deals         the list from deals.js
  //   stageRates    a Map from stage name to a win rate percent. A stage that
  //                 is not in it uses the overall win rate.
  //   ownerTargets  a Map from owner name to the amount that owner still has
  //                 to close. An owner that is not in it gets an even share.
  function calculate(inputs, loaded) {
    var source = inputs || {};
    var target = clean(source.target, MAX_MONEY);
    var closed = clean(source.closed, MAX_MONEY);
    var winRate = clean(source.winRate, 100);
    var cycleDays = clean(source.cycleDays, MAX_DAYS);
    var daysLeft = clean(source.daysLeft, MAX_DAYS);
    var avgDeal = clean(source.avgDeal, MAX_MONEY);
    var asOfDay = cleanDay(source.asOfDay);
    if (daysLeft !== null) daysLeft = Math.floor(daysLeft);
    if (cycleDays !== null) cycleDays = Math.ceil(cycleDays);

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
    };

    var open;
    var usable;
    var weighted;
    if (deals) {
      var stageRates = loaded.stageRates;
      var stageMap = new Map();
      var ownerMap = new Map();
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
          owner = { name: ownerName, count: 0, amount: 0, usableAmount: 0, weighted: 0, weightedKnown: true };
          ownerMap.set(ownerName, owner);
        }
        owner.count++;
        owner.amount += value;

        if (!late) {
          usable += value;
          stage.usableCount++;
          stage.usableAmount += value;
          owner.usableAmount += value;
          if (stage.rate === null) owner.weightedKnown = false;
          else {
            stage.weighted += (value * stage.rate) / 100;
            owner.weighted += (value * stage.rate) / 100;
          }
        }
      });
      // The weighted total is the sum over the stages. It is unknown when a
      // stage has no rate of its own and there is no overall win rate either.
      weighted = 0;
      result.stages.forEach(function (stage) {
        if (stage.rate === null) {
          stage.weighted = null;
          if (stage.usableAmount > 0) weighted = null;
        } else if (weighted !== null) weighted += stage.weighted;
      });

      if (loaded.hasOwner) {
        var owners = Array.from(ownerMap.values()).sort(function (a, b) {
          return b.amount - a.amount || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
        });
        if (owners.length > MAX_OWNERS) {
          var rest = owners.slice(MAX_OWNERS - 1);
          owners = owners.slice(0, MAX_OWNERS - 1);
          var other = { name: OTHER_OWNERS, count: 0, amount: 0, usableAmount: 0, weighted: 0, weightedKnown: true, lumped: rest.length };
          rest.forEach(function (owner) {
            other.count += owner.count;
            other.amount += owner.amount;
            other.usableAmount += owner.usableAmount;
            other.weighted += owner.weighted;
            if (!owner.weightedKnown) other.weightedKnown = false;
          });
          owners.push(other);
        }
        var share = remaining === null || owners.length === 0 ? null : remaining / owners.length;
        owners.forEach(function (owner) {
          var typedTarget = owner.lumped ? null : lookup(loaded.ownerTargets, owner.name);
          owner.target = typedTarget === null ? share : typedTarget;
          owner.targetIsOwn = typedTarget !== null;
          if (!owner.weightedKnown) owner.weighted = null;
          owner.coverage = owner.target !== null && owner.target > 0 ? owner.usableAmount / owner.target : null;
          owner.gap = owner.target === null || owner.weighted === null ? null : Math.max(0, owner.target - owner.weighted);
          delete owner.weightedKnown;
        });
        result.owners = owners;
        result.hasOwners = true;
      }
    } else {
      open = clean(source.open, MAX_MONEY);
      usable = open;
      weighted = open === null || rate === null ? null : open * rate;
    }

    result.open = open;
    result.usable = usable;
    result.weighted = weighted;
    result.coverage = remaining !== null && remaining > 0 && open !== null ? open / remaining : null;
    result.usableCoverage = remaining !== null && remaining > 0 && usable !== null ? usable / remaining : null;
    // The coverage this team needs is one divided by its own win rate.
    result.neededCoverage = rate !== null && rate > 0 ? 1 / rate : null;
    result.zeroWinRate = rate === 0;

    result.landing = weighted === null ? null : closedSoFar + weighted;
    result.shortfall = hasTarget && result.landing !== null ? Math.max(0, target - result.landing) : null;
    result.surplus = hasTarget && result.landing !== null ? Math.max(0, result.landing - target) : null;
    result.short = result.shortfall !== null && result.shortfall > 0;

    // New pipeline closes at the overall win rate, so the amount to create is
    // the shortfall divided by it.
    result.newPipeline = null;
    result.newDeals = null;
    if (result.shortfall === 0) {
      result.newPipeline = 0;
      result.newDeals = 0;
    } else if (result.short && rate !== null && rate > 0) {
      result.newPipeline = result.shortfall / rate;
      if (avgDeal !== null && avgDeal > 0) result.newDeals = Math.ceil(result.newPipeline / avgDeal - 1e-9);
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
    // The one win rate at which the "3x" rule of thumb is right.
    THREE_X_WIN_RATE: 100 / 3,
    clean: clean,
    calculate: calculate,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PipelineCoverageCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
