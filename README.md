# Pipeline Coverage Calculator

[![Tests](https://github.com/shenrydev/pipeline-coverage-calculator/actions/workflows/test.yml/badge.svg)](https://github.com/shenrydev/pipeline-coverage-calculator/actions/workflows/test.yml)

Do you have enough pipeline to hit the number? If not, how much more do you need, how many deals is that, and what is the last day they can be created?

Type seven numbers, or load a CSV of your open deals, and get a one line answer with the working shown.

It runs entirely in your browser. No signup, no API keys, no tracking.

**[Try the live demo](https://shenrydev.github.io/pipeline-coverage-calculator/)**

## Screenshot

[![The results for the made-up example: the line "Short by $221,950. You need 26 more deals created by Feb 19, 2027.", four figures, the four output buttons, a bar chart of target, closed won, weighted pipeline and gap, a table of the same numbers, the coverage needed worked backwards from the overall win rate and from the stage win rates, and the slippage what-if with the line "Short by $301,560. You need 35 more deals created by Feb 19, 2027." beside the first](screenshot.png)](https://shenrydev.github.io/pipeline-coverage-calculator/)

The built-in example, with made-up numbers and deals, at 1280 pixels wide.

## What it does

- **Two ways in, on one page:** quick numbers you type, or a CSV of open deals that the page reads in your browser.
- **Quick numbers:** quota or target for the period, closed won so far, open pipeline, historical win rate by amount, average sales cycle in days, days left in the period, and average deal size. Every field starts empty.
- **A one line answer:** for the example it reads "Short by $221,950. You need 26 more deals created by Feb 19, 2027."
- **The coverage this team needs, from its own win rate:** 1 divided by the win rate, not a rule of thumb. The page says that the popular "3x" figure is only right at a 33.3% win rate, and whether yours is above or below that.
- **Coverage needed, worked backwards:** the gap to target divided by your win rate is the open pipeline it takes, and that amount divided by the gap is the coverage you need. The page shows each step of the arithmetic beside the pipeline you have, and how far short you are. With deals loaded and a stage win rate typed, it works the same figures a second time from your stage rates, side by side with the first.
- **Gap, coverage and expected landing:** the gap to target, the coverage you have, the weighted pipeline, and where you are likely to land against the target.
- **New pipeline still needed:** as an amount and as a number of deals, with the last day a deal can be created and still close in the period. If that day has passed, it says so.
- **Slippage what-if:** type the percent of usable pipeline, by amount, that you expect to push out of the period. The page shows the short answer, coverage, expected landing and new deals needed with and without it, side by side. With deals loaded you can type a different percent for each stage. It is labelled as your own assumption, and the main answer does not change.
- **Next period, from the same file:** the deals that cannot close in this period but have a close date inside the next one are shown as the next period's starting pipeline, with its coverage against a target you type and its weighted amount.
- **Deals from a CSV:** columns for amount, stage and close date, and for owner and created date when they are there, plus any one column to group by. A column picker guesses from the header row and you can change it.
- **Win rate for each stage:** an editable table. A stage left blank uses your overall win rate. The example's stage rates are made up and labelled as examples.
- **Pipeline that cannot close in time:** deals with a close date after the period ends, or created so recently that an average cycle runs past the end. They are shown on their own and left out of usable coverage.
- **Deals to check:** a close date that has passed, no close date, or no amount, with the row in the file for each.
- **By owner:** when the file has an owner column. What is still to close is split evenly. Type an owner's own figure and the rest is split again between the other owners, so the owners always add up to the gap. If the typed figures add up to more than the gap, the page says by how much.
- **By segment, region or any other column:** pick any column of the deals file as a grouping. Each group shows its deals, usable pipeline and weighted pipeline, worked out the same way as for an owner. A blank cell goes in a group named (unassigned). The gap is not split between groups, because nothing in the file says how your target divides. Type what a group still has to close to see its coverage and its expected gap.
- **A chart and a table:** target, closed won, weighted pipeline and gap as bars, with the same numbers in a table under it.
- **Copy summary as Markdown, Download results as CSV, Print:** for a doc, a sheet or a meeting. The what-if, the next period and the groups are in all three. The example prints on four pages.
- **Copy link to these inputs:** a link that opens the page with the same quick numbers, with the push out percent, the period length and the next target when you typed them. Deals are never put in a link, and a link made by an earlier version still opens.
- **Load an example and Clear:** try it with made-up numbers and 40 made-up deals in three made-up segments, then start again.
- **Keyboard and screen reader friendly:** every field has a label, messages are announced, and wide tables scroll inside their own box. It works on a screen 360 pixels wide.

## Use it

Open the [live demo](https://shenrydev.github.io/pipeline-coverage-calculator/), or download this repository and open `index.html`. There is nothing to install and nothing to build.

1. Type the quick numbers you know. Results appear once there is a target, and say what else is missing.
2. Optional: choose a CSV export of your open deals, or paste the rows. Check the columns the page picked.
3. Optional: type your win rate for each stage, and pick a column to group by, such as segment or region.
4. Optional: type the percent of pipeline you expect to push out, to see the answer with and without it.
5. Optional: with deals loaded, type the days in a full period and a target for the next period, to see what the next period starts with.
6. Read the short answer, then copy, download, print or share it.

The file `sample-deals.csv` in this repository is the example's 40 deals, with a Segment column to group by. You can use it to see the shape of a file that works.

## The deals file

- CSV text, with a header row. Commas, semicolons, tabs and pipes are all read. Quoted cells and line breaks inside quotes are handled.
- One column must hold the amount. `$12,500.00`, `12 500` and `1.250,50` are all read.
- Dates can be `2027-03-31`, `3/31/2027`, `31/3/2027`, `31.03.2027`, `Mar 31, 2027` or `31 Mar 2027`. The page works out whether the day or the month comes first, and tells you when the file does not settle it. You can set the order by hand.
- Limits: 5 MB, 20,000 rows and 30 different stages. Past 50 owners, or 50 groups, the smallest are added together in one row. The first 25 deals to check are listed and the rest are counted.
- A row with an amount or a date that cannot be read is skipped, and the page says how many and why. A row in a stage named closed, won or lost is left out, since it is not open pipeline.
- Any one column can be picked to group by: segment, region, product, or anything else in the file. A header with segment, region, territory, product, industry, vertical or team in it is picked for you. A blank cell goes in the group (unassigned).
- Only the columns you pick are used. Deal names and anything else in the file are ignored.

## How this is worked out

| Figure | Formula |
|---|---|
| Gap to target | target - closed won so far, never below zero |
| Coverage you have | usable pipeline / gap to target |
| Coverage you need | 1 / win rate |
| Open pipeline needed | gap to target / win rate |
| Coverage needed, worked backwards | open pipeline needed / gap to target, which is the same as 1 / win rate |
| Open pipeline needed, from stage rates | gap to target / (weighted pipeline / usable pipeline), written on the page as gap x usable pipeline / weighted pipeline |
| Pipeline short of what is needed | open pipeline needed - the pipeline you have, when that is above zero |
| Weighted pipeline | open pipeline x win rate. With deals loaded: the sum over the stages of usable pipeline x that stage's win rate |
| Expected landing | closed won + weighted pipeline |
| Short of target | target - expected landing, when that is above zero |
| New pipeline needed | short of target / win rate |
| New deals needed | new pipeline needed / average deal size, rounded up |
| Period ends | as of date + days left |
| Last day to create a deal | the day the period ends - average sales cycle |
| Slippage what-if: pipeline left | usable pipeline x (1 - the push out percent). With deals loaded: stage by stage, with a stage's own percent when you typed one |
| Slippage what-if: every other figure | the same formulas as above, on the pipeline that is left |
| Next period | starts the day after this period ends, and runs the days in a full period |
| Next period: starting pipeline | the loaded deals that cannot close in this period and have a close date inside the next one |
| Next period: coverage at the start | starting pipeline / the next period's target |
| Next period: weighted starting pipeline | the sum of each of those deals x its stage's win rate |

- **Why 1 / win rate:** if you win 25% of the pipeline you open, each 1 of target needs 4 of pipeline. At 50% it needs 2. "3x" is the answer at a 33.3% win rate and at no other.
- **Worked backwards from stage rates:** the stage version uses one blended rate, the weighted pipeline divided by the usable pipeline. It assumes more pipeline would sit in the same mix of stages as the usable pipeline you have now. It shows only when you typed a win rate for at least one stage. No multiple is ever suggested: both columns come from your own rates.
- **Usable pipeline:** with no deals loaded, it is the open pipeline you typed. With deals loaded, it is the total of the deals less those that cannot close in time.
- **Cannot close in time:** the close date is after the period ends, or the created date + the average sales cycle is after the period ends.
- **Deals to check** stay in usable pipeline. A deal with no amount counts as zero.
- **New deals close at your overall win rate**, not a stage rate, because a deal that does not exist yet has no stage.
- **By owner:** coverage = the owner's usable pipeline / what the owner still has to close. Expected gap = what the owner still has to close - the owner's weighted pipeline. A figure you type for an owner comes off the gap first, and what is left is split evenly between the owners with no figure of their own.
- **By group:** a group's usable and weighted pipeline are worked out the same way as an owner's. The gap is not split between groups, because nothing in the file says how your target divides. Segments and regions are rarely the same size, so an even split would be a made-up number. A group gets a coverage and an expected gap only when you type what it still has to close: coverage = the group's usable pipeline / that figure, and expected gap = that figure - the group's weighted pipeline. The page adds up the figures you typed and says how they compare with the gap.
- **Slippage what-if:** the percent is your own assumption. It comes off usable pipeline evenly within a stage, so the weighted pipeline falls by the same share. The short answer at the top, the four figures, the chart and the by owner table stay as they are, and the what-if sits beside them.
- **Next period:** a deal set aside as created too recently counts only if its close date is inside the next period. A deal with a close date after the next period, or with none in it, is counted and left out.
- **Edge cases:** at a 0% win rate the page says no amount of pipeline is enough. With no target, or a target of zero, it asks for one. When closed won has reached the target, it says the target is met.

## The example

"Load an example" fills in made-up numbers: a target of $1,000,000, $380,000 closed won, a 25% win rate, a 40 day cycle, 44 days left as of Feb 15, 2027, and an average deal of $35,000. It loads 40 made-up deals with example stage win rates of 10%, 15%, 25%, 45% and 70%. It also fills in a made-up 20% of pipeline pushing out, 90 days in a full period, and a next period target of $1,100,000. Each deal sits in one of three made-up segments, or in none, and three segments have a made-up figure for what they still have to close: $300,000, $220,000 and $100,000.

> Short by $221,950. You need 26 more deals created by Feb 19, 2027.

| Measure | Value |
|---|---|
| Target | $1,000,000 |
| Closed won so far | $380,000 |
| Gap to target | $620,000 |
| Open pipeline | $1,469,000 in 40 deals |
| Cannot close in time | $225,000 in 6 deals |
| Usable pipeline | $1,244,000 |
| Coverage you have (usable pipeline / gap) | 2.0x |
| Coverage you need (1 / win rate) | 4.0x at a 25% win rate |
| Weighted pipeline (by stage) | $398,050 |
| Expected landing (closed won + weighted) | $778,050 |
| Short of target by | $221,950 |
| New pipeline needed | $887,800 |
| New deals needed | 26 at $35,000 each |
| Last day to create a deal that can close in time | Feb 19, 2027 (in 4 days) |
| Period ends | Mar 31, 2027 (in 44 days) |

| Stage | Deals | Open pipeline | Usable pipeline | Win rate | Weighted |
|---|---|---|---|---|---|
| Discovery | 9 | $251,000 | $134,000 | 10% | $13,400 |
| Qualified | 10 | $328,000 | $252,000 | 15% | $37,800 |
| Proposal | 10 | $427,000 | $395,000 | 25% | $98,750 |
| Negotiation | 7 | $304,000 | $304,000 | 45% | $136,800 |
| Contract sent | 4 | $159,000 | $159,000 | 70% | $111,300 |

It also flags 5 deals to check: 3 with a close date that has passed, 1 with no close date and 1 with no amount.

### Coverage needed, worked backwards

The example's overall win rate is a made-up 25%. Its made-up stage rates blend to 32% over the usable pipeline.

| Measure | From your overall win rate | From your stage win rates |
|---|---|---|
| Gap to target (target - closed won) | $1,000,000 - $380,000 = $620,000 | $1,000,000 - $380,000 = $620,000 |
| Win rate used | 25%, your overall win rate | 32%, weighted pipeline / usable pipeline: $398,050 / $1,244,000 |
| Open pipeline needed (gap / win rate) | $620,000 / 0.25 = $2,480,000 | $620,000 x $1,244,000 / $398,050 = $1,937,646 |
| Coverage needed (pipeline needed / gap) | $2,480,000 / $620,000 = 4.0x | $1,937,646 / $620,000 = 3.1x |
| Pipeline you have (usable) | $1,244,000, which is 2.0x the gap | $1,244,000, which is 2.0x the gap |
| Pipeline short of what is needed (needed - have) | $2,480,000 - $1,244,000 = $1,236,000 short | $1,937,646 - $1,244,000 = $693,646 short |

### By segment

The example's deals carry a made-up Segment column, and three of them leave it blank. The figures for what each segment still has to close are made up too.

> You typed $620,000 for 3 groups. That adds up to the $620,000 still to close. The 1 group with no figure shows no coverage and no gap, because the gap is never split between groups.

| Segment | Deals | Usable pipeline | Weighted | Still to close | Coverage | Expected gap |
| --- | --- | --- | --- | --- | --- | --- |
| Enterprise | 11 | $559,000 | $207,450 | $300,000 | 1.9x | $92,550 |
| Mid-market | 15 | $460,000 | $140,600 | $220,000 | 2.1x | $79,400 |
| Small business | 11 | $194,000 | $42,250 | $100,000 | 1.9x | $57,750 |
| (unassigned) | 3 | $31,000 | $7,750 | Not typed |  |  |

### The slippage what-if

With the example's made-up 20% pushed out, $248,800 leaves the period:

| Measure | As it stands | With 20% pushed out |
|---|---|---|
| The short answer | Short by $221,950. You need 26 more deals created by Feb 19, 2027. | Short by $301,560. You need 35 more deals created by Feb 19, 2027. |
| Pipeline pushed out of the period | $0 | $248,800 (20%) |
| Usable pipeline | $1,244,000 | $995,200 |
| Coverage you have | 2.0x | 1.6x |
| Weighted pipeline | $398,050 | $318,440 |
| Expected landing | $778,050 | $698,440 |
| Short of target by | $221,950 | $301,560 |
| New pipeline needed | $887,800 | $1,206,240 |
| New deals needed | 26 | 35 |

| Stage | Usable pipeline | Pushed out | Left in the period | Weighted |
|---|---|---|---|---|
| Discovery | $134,000 | $26,800 (20%) | $107,200 | $10,720 |
| Qualified | $252,000 | $50,400 (20%) | $201,600 | $30,240 |
| Proposal | $395,000 | $79,000 (20%) | $316,000 | $79,000 |
| Negotiation | $304,000 | $60,800 (20%) | $243,200 | $109,440 |
| Contract sent | $159,000 | $31,800 (20%) | $127,200 | $89,040 |

### The next period

> The next period runs from Apr 1, 2027 to Jun 29, 2027. 6 deals worth $225,000 cannot close in this period and have a close date inside it. That is its starting pipeline.

| Measure | Value |
|---|---|
| Next period starts | Apr 1, 2027 |
| Next period ends | Jun 29, 2027 |
| Starting pipeline | $225,000 in 6 deals |
| Target for the next period | $1,100,000 |
| Coverage at the start (starting pipeline / target) | 0.2x |
| Coverage you need (1 / win rate) | 4.0x |
| Weighted starting pipeline (by stage) | $31,100 |

| Stage | Deals | Starting pipeline | Win rate | Weighted |
|---|---|---|---|---|
| Discovery | 3 | $117,000 | 10% | $11,700 |
| Qualified | 2 | $76,000 | 15% | $11,400 |
| Proposal | 1 | $32,000 | 25% | $8,000 |

## Privacy

Nothing you type or load is sent anywhere, and the browser enforces that.

- There is no server, no login, no cookies, no storage and no analytics.
- A deals file is read by the page, in your browser. It is never uploaded, stored or put in a link.
- The address bar does not change while you type. A link with your numbers is only built when you press "Copy link to these inputs".
- The numbers in a link sit after the `#`, the part of an address a browser never sends to a server. When someone opens the link, the page reads the numbers and removes them from the address.
- A link holds the quick numbers only, which now include the push out percent, the days in a full period and the next period's target. A push out percent typed for one stage is never in a link. With deals loaded, the open pipeline in the link is their total, and the page that opens works from that total and your overall win rate.

Details and how to check it yourself are in [SECURITY.md](SECURITY.md).

## Limits

- It is arithmetic on your own numbers. It assumes the future closes like the past, which is the part most likely to be wrong. It is an estimate, not a forecast.
- There are no benchmarks in it. Every rate is one you type, and the example's numbers are made up.
- One win rate and one cycle length stand in for every deal. Large deals, new segments and renewals often behave differently.
- The coverage you need uses your overall win rate, and the expected landing uses the stage rates. If your stage rates are more hopeful than your overall rate, the two will not agree, and that is worth looking at. The worked backwards table puts the two side by side.
- The stage column of the worked backwards table assumes more pipeline would sit in the same mix of stages as today's usable pipeline. New pipeline usually starts early, so that column is the lower of the two figures when later stages win more often.
- The push out percent is a guess you make, and the tool applies it evenly across a stage. Real slippage comes one deal at a time, and the by owner table does not use it.
- The next period is counted in days, not calendar months. If this quarter has 90 days and the next has 91, type 91. It only holds deals already in the file, so it is a starting point and not that period's full pipeline. Pipeline you expect to push out is not added to it.
- A link opened without the deals file shows the what-if on the open pipeline total, and no next period.
- The created date rule is blunt. A deal created last week can still close this period, and the tool sets it aside anyway.
- Deals to check are counted as usable. A deal whose close date has passed may be dead, so the real figure can be lower.
- A row in a stage named closed, won or lost is left out by its name alone.
- The by owner table only knows owners who have an open deal in the file, and it does not know what each owner has already closed.
- A group has no coverage and no gap until you type what it still has to close. The tool does not know what each group has already closed, and it does not guess how a target divides. The group table does not use the push out percent.
- The link carries the quick numbers only: no deals, no stage rates, no stage push out percents, no owner targets, no group names and no group figures.
- Five currencies are offered. The currency changes the sign shown and nothing else. Nothing is converted.
- Nothing is saved. Close or reload the page and the numbers and deals are gone, unless you copied a link or downloaded a file.

## Security

Nothing you type or load is sent anywhere, and the browser enforces that. Shared links carry the quick numbers in the link itself, and never the deals. Details and how to verify it are in [SECURITY.md](SECURITY.md).

## Run the tests

Needs Node 20 or newer. No install step.

```bash
node --test
```

There are 635 tests. They run on Linux and Windows on every push.

## Files

| File | What it is |
|---|---|
| `index.html` | The page |
| `coverage.js` | The math: gap, coverage, the pipeline needed worked backwards, weighted pipeline, timing rules, flags, owners, groups, the slippage what-if and the next period. No DOM |
| `deals.js` | Reads amounts, dates and columns from the rows of a file, and counts what it skips. No DOM |
| `csv.js` | Reads CSV text, and writes it with formula cells made safe |
| `format.js` | Writes money, ratios, percents and dates |
| `share.js` | Packs the quick numbers into a link and reads them back, refusing anything malformed |
| `report.js` | Builds the verdict line, the worked backwards rows, the what-if and next period rows, the owner and group notes, the Markdown summary and the CSV rows, and escapes every name from a file |
| `chart.js` | Draws the four bars as plain SVG |
| `sample.js` | The example's numbers, its 40 deals and their made-up segments, built into the page |
| `sample-deals.csv` | The same 40 made-up deals as a file |
| `app.js` | Connects the fields and the file to the math and writes the results |
| `guard.js` | Keeps the page hidden if another site tries to embed it |
| `style.css` | Styles, light and dark, and the print layout |
| `test/coverage.test.js` | Tests for the math, with edge cases |
| `test/deals.test.js` | Tests for reading amounts, dates and columns |
| `test/csv.test.js` | Tests for the CSV reader and writer |
| `test/format.test.js` | Tests for money, ratios and dates |
| `test/share.test.js` | Tests for the link, with hostile input |
| `test/report.test.js` | Tests for the verdict, the Markdown summary and the CSV rows |
| `test/sample.test.js` | Tests that the example gives the figures in this file |
| `test/security.test.js` | Tests that the security promises still hold, including a run of the page's scripts against hostile links and a hostile deals file |

## More free GTM tools

This is one tool in a series of open source GTM tools. Each one is free, has no signup, and keeps your data on your machine. Three of them can optionally send text you pick to a model provider, with your own key, and only when you turn that on.

| Tool | What it does | Code |
|---|---|---|
| [Speed-to-Lead Calculator](https://seankhenry.com/tools/speed-to-lead-calculator) | How fast your team answers new leads, and what the delay costs. Runs in the browser. | [Source](https://github.com/shenrydev/speed-to-lead-calculator) |
| [CRM Dedupe Auditor](https://seankhenry.com/tools/crm-dedupe-auditor) | Finds likely duplicate records in a CRM export and says why each pair matched. Runs in the browser. | [Source](https://github.com/shenrydev/crm-dedupe-auditor) |
| [Rev Share and Payout Calculator](https://seankhenry.com/tools/rev-share-payout-calculator) | Partner payouts, tiers, holds and statements from one file. Runs in the browser. | [Source](https://github.com/shenrydev/rev-share-payout-calculator) |
| [Dedupe CLI](https://seankhenry.com/tools/dedupe-cli) | Finds duplicate records in a CRM export from the command line, and writes a cleaned copy. | [Source](https://github.com/shenrydev/Dedupe-CLI) |
| [GTM Agent Skills](https://seankhenry.com/tools/gtm-agent-skills) | Skills that teach a coding agent common RevOps jobs. | [Source](https://github.com/shenrydev/gtm-agent-skills) |
| [GTM MCP Server](https://seankhenry.com/tools/gtm-mcp-server) | A read-only local MCP server with tools for CRM exports. | [Source](https://github.com/shenrydev/GTMMCPserver) |
| [RevOps Plugin for Claude Code](https://seankhenry.com/tools/revops-plugin) | The skills, an analyst agent and the server in one install. | [Source](https://github.com/shenrydev/RevOpspluginforClaudeCode) |
| [Awesome GTM Engineering](https://seankhenry.com/tools/awesome-gtm-engineering) | A curated list of open source GTM tools, with the license on every entry. | [Source](https://github.com/shenrydev/awesome-gtm-engineering) |
| [Agent Guardrail Starter](https://seankhenry.com/tools/agent-guardrail-starter) | A plan, limits, approval, a receipt and an undo between an automated agent and changes to your CRM records. | [Source](https://github.com/shenrydev/agent-guardrail-starter) |
| [GTM Systems Scorecard](https://seankhenry.com/tools/gtm-systems-scorecard) | Grade your go-to-market systems in about five minutes and get a ranked list of your own gaps. Runs in the browser. | [Source](https://github.com/shenrydev/GTM-Systems-Scorecard) |
| [ICP Account Scorer](https://seankhenry.com/tools/icp-account-scorer) | Scores every account in a CSV from 0 to 100 against your ideal customer profile, with a tier and the reasons. Runs in the browser. | [Source](https://github.com/shenrydev/ICP-account-scorer) |
| [Reverse Funnel Calculator](https://seankhenry.com/tools/reverse-funnel-calculator) | Works backwards from a revenue target to the deals, meetings and leads it takes, and the latest date each must exist. Runs in the browser. | [Source](https://github.com/shenrydev/reverse-funnel-calculator) |
| [Account Research Brief](https://seankhenry.com/tools/account-research-brief) | Paste what you already have about one account and get a one-page brief with fixed sections, every signal quoted from your own text. Runs in the browser. | [Source](https://github.com/shenrydev/account-research-brief) |
| [Call Transcript to CRM Notes](https://seankhenry.com/tools/call-transcript-to-crm-notes) | Paste one sales call transcript and get CRM-ready notes with fixed sections, every next step quoted from the transcript. Runs in the browser. | [Source](https://github.com/shenrydev/call-transcript-to-crm-notes) |
| [Sales Capacity Planner](https://seankhenry.com/tools/sales-capacity-planner) | How many reps you need, hired by when, to hit the number, from your own quota, ramp, attrition and hiring plan. Runs in the browser. | [Source](https://github.com/shenrydev/sales-capacity-planner) |
| [CAC Payback and LTV Calculator](https://seankhenry.com/tools/cac-payback-ltv-calculator) | Customer acquisition cost, payback period and lifetime value from your own numbers, with the definition in use spelled out. Runs in the browser. | [Source](https://github.com/shenrydev/cac-payback-ltv-calculator) |

## Contributing

Want to help? See [CONTRIBUTING.md](CONTRIBUTING.md). Fixes to the math, with a worked example, are welcome.

## License

[MIT](LICENSE). Built by [Sean Henry](https://seankhenry.com).
