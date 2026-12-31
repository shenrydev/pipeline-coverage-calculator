# Security

## What this tool does with your data

Nothing leaves your browser.

- There is no server, no database, no login, no cookies, and no analytics.
- The page has no third-party scripts, fonts, or images.
- A content security policy in `index.html` sets `default-src 'none'`. The browser itself refuses any network request the page tries to make, including to this project's author.
- The numbers you type and the deals you load live only in the open page. Nothing is saved, on a server or in your browser. Reload the page and they are gone.
- A deals file is read by the page with the browser's own file reader, as text. It is not uploaded. The page reads it only when you choose it, checks its size first, and never uses the file's name.
- An earlier file to compare with is read the same way, by the same code, with the same size check. Both files live only in the open page. Neither is stored, and neither is ever put in a link.
- The address bar does not change while you type, so your numbers do not end up in browser history.
- The example is built into the page. Loading it makes no request.
- The download is built by the page and handed to your browser to save on your device. It happens only when you press the download button, and it makes no request.
- "Copy summary as Markdown" puts text on your clipboard when you press it, or shows it in a read-only box when the clipboard is not available. The page never reads your clipboard. Pasted rows go into an ordinary text box that you paste into yourself.
- "Copy link to these inputs" builds a link with the quick numbers after the `#`. They include the push out percent, the days in a full period and the next period's target when you typed them. Browsers do not send that part of an address to any server. When someone opens the link, the page reads the numbers and then removes them from the address. Deals from a file, stage win rates, a push out percent typed for one stage, owner targets, group names and group figures are never in the link. Neither are an earlier file, deal IDs, the figures typed for the months, the aging days or closed won for the earlier file. Anyone you send the link to can see the numbers in it, and the link you opened stays in your own history.

## How to check this yourself

1. Open the page, then open your browser's developer tools and select the Network tab.
2. Type numbers, load the example, choose a file, copy a summary and download the CSV. No requests appear.
3. Read the source. It is eleven small files: `index.html`, `guard.js`, `format.js`, `csv.js`, `deals.js`, `coverage.js`, `share.js`, `report.js`, `chart.js`, `sample.js`, `app.js`.

You can also download the repo, turn off your internet connection, and open `index.html`. It works the same.

## What it defends against

| Attack | Defense |
|---|---|
| Your numbers or deals being sent somewhere | The content security policy blocks every outbound request. There is no code that makes one. |
| A hostile shared link: script, markup or odd values after the `#` | The part after the `#` is read by one function. It must be `v=1` followed by pairs from a fixed list of twelve keys, no key twice, and no longer than 240 characters in all. A link made before the three newest keys leaves them out and still opens. Each number must be plain digits with at most four decimal places and inside a fixed range, the date must be a real date, and the currency must be one of five codes. Anything else is ignored whole, and the page opens empty. Each value is turned into a number, a checked date or a listed code, so no text from the link is ever written to the page. |
| A deals file, or an earlier file, with script or markup in a stage, an owner, a group, a deal ID or a header | The page never builds HTML from text. Trusted Types is enforced, so browsers that support it refuse to let any script do so. A stage, an owner, a group, a deal ID and a header are only ever placed as the plain text of a table cell, a heading, a label, a message or a menu option. That includes the header of the column you group by, which names the group table, and the header of the deal ID column, which the comparison names. They are never placed in an attribute, a link, an element id or a file name. A name is made one line and cut at 60 characters. |
| Running text as code | The policy blocks `eval` and similar. Inline scripts and inline styles are blocked too. |
| Another site embedding the tool to trick you (clickjacking) | The page stays hidden unless it is the top-level page. |
| A file made to hang or crash the page | A file over 5 MB is refused before it is read, and so is pasted text over that size. Rows past 20,000 are not read. An earlier file goes through the same checks. The aging list shows 25 deals and the list of changes 25 for each kind, and the rest are counted. A period of more than 24 months shows no month table. More than 30 different stages is refused. A grouping column may hold any number of values: past 50 groups the smallest are added together in one row, so the table stays short. A row with an amount or a date that cannot be read is counted and skipped. A file with a zero byte in it is refused as not being CSV. Amounts and dates are read by fixed patterns on text of at most 40 characters. |
| A stage, owner or group name, or a deal ID, that a spreadsheet would run as a formula when you open the CSV | The download is written by one function. A text cell that starts with `=`, `+`, `-`, `@`, a tab, or a carriage return gets a leading apostrophe, so it is shown as text. Amounts and ratios are written as plain numbers. |
| A stage, owner or group name, or a deal ID, that holds Markdown, markup or a link, copied in the summary | Each name and each ID goes through one escape function, and so do the headers of the grouping column and the deal ID column. `\` is escaped first, then `&`, `<`, and `>` become entities, then `` \| ` * _ [ ] ~ # `` get a backslash. Line breaks become spaces, so a name cannot start a heading or a table row. A backslash is put into `http:`, `https:`, `ftp:`, `mailto:`, and `www.` so a bare address is not turned into a link. An empty HTML comment is put after every `@` that a letter or a digit follows, so an owner's email address is not turned into a mail link and `@name` is not turned into a mention. A backslash or an entity would not do: a renderer joins the text again before it looks for an address. The comment shows nothing where Markdown is rendered, and is visible as `<!-- -->` where it is pasted as plain text. |
| A link on the page that leads somewhere unexpected | The page has three fixed links: the demo, the author's site and this repository. No link is ever made from typed or loaded text. Each is marked `noopener`, and the page sends no referrer. |
| A download with a misleading name | The download always has the same fixed file name. No typed or loaded text is used in a file name. |
| A value chosen to break the page's own code, such as a stage named `__proto__` | Stage, owner and group names and deal IDs are kept in Maps and Sets, never as the keys of a plain object. A month is named by a key the page makes from numbers, such as 2027-03, never by text from a file. Columns are picked by position, and a position that is not a whole number inside the header row is treated as no column. |
| A typed number chosen to break the math: negative, huge, or not a number | Every input is checked before it is used. A value that is not a number of zero or more is treated as blank, with a message under the field. Money is capped at 1,000,000,000,000, a percent at 100 and days at 3,660. That covers the push out percent, for the whole pipeline and for each stage, the days in a full period and the next period's target, so the what-if can never push out more pipeline than there is. A figure typed for an owner, a group or a month is checked the same way, and so are the aging days and closed won for the earlier file. A zero win rate and a zero target each have their own wording, so nothing is divided by zero. |
| The device clock deciding a figure | Days open and the months are counted from the as of date in the field. That field starts on today's date, as it always has, and changes when you change it. The math itself never reads the clock. |
| A compromised dependency | There are none. |
| Tracking or data left behind | No cookies, no local storage, no analytics, and nothing written to the address while you type. |

Tests in `test/security.test.js` check these on every change, so a later edit cannot quietly remove one. They also run the page's scripts against hostile links and a hostile deals file, and check where every piece of that text ends up.

## Limits you should know

- This is a static page hosted on GitHub Pages. Whoever controls this repository controls what the demo serves. If that matters to you, download the files, read them, and run your own copy.
- The frame protection relies on script, because GitHub Pages cannot send the response header that does this job natively. It fails closed: if scripts are disabled, the page stays hidden.
- Browser extensions you have installed can read any page you visit. No web page can prevent that.
- A downloaded file is an ordinary file on your device. It holds your numbers, and the stage, owner and group names from your deals file. With a Deal ID column picked it also holds deal IDs: those of the deals open longest and of the deals that changed. Whoever you send it to can read them.
- A shared link contains the quick numbers in it. Anyone who has the link can read them, and it is stored in the history of any browser that opens it.
- Text on your clipboard can be read by whatever you paste it into.

## Supply chain

- Zero runtime dependencies and zero build step. What is in the repo is what runs.
- The test workflow pins its one GitHub Action to a commit and has read-only permissions.

## Reporting a problem

Open a private report from the repository's Security tab, under "Report a vulnerability". Please do not open a public issue for security problems.
