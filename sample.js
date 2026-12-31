// The example the page loads: made-up quick numbers and 40 made-up deals,
// each in a made-up segment, with three left blank, and a made-up earlier
// file of the same deals to compare with.
// The deals are the same text as sample-deals.csv, kept here as well because
// the page is not allowed to fetch a file. A test checks the two match.
(function (root) {
  "use strict";

  var EXAMPLE = {
    currency: "USD",
    asOf: "2027-02-15",
    target: 1000000,
    closed: 380000,
    winRate: 25,
    cycleDays: 40,
    daysLeft: 44,
    avgDeal: 35000,
    // A made-up push out percent, the days in this made-up period, and a
    // made-up target for the next one.
    slip: 20,
    periodDays: 90,
    nextTarget: 1100000,
    // Example win rates for each stage, in percent. They are made up. Replace
    // them with your own.
    stageRates: [
      ["Discovery", 10],
      ["Qualified", 15],
      ["Proposal", 25],
      ["Negotiation", 45],
      ["Contract sent", 70],
    ],
    // Made-up figures for what each segment still has to close. They add up
    // to the example's gap. The deals with no segment have no figure.
    groupTargets: [
      ["Enterprise", 300000],
      ["Mid-market", 220000],
      ["Small business", 100000],
    ],
    // Made-up figures for what each month of the period still has to close.
    // They add up to the example's gap.
    monthTargets: [
      ["2027-02", 150000],
      ["2027-03", 470000],
    ],
    // A made-up figure for closed won on the day of the earlier file.
    earlierClosed: 310000,
  };

  var CSV = [
    "Deal,Owner,Stage,Amount,Close date,Created date,Segment",
    "Example deal 01,Avery,Discovery,18000,2027-03-26,2027-01-28,Small business",
    "Example deal 02,Avery,Discovery,42000,2027-04-22,2027-02-03,Mid-market",
    "Example deal 03,Avery,Qualified,30000,2027-03-19,2027-01-12,Mid-market",
    "Example deal 04,Avery,Qualified,55000,2027-03-30,2026-12-18,Enterprise",
    "Example deal 05,Avery,Proposal,64000,2027-03-12,2026-12-02,Enterprise",
    "Example deal 06,Avery,Proposal,27000,2027-02-05,2026-11-20,Small business",
    "Example deal 07,Avery,Negotiation,48000,2027-03-05,2026-11-11,Enterprise",
    "Example deal 08,Avery,Negotiation,36000,2027-03-24,2026-12-09,Mid-market",
    "Example deal 09,Avery,Contract sent,52000,2027-02-26,2026-10-29,Enterprise",
    "Example deal 10,Avery,Qualified,,2027-03-15,2027-01-20,",
    "Example deal 11,Jordan,Discovery,22000,2027-03-31,2027-02-01,Small business",
    "Example deal 12,Jordan,Discovery,15000,2027-05-14,2027-02-10,Small business",
    "Example deal 13,Jordan,Discovery,33000,2027-03-18,2027-01-25,Mid-market",
    "Example deal 14,Jordan,Qualified,40000,2027-03-22,2027-01-06,Mid-market",
    "Example deal 15,Jordan,Qualified,26000,2027-04-09,2027-01-29,Small business",
    "Example deal 16,Jordan,Proposal,38000,2027-03-10,2026-12-14,Mid-market",
    "Example deal 17,Jordan,Proposal,71000,2027-03-29,2026-12-21,Enterprise",
    "Example deal 18,Jordan,Negotiation,29000,2027-03-03,2026-11-17,Mid-market",
    "Example deal 19,Jordan,Contract sent,24000,2027-02-22,2026-11-04,Small business",
    "Example deal 20,Jordan,Proposal,31000,,2027-01-08,",
    "Example deal 21,Priya,Discovery,20000,2027-03-25,2027-02-04,Small business",
    "Example deal 22,Priya,Discovery,60000,2027-06-18,2027-02-11,Enterprise",
    "Example deal 23,Priya,Qualified,35000,2027-03-16,2027-01-14,Mid-market",
    "Example deal 24,Priya,Qualified,45000,2027-03-31,2027-01-21,Enterprise",
    "Example deal 25,Priya,Qualified,19000,2027-01-29,2026-11-23,Small business",
    "Example deal 26,Priya,Proposal,58000,2027-03-17,2026-12-07,Enterprise",
    "Example deal 27,Priya,Proposal,32000,2027-04-15,2027-01-18,Mid-market",
    "Example deal 28,Priya,Negotiation,66000,2027-03-09,2026-11-09,Enterprise",
    "Example deal 29,Priya,Negotiation,41000,2027-03-23,2026-12-16,Mid-market",
    "Example deal 30,Priya,Contract sent,37000,2027-02-19,2026-10-26,Mid-market",
    "Example deal 31,Mateo,Discovery,25000,2027-03-29,2027-02-08,Small business",
    "Example deal 32,Mateo,Discovery,16000,2027-03-20,2027-01-27,Small business",
    "Example deal 33,Mateo,Qualified,50000,2027-04-30,2027-02-02,",
    "Example deal 34,Mateo,Qualified,28000,2027-03-11,2027-01-05,Mid-market",
    "Example deal 35,Mateo,Proposal,44000,2027-03-26,2026-12-28,Mid-market",
    "Example deal 36,Mateo,Proposal,23000,2027-02-08,2026-11-30,Small business",
    "Example deal 37,Mateo,Negotiation,54000,2027-03-15,2026-11-25,Enterprise",
    "Example deal 38,Mateo,Negotiation,30000,2027-03-04,2026-12-01,Mid-market",
    "Example deal 39,Mateo,Contract sent,46000,2027-03-01,2026-11-02,Enterprise",
    "Example deal 40,Mateo,Proposal,39000,2027-03-19,2027-01-11,Mid-market",
  ].join("\n") + "\n";

  // The same made-up deals as they stood two weeks before, to compare with:
  // six of the deals above did not exist yet, three more were still open, and
  // some amounts, stages and close dates were different. The same text as
  // sample-deals-earlier.csv.
  var CSV_EARLIER = [
    "Deal,Owner,Stage,Amount,Close date,Created date,Segment",
    "Example deal 01,Avery,Discovery,18000,2027-03-26,2027-01-28,Small business",
    "Example deal 03,Avery,Discovery,30000,2027-03-19,2027-01-12,Mid-market",
    "Example deal 04,Avery,Qualified,55000,2027-03-09,2026-12-18,Enterprise",
    "Example deal 05,Avery,Proposal,58000,2027-03-12,2026-12-02,Enterprise",
    "Example deal 06,Avery,Proposal,27000,2027-02-05,2026-11-20,Small business",
    "Example deal 07,Avery,Negotiation,48000,2027-03-05,2026-11-11,Enterprise",
    "Example deal 08,Avery,Negotiation,36000,2027-03-31,2026-12-09,Mid-market",
    "Example deal 09,Avery,Negotiation,52000,2027-02-26,2026-10-29,Enterprise",
    "Example deal 10,Avery,Qualified,,2027-03-15,2027-01-20,",
    "Example deal 11,Jordan,Discovery,22000,2027-03-31,2027-02-01,Small business",
    "Example deal 13,Jordan,Discovery,33000,2027-03-18,2027-01-25,Mid-market",
    "Example deal 14,Jordan,Qualified,40000,2027-03-22,2027-01-06,Mid-market",
    "Example deal 15,Jordan,Qualified,26000,2027-03-26,2027-01-29,Small business",
    "Example deal 16,Jordan,Qualified,38000,2027-03-10,2026-12-14,Mid-market",
    "Example deal 17,Jordan,Proposal,80000,2027-03-29,2026-12-21,Enterprise",
    "Example deal 18,Jordan,Negotiation,29000,2027-02-24,2026-11-17,Mid-market",
    "Example deal 19,Jordan,Contract sent,24000,2027-02-22,2026-11-04,Small business",
    "Example deal 20,Jordan,Proposal,31000,,2027-01-08,",
    "Example deal 23,Priya,Proposal,35000,2027-03-16,2027-01-14,Mid-market",
    "Example deal 24,Priya,Qualified,45000,2027-03-31,2027-01-21,Enterprise",
    "Example deal 25,Priya,Qualified,19000,2027-01-29,2026-11-23,Small business",
    "Example deal 26,Priya,Proposal,58000,2027-03-17,2026-12-07,Enterprise",
    "Example deal 27,Priya,Proposal,32000,2027-03-18,2027-01-18,Mid-market",
    "Example deal 28,Priya,Negotiation,60000,2027-03-09,2026-11-09,Enterprise",
    "Example deal 29,Priya,Proposal,41000,2027-03-23,2026-12-16,Mid-market",
    "Example deal 30,Priya,Contract sent,37000,2027-02-19,2026-10-26,Mid-market",
    "Example deal 32,Mateo,Discovery,16000,2027-03-20,2027-01-27,Small business",
    "Example deal 34,Mateo,Qualified,34000,2027-03-11,2027-01-05,Mid-market",
    "Example deal 35,Mateo,Proposal,44000,2027-03-12,2026-12-28,Mid-market",
    "Example deal 36,Mateo,Negotiation,23000,2027-02-08,2026-11-30,Small business",
    "Example deal 37,Mateo,Negotiation,54000,2027-03-15,2026-11-25,Enterprise",
    "Example deal 38,Mateo,Negotiation,30000,2027-03-04,2026-12-01,Mid-market",
    "Example deal 39,Mateo,Negotiation,46000,2027-03-01,2026-11-02,Enterprise",
    "Example deal 40,Mateo,Proposal,39000,2027-03-19,2027-01-11,Mid-market",
    "Example deal 41,Avery,Negotiation,45000,2027-02-12,2026-11-05,Enterprise",
    "Example deal 42,Jordan,Proposal,28000,2027-02-26,2026-12-10,Mid-market",
    "Example deal 43,Priya,Discovery,12000,2027-03-12,2027-01-15,Small business",
  ].join("\n") + "\n";

  var api = { EXAMPLE: EXAMPLE, CSV: CSV, CSV_EARLIER: CSV_EARLIER };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PipelineCoverageSample = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
