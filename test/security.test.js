// Guards the promises in SECURITY.md so a later change cannot quietly break them.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const scripts = ["guard.js", "format.js", "csv.js", "deals.js", "coverage.js", "share.js", "report.js", "chart.js", "sample.js", "app.js"];
const pure = ["format.js", "csv.js", "deals.js", "coverage.js", "share.js", "report.js", "sample.js"];
const html = read("index.html");
const Sample = require("../sample.js");

const SITE = "https://shenrydev.github.io/pipeline-coverage-calculator/";
const EXAMPLE_LINK = "#v=1&cur=USD&on=2027-02-15&t=1000000&c=380000&o=1469000&w=25&s=40&d=44&a=35000";
// What the example adds to its link since the what-if and the next period.
// EXAMPLE_LINK is kept as it was, as a link made before them.
const EXAMPLE_NEWER = "&sl=20&pd=90&nt=1100000";
const EXAMPLE_VERDICT = "Short by $221,950. You need 26 more deals created by Feb 19, 2027.";

// Every file in the project, apart from what git and the editor keep.
function listFiles(dir, prefix) {
  let found = [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    if (entry.name === ".git" || entry.name === "node_modules") return;
    const name = prefix ? prefix + "/" + entry.name : entry.name;
    if (entry.isDirectory()) found = found.concat(listFiles(path.join(dir, entry.name), name));
    else found.push(name);
  });
  return found.sort();
}
const files = listFiles(root, "");
const textFiles = files.filter((name) => !/\.png$/.test(name));
const policyOf = () => html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)[1];

test("the page forbids all network requests and unsafe script sinks", () => {
  const policy = policyOf();
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /script-src 'self'(;|$)/);
  assert.match(policy, /require-trusted-types-for 'script'/);
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval|https?:|\*/);
});

test("the policy is exactly the one the series uses, with nothing loosened", () => {
  assert.equal(
    policyOf(),
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types 'none'"
  );
  assert.equal(html.match(/Content-Security-Policy/g).length, 1);
});

test("the policy allows no connections, frames, fonts, media, objects or workers", () => {
  assert.doesNotMatch(policyOf(), /connect-src|frame-src|child-src|font-src|media-src|object-src|worker-src|manifest-src/);
});

test("the policy comes before anything the page loads", () => {
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<link"));
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<script"));
});

test("the page sends no referrer when a link is followed", () => {
  assert.match(html, /<meta name="referrer" content="no-referrer" \/>/);
});

test("the page loads nothing from another site", () => {
  const loaded = [...html.matchAll(/<(?:script|link|img|iframe)[^>]*\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(loaded.length > 0);
  for (const url of loaded) assert.doesNotMatch(url, /^(https?:)?\/\//, `${url} is loaded from another site`);
});

test("everything the page loads is a file in the project", () => {
  const loaded = [...html.matchAll(/<(?:script|link)[^>]*\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(loaded, ["style.css"].concat(scripts));
  loaded.forEach((name) => assert.ok(files.includes(name), name));
});

test("the page has no images, frames, forms that post, or embedded objects", () => {
  assert.doesNotMatch(html, /<(img|iframe|object|embed|video|audio|source|base)\b/i);
  assert.doesNotMatch(html, /\saction\s*=|\smethod\s*=|<input[^>]*type="(submit|hidden|image|password|email)"/i);
  assert.doesNotMatch(html, /<button(?![^>]*type="button")/);
});

test("the two file inputs each take a CSV, one file at a time, and have no name to post under", () => {
  const inputs = html.match(/<input[^>]*type="file"[^>]*>/g);
  // The deals as they are now, and an earlier file of the same deals.
  assert.equal(inputs.length, 2);
  assert.match(inputs[0], /id="deals-file" type="file" accept="\.csv,text\/csv,text\/plain"/);
  assert.match(inputs[1], /id="earlier-file" type="file" accept="\.csv,text\/csv,text\/plain"/);
  inputs.forEach((input) => assert.doesNotMatch(input, /multiple|webkitdirectory|capture|\sname=/));
  assert.doesNotMatch(html, /<(input|select|textarea|button|form)\b[^>]*\sname=/);
});

test("the page has no inline scripts, handlers, or styles", () => {
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(html, /\sstyle\s*=|<style/i);
});

test("the frame guard runs before every other script", () => {
  const order = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, scripts);
  assert.ok(html.indexOf('<script src="guard.js">') < html.indexOf("<body"));
});

test("the page stays hidden until the frame guard says it is the top page", () => {
  const css = read("style.css");
  assert.match(css, /main \{\s*visibility: hidden;\s*\}/);
  assert.match(css, /\.ready main \{\s*visibility: visible;\s*\}/);
  assert.match(css, /\.framed main \{\s*display: none;\s*\}/);
  assert.match(read("guard.js"), /framed = window\.top !== window\.self/);
});

test("the frame guard hides the page when it is framed and shows it when it is not", () => {
  const run = (top, self) => {
    const document = { documentElement: { className: "" } };
    const window = { self };
    Object.defineProperty(window, "top", { get: top });
    vm.runInNewContext(read("guard.js"), { window, document });
    return document.documentElement.className;
  };
  const self = {};
  assert.equal(run(() => self, self), "ready");
  assert.equal(run(() => ({}), self), "framed");
  assert.equal(
    run(() => {
      throw new Error("blocked");
    }, self),
    "framed"
  );
});

test("scripts never build HTML from text, run text as code, store data, or call out", () => {
  const banned =
    /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new Function|localStorage|sessionStorage|indexedDB|document\.cookie|\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|\bimport\s*\(/;
  for (const name of scripts) assert.doesNotMatch(read(name), banned, `${name} uses a banned API`);
  assert.doesNotMatch(html, banned);
});

test("scripts open no windows, workers, sockets or channels", () => {
  const banned =
    /window\.open|postMessage|new Worker|SharedWorker|serviceWorker|RTCPeerConnection|BroadcastChannel|new Image|\.src\s*=|setAttribute\(\s*["']src["']|require\s*\(/;
  for (const name of scripts) assert.doesNotMatch(read(name), banned, `${name} uses a banned API`);
});

test("scripts never run a string on a timer", () => {
  for (const name of scripts) {
    assert.doesNotMatch(read(name), /set(Timeout|Interval)\(\s*["'`]/, name);
    assert.doesNotMatch(read(name), /setInterval/, name);
  }
});

test("scripts never set inline styles, which the policy would block", () => {
  const banned = /\.style\b|cssText|setAttribute\(\s*["']style["']|createElement\(\s*["']style["']\)/;
  for (const name of scripts) assert.doesNotMatch(read(name), banned, `${name} sets a style from script`);
});

test("text is only ever placed on the page as plain text", () => {
  const app = read("app.js");
  // Every node is built by one helper that sets textContent.
  assert.match(app, /node\.textContent = text/);
  for (const name of scripts) {
    assert.doesNotMatch(read(name), /createContextualFragment|DOMParser|srcdoc|\.setHTML|document\.execCommand\(\s*["']insertHTML|createHTML|trustedTypes/, name);
  }
});

test("only the page script, the chart and the frame guard touch the page", () => {
  pure.forEach((name) => {
    assert.doesNotMatch(read(name), /\bdocument\b|\bwindow\b|\bnavigator\b|\blocation\b|\bhistory\b|FileReader|\bBlob\b/, name);
  });
});

test("a file is read as text by the page, once, after its size is checked", () => {
  const app = read("app.js");
  assert.equal(app.match(/new FileReader\(\)/g).length, 1);
  assert.equal(app.match(/readAsText\(/g).length, 1);
  assert.doesNotMatch(app, /readAsDataURL|readAsArrayBuffer|readAsBinaryString|\.arrayBuffer\(|\.stream\(|createObjectURL\(file/);
  // Both files go through this one function. The second argument only says which of the two it is.
  const loader = app.slice(app.indexOf("function loadFile(file, earlier)"), app.indexOf("// Shows text in a read-only box"));
  assert.ok(loader.length > 0 && app.indexOf("function loadFile(file, earlier)") > 0);
  assert.equal(app.match(/loadFile\(/g).length, 3);
  assert.ok(loader.indexOf("if (file.size > Deals.MAX_BYTES)") < loader.indexOf("new FileReader()"));
  assert.ok(loader.indexOf("if (file.size > Deals.MAX_BYTES)") > 0);
  // The file's own name is never used.
  assert.doesNotMatch(app, /file\.name|\.webkitRelativePath|lastModified/);
  for (const name of scripts.filter((item) => item !== "app.js")) assert.doesNotMatch(read(name), /FileReader|readAsText/, name);
});

test("pasted and loaded text is checked against the size cap before it is parsed", () => {
  const app = read("app.js");
  assert.ok(app.indexOf("function loadText(text, isExample, earlier)") > 0);
  const loader = app.slice(app.indexOf("function loadText(text, isExample, earlier)"), app.indexOf("function loadFile(file, earlier)"));
  assert.ok(loader.indexOf("text.length > Deals.MAX_BYTES") > 0);
  assert.ok(loader.indexOf("text.length > Deals.MAX_BYTES") < loader.indexOf("Csv.parse("));
  assert.match(loader, /Csv\.parse\(text, \{ maxRows: Deals\.MAX_ROWS \}\)/);
  assert.equal(app.match(/Csv\.parse\(/g).length, 1);
});

test("a shared link is read by one function that only accepts the fixed keys and plain numbers", () => {
  const app = read("app.js");
  const reader = app.slice(app.indexOf("function readHash()"), app.indexOf('byId("asOf").value = F.isoDate(today());'));
  assert.ok(reader.length > 0);
  // The fragment goes straight to the strict reader and nowhere else.
  assert.match(reader, /var values = Share\.decode\(location\.hash\);/);
  assert.match(reader, /if \(values === null\) return false;/);
  assert.equal(app.match(/location\.hash/g).length, 1);
  assert.doesNotMatch(app, /location\.search|URLSearchParams|decodeURI|unescape|document\.referrer|document\.URL|window\.name/);
  const share = read("share.js");
  assert.match(share, /var NUMBER = \/\^\\d\{1,13\}\(\\\.\\d\{1,4\}\)\?\$\/;/);
  assert.match(share, /if \(!\/\^\[a-zA-Z0-9=&\.\\-\]\+\$\/\.test\(text\)\) return null;/);
  assert.match(share, /if \(!entry \|\| !NUMBER\.test\(value\)\) return null;/);
  assert.doesNotMatch(share, /decodeURI|unescape|JSON\.parse|atob/);
});

test("values from a link reach the fields only as numbers, a checked date or a listed currency", () => {
  const app = read("app.js");
  const apply = app.slice(app.indexOf("function applyValues(values)"), app.indexOf("// Fills the fields from a shared link"));
  assert.match(apply, /typeof value === "number" && isFinite\(value\) \? String\(value\) : ""/);
  assert.doesNotMatch(apply, /textContent|setAttribute|placeholder/);
});

test("typing never changes the address, so the numbers stay out of browser history", () => {
  const app = read("app.js");
  assert.doesNotMatch(app, /pushState|location\.hash\s*=|location\.href\s*=|location\.assign|location\.replace|location\s*=/);
  // The one allowed use removes a link's numbers from the address after reading them.
  assert.equal(app.match(/replaceState/g).length, 1);
  assert.match(app, /replaceState\(null, "", location\.href\.split\("#"\)\[0\]\)/);
  for (const name of scripts.filter((item) => item !== "app.js")) assert.doesNotMatch(read(name), /replaceState|pushState|location/, name);
});

test("the page has no link that jumps to a part of itself, which would change the address", () => {
  assert.doesNotMatch(html, /href="#/);
});

test("the link is only built when its button is pressed, and never holds deals, stage rates or owner targets", () => {
  const app = read("app.js");
  assert.equal(app.match(/inputsLink\(\)/g).length, 2);
  const builder = app.slice(app.indexOf("function inputsLink()"), app.indexOf("// Puts a set of quick numbers into the fields"));
  assert.match(builder, /return location\.href\.split\("#"\)\[0\] \+ "#" \+ Share\.encode\(inputs\);/);
  assert.doesNotMatch(builder, /state\.|deals|stageRates|ownerTargets|loaded\(/);
  assert.doesNotMatch(read("share.js").replace(/^\s*\/\/.*$/gm, ""), /deals|stage|owner|csv/i);
  assert.equal(app.match(/Share\.encode\(/g).length, 1);
});

test("the only web address a script puts in a link is a file it just built", () => {
  const app = read("app.js");
  assert.deepEqual(app.match(/\.href = [^;]+;/g), [".href = url;"]);
  assert.match(app, /var url = URL\.createObjectURL\(blob\);/);
  for (const name of scripts.filter((item) => item !== "app.js")) assert.doesNotMatch(read(name), /\.href\b/, name);
});

test("the page itself links to three fixed places, each with rel noopener", () => {
  const links = [...html.matchAll(/<a\s([^>]*)>/g)].map((m) => m[1]);
  assert.deepEqual(
    links.map((attrs) => attrs.match(/href="([^"]+)"/)[1]),
    [SITE, "https://seankhenry.com/?intent=project#contact", "https://github.com/shenrydev/pipeline-coverage-calculator"]
  );
  links.forEach((attrs) => assert.match(attrs, /rel="noopener"/));
  assert.doesNotMatch(html, /target="_blank"/);
});

test("the download is saved by one function under one fixed name", () => {
  const app = read("app.js");
  assert.equal(app.match(/\.download = /g).length, 1);
  assert.match(app, /link\.download = fileName;/);
  assert.match(app, /var CSV_NAME = "pipeline-coverage-results\.csv";/);
  assert.equal(app.match(/saveFile\(/g).length, 2);
  assert.equal(app.match(/new Blob\(/g).length, 1);
});

test("the CSV download goes through the writer that makes formula cells safe", () => {
  const app = read("app.js");
  assert.match(app, /saveFile\("\\ufeff" \+ Csv\.serialize\(rows\), "text\/csv;charset=utf-8", CSV_NAME/);
  assert.equal(app.match(/Csv\.serialize\(/g).length, 1);
  assert.match(read("csv.js"), /return \/\^\[=\+\\-@\\t\\r\]\/\.test\(text\) \? "'" \+ text : text;/);
});

test("the page writes to the clipboard when asked and never reads it", () => {
  for (const name of scripts) assert.doesNotMatch(read(name), /readText|clipboard\.read|["']paste["']|["']drop["']|dataTransfer/, name);
  assert.equal(read("app.js").match(/clipboard\.writeText\(/g).length, 1);
});

test("the only attributes a script sets are a fixed, harmless few", () => {
  const allowed = ["for", "scope", "readonly", "aria-label"];
  const names = [];
  ["app.js", "chart.js"].forEach((name) => {
    [...read(name).matchAll(/setAttribute\(\s*"([^"]+)"/g)].forEach((m) => names.push(m[1]));
  });
  assert.ok(names.length > 0);
  names.forEach((name) => assert.ok(allowed.includes(name), `setAttribute("${name}")`));
  // The one attribute set from a variable is in the chart, from its own fixed list.
  assert.equal(read("app.js").match(/setAttribute\((?!")/g), null);
});

test("an element id made by a script is a fixed word and a position, never text from a file", () => {
  const app = read("app.js");
  const ids = [...app.matchAll(/tableInput\(([^,]+),/g)].map((m) => m[1]).filter((id) => id !== "id");
  assert.deepEqual(ids, ['"stage-rate-" + index', '"stage-slip-" + index', '"owner-target-" + index', '"group-target-" + index', '"month-target-" + index']);
  assert.equal(app.match(/\.id = /g).length, 1);
});

test("the chart sets its own attributes from a fixed list and its lengths from clamped numbers", () => {
  const chart = read("chart.js");
  assert.match(chart, /function clamp\(percent\)/);
  assert.match(chart, /width: clamp\(\(row\.value \/ top\) \* 100\)/);
  assert.match(chart, /class: "bar-fill " \+ KINDS\[index % KINDS\.length\]/);
  const keys = [...chart.matchAll(/[{,]\s*"?([a-zA-Z-]+[a-zA-Z0-9]*)"?:/g)].map((m) => m[1]);
  const allowed = ["class", "viewBox", "preserveAspectRatio", "aria-hidden", "focusable", "x", "y", "width", "height", "draw"];
  keys.forEach((key) => assert.ok(allowed.includes(key), `chart attribute ${key}`));
});

test("names from a file are kept in Maps, never as keys of a plain object", () => {
  const coverage = read("coverage.js");
  assert.match(coverage, /var stageMap = new Map\(\);/);
  assert.match(coverage, /var ownerMap = new Map\(\);/);
  const app = read("app.js");
  assert.match(app, /stageRates: new Map\(\),/);
  assert.match(app, /ownerTargets: new Map\(\),/);
  assert.doesNotMatch(app, /\[stage\.name\]|\[owner\.name\]|\[name\] =/);
  assert.doesNotMatch(coverage, /\[stageName\]|\[ownerName\]|\[deal\.stage\]|\[deal\.owner\]/);
});

test("there are no dependencies to compromise", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.optionalDependencies, undefined);
  assert.equal(pkg.peerDependencies, undefined);
  assert.deepEqual(pkg.scripts, { test: "node --test" });
  assert.deepEqual(Object.keys(pkg).sort(), ["description", "license", "name", "private", "scripts", "version"]);
});

test("there is no lock file, no installed package folder and no build output", () => {
  ["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "node_modules", "dist", "build"].forEach((name) => {
    assert.equal(fs.existsSync(path.join(root, name)), false, name);
  });
});

test("the list of files in the project is pinned", () => {
  assert.deepEqual(files, [
    ".gitattributes",
    ".github/ISSUE_TEMPLATE/bug_report.md",
    ".github/ISSUE_TEMPLATE/config.yml",
    ".github/ISSUE_TEMPLATE/feature_request.md",
    ".github/dependabot.yml",
    ".github/workflows/test.yml",
    "CONTRIBUTING.md",
    "LICENSE",
    "README.md",
    "SECURITY.md",
    "app.js",
    "chart.js",
    "coverage.js",
    "csv.js",
    "deals.js",
    "format.js",
    "guard.js",
    "index.html",
    "package.json",
    "report.js",
    "sample-deals-earlier.csv",
    "sample-deals.csv",
    "sample.js",
    "screenshot.png",
    "share.js",
    "style.css",
    "test/coverage.test.js",
    "test/csv.test.js",
    "test/deals.test.js",
    "test/format.test.js",
    "test/report.test.js",
    "test/sample.test.js",
    "test/security.test.js",
    "test/share.test.js",
  ]);
});

test("the tests load only Node's own modules and the project's own files", () => {
  files.filter((name) => name.startsWith("test/")).forEach((name) => {
    [...read(name).matchAll(/require\("([^"]+)"\)/g)].forEach((m) => {
      assert.match(m[1], /^(node:(test|assert\/strict|fs|path|vm)|\.\.\/[a-z]+\.js)$/, `${name} requires ${m[1]}`);
    });
  });
});

test("the test workflow is pinned to a commit, read-only, and runs on Linux and Windows", () => {
  const workflow = read(".github/workflows/test.yml");
  const uses = [...workflow.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
  assert.equal(uses.length, 1);
  assert.match(uses[0], /^actions\/checkout@[0-9a-f]{40}$/);
  assert.match(workflow, /permissions:\s*\n\s*contents: read/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /os: \[ubuntu-latest, windows-latest\]/);
  assert.match(workflow, /- run: node --test/);
});

test("no file in the project has a long dash", () => {
  for (const name of textFiles) {
    const text = read(name);
    assert.ok(!text.includes(String.fromCharCode(0x2014)), `${name} has an em dash`);
    assert.ok(!text.includes(String.fromCharCode(0x2013)), `${name} has an en dash`);
  }
});

test("no file name has a character that Windows refuses", () => {
  files.forEach((name) => assert.match(name, /^[A-Za-z0-9._\/-]+$/, name));
});

test("the styles set no fixed width that could push a narrow screen sideways", () => {
  const css = read("style.css");
  assert.doesNotMatch(css, /(^|[\s;{])(min-)?width:\s*\d{3,}px/);
  assert.doesNotMatch(css, /@import|url\(|expression\(|javascript:/i);
});

test("every control on the page has a label, and every button has words on it", () => {
  const ids = [...html.matchAll(/<(?:input|select|textarea|progress)\b[^>]*\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, [
    "currency", "asOf", "target", "closed", "open", "winRate", "cycleDays", "daysLeft", "avgDeal", "slip", "periodDays", "nextTarget",
    "deals-file", "deals-paste", "col-amount", "col-stage", "col-close", "col-owner", "col-created", "col-group", "col-id", "date-order",
    "agingDays", "earlier-file", "earlier-paste", "earlierClosed", "copy-text",
  ]);
  ids.forEach((id) => assert.match(html, new RegExp(`<label for="${id}"`), `${id} has no label`));
  const buttons = [...html.matchAll(/<button\b[^>]*>([^<]*)<\/button>/g)];
  assert.equal(buttons.length, 10);
  buttons.forEach((m) => {
    assert.ok(m[1].trim().length > 3, m[0]);
    assert.match(m[0], /type="button"/);
  });
});

test("every input a script adds to a table gets a label that points at it", () => {
  const app = read("app.js");
  const builder = app.slice(app.indexOf("function tableInput("), app.indexOf("// The editable table of stage win rates"));
  assert.match(builder, /var label = make\("label", "sr-only", labelText\);/);
  assert.match(builder, /label\.setAttribute\("for", id\);/);
  assert.match(builder, /input\.id = id;/);
});

test("every message that describes a field is on the page", () => {
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  [...html.matchAll(/aria-(?:describedby|labelledby)="([^"]+)"/g)].forEach((m) => {
    m[1].split(" ").forEach((id) => assert.ok(ids.has(id), id));
  });
});

test("no id is used twice on the page", () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test("the page says in plain words that this is an estimate and not a forecast", () => {
  assert.match(html.replace(/\s+/g, " "), /An estimate from the numbers you typed and the deals you loaded\. It assumes your past win rate and cycle length hold\. It is not a forecast\./);
});

test("the page says that deals are never uploaded, stored or put in a link", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /It is never uploaded, stored or put in a link\./);
  assert.match(flat, /The link holds the quick numbers only\. Deals from a file, stage win rates and owner targets are never put in a link\./);
});

test("no number is presented as a benchmark, and no field comes filled in", () => {
  for (const name of ["index.html", "README.md", "report.js", "app.js"]) {
    assert.doesNotMatch(read(name), /industry (average|standard)|on average,? (teams|companies)|studies show|research shows|best in class|most (teams|companies) (need|have|close)/i, name);
  }
  assert.doesNotMatch(html, /<input[^>]*\svalue="/);
  assert.doesNotMatch(html, /placeholder="/);
});

test("the page and the docs carry no prices and no sales pitch beyond the one footer line", () => {
  for (const name of ["index.html", "README.md", "SECURITY.md", "CONTRIBUTING.md"]) {
    // The table of other tools names the Discount Impact Calculator. That one row, word for word, is set aside, and the word stays refused everywhere else.
    const toolRow = "| [Discount Impact Calculator](https://seankhenry.com/tools/discount-impact-calculator) | What a discount does to margin per deal and how many more deals it takes to make the same total margin, with the working shown line by line. Runs in the browser. | [Source](https://github.com/shenrydev/discount-impact-calculator) |";
    assert.doesNotMatch(name === "README.md" ? read(name).replace(toolRow, "") : read(name), /hire me|book a call|pricing|per month|discount|limited time|free trial|sign up/i, name);
  }
  assert.equal(html.match(/Talk to Sean Henry/g).length, 1);
});

// A stand-in for the page, with just enough of the DOM to run the page's
// scripts in Node. It records every element the scripts make and every
// attribute they set, so the tests below can check where text ends up.
function openPage(hash) {
  const made = [];
  const downloads = [];
  const blobs = new Map();
  const byId = {};
  const copied = [];
  class Node {
    constructor(tag) {
      this.tagName = tag;
      this.children = [];
      this.attributes = {};
      this.listeners = {};
      this.text = "";
      this.value = "";
      this.hidden = false;
      this.readOnly = false;
      this.className = "";
      made.push(this);
    }
    set id(value) {
      this.idValue = value;
      byId[value] = this;
    }
    get id() {
      return this.idValue;
    }
    set textContent(value) {
      this.children = [];
      this.text = String(value);
    }
    get textContent() {
      return this.text + this.children.map((child) => child.textContent).join("");
    }
    get firstChild() {
      return this.children[0] || null;
    }
    appendChild(child) {
      this.children.push(child);
      return child;
    }
    removeChild(child) {
      this.children = this.children.filter((item) => item !== child);
    }
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    }
    addEventListener(type, handler) {
      (this.listeners[type] = this.listeners[type] || []).push(handler);
    }
    fire(type, event) {
      (this.listeners[type] || []).forEach((handler) => handler(event || { target: this }));
    }
    focus() {}
    select() {}
    click() {
      if (this.tagName === "a") downloads.push({ name: this.download, text: blobs.get(this.href) });
      else this.fire("click");
    }
  }
  // The elements index.html already holds.
  [...html.matchAll(/<([a-z0-9]+)\b[^>]*\sid="([^"]+)"[^>]*>/g)].forEach((m) => {
    const node = new Node(m[1]);
    node.id = m[2];
    if (/\shidden(\s|>|\/)/.test(m[0])) node.hidden = true;
  });
  byId.currency.value = "USD";
  byId["date-order"].value = "auto";
  const location = { href: SITE + (hash || ""), hash: hash || "" };
  const replaced = [];
  const windowListeners = {};
  const context = {
    document: {
      body: new Node("body"),
      getElementById: (id) => byId[id] || null,
      createElement: (tag) => new Node(tag),
      createElementNS: (ns, tag) => new Node(tag),
      execCommand: () => false,
    },
    location,
    history: {
      replaceState: (state, title, url) => {
        replaced.push(url);
        location.href = url;
        location.hash = "";
      },
    },
    navigator: { clipboard: { writeText: (text) => (copied.push(text), { then: (done) => done() }) } },
    setTimeout: () => 0,
    Blob: function (parts) {
      this.text = parts.join("");
    },
    FileReader: function () {
      this.readAsText = (file) => {
        this.result = file.text;
        this.onload();
      };
    },
    URL: {
      createObjectURL: (blob) => {
        const url = "blob:" + blobs.size;
        blobs.set(url, blob.text);
        return url;
      },
      revokeObjectURL: () => {},
    },
  };
  context.window = context;
  context.globalThis = context;
  context.addEventListener = (type, handler) => (windowListeners[type] = handler);
  context.print = () => {};
  vm.createContext(context);
  scripts.slice(1).forEach((name) => vm.runInContext(read(name), context, { filename: name }));
  const get = (id) => byId[id];
  return {
    get,
    made,
    downloads,
    copied,
    replaced,
    location,
    text: (id) => get(id).textContent,
    click: (id) => get(id).click(),
    type: (id, value) => {
      get(id).value = value;
      get("inputs").fire("input");
    },
    typeIn: (id, value) => {
      get(id).value = value;
      get(id).fire("input");
    },
    pick: (id, value) => {
      get(id).value = value;
      get(id).fire("change");
    },
    choose: (text, size) => {
      const target = { files: [{ size: size === undefined ? text.length : size, text, name: "<img src=x onerror=alert(1)>.csv" }], value: "x" };
      get("deals-file").fire("change", { target });
    },
    chooseEarlier: (text, size) => {
      const target = { files: [{ size: size === undefined ? text.length : size, text, name: "<img src=x onerror=alert(1)>.csv" }], value: "x" };
      get("earlier-file").fire("change", { target });
    },
    paste: (text) => {
      get("deals-paste").value = text;
      get("use-paste").click();
    },
    openLink: (fragment) => {
      location.hash = fragment;
      location.href = location.href.split("#")[0] + fragment;
      windowListeners.hashchange();
    },
  };
}

const QUICK = { target: "1000000", closed: "380000", open: "1200000", winRate: "25", cycleDays: "40", daysLeft: "44", avgDeal: "25000", asOf: "2027-02-15" };
function typeQuick(page, values) {
  Object.keys(values || QUICK).forEach((id) => page.type(id, (values || QUICK)[id]));
}

test("a fresh page has empty fields, no results and an unchanged address", () => {
  const page = openPage();
  ["target", "closed", "open", "winRate", "cycleDays", "daysLeft", "avgDeal"].forEach((id) => assert.equal(page.get(id).value, "", id));
  assert.match(page.get("asOf").value, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(page.text("verdict"), "Type a target to see where you stand.");
  assert.equal(page.get("results-body").hidden, true);
  assert.equal(page.get("deals-loaded").hidden, true);
  assert.deepEqual(page.replaced, []);
});

test("typing the quick numbers updates the results and never touches the address", () => {
  const page = openPage();
  typeQuick(page);
  assert.equal(page.text("verdict"), "Short by $320,000. You need 52 more deals created by Feb 19, 2027.");
  assert.equal(page.get("results-body").hidden, false);
  assert.equal(page.text("card-gap"), "$620,000");
  assert.equal(page.text("card-have"), "1.9x");
  assert.equal(page.text("card-need"), "4.0x");
  assert.equal(page.text("card-landing"), "$680,000");
  assert.equal(page.get("measure-rows").children.length, 13);
  assert.equal(page.text("daysLeft-help"), "The period ends on Mar 31, 2027.");
  assert.equal(page.get("deal-results").hidden, true);
  assert.deepEqual(page.replaced, []);
  assert.equal(page.location.hash, "");
  assert.equal(page.location.href, SITE);
});

test("amounts typed with a currency sign and commas are read", () => {
  const page = openPage();
  typeQuick(page, Object.assign({}, QUICK, { target: "$1,000,000", open: "1 200 000" }));
  assert.equal(page.text("verdict"), "Short by $320,000. You need 52 more deals created by Feb 19, 2027.");
});

for (const [id, value, message] of [
  ["target", "abc", "Use a number of zero or more."],
  ["closed", "-5", "Use a number of zero or more."],
  ["winRate", "101", "Use a percent from 0 to 100."],
  ["open", "<script>alert(1)</script>", "Use a number of zero or more."],
  ["avgDeal", "99999999999999", "Use a number of zero or more."],
  ["daysLeft", "5000", "That is more than this tool can use."],
]) {
  test(`typing ${JSON.stringify(value)} into ${id} shows a plain message and treats the field as blank`, () => {
    const page = openPage();
    typeQuick(page);
    page.type(id, value);
    assert.equal(page.text(id + "-error"), message);
    assert.equal(page.get(id + "-error").hidden, false);
    assert.doesNotMatch(page.text("results"), /NaN|Infinity|undefined|<script>/);
    page.type(id, QUICK[id]);
    assert.equal(page.get(id + "-error").hidden, true);
  });
}

test("zero win rate, zero target and a target already met each get their own words", () => {
  const page = openPage();
  typeQuick(page);
  page.type("winRate", "0");
  assert.match(page.text("verdict"), /^Short by \$620,000\. At a 0% win rate no amount of new pipeline closes that\./);
  assert.equal(page.text("card-need"), "No amount");
  page.type("winRate", "25");
  page.type("closed", "1200000");
  assert.equal(page.text("verdict"), "Target already met. Closed won is $200,000 over the target.");
  assert.equal(page.text("card-have"), "Target met");
  page.type("target", "0");
  assert.equal(page.text("verdict"), "Type a target to see where you stand.");
  assert.equal(page.get("results-body").hidden, true);
});

test("the currency picked changes the sign and nothing else", () => {
  const page = openPage();
  typeQuick(page);
  page.type("currency", "GBP");
  assert.equal(page.text("card-gap"), "\u00a3620,000");
  page.type("currency", "<script>");
  assert.equal(page.text("card-gap"), "$620,000");
});

test("the example fills the page with the figures the tests of the math expect", () => {
  const page = openPage();
  page.click("load-example");
  assert.equal(page.text("verdict"), EXAMPLE_VERDICT);
  assert.equal(page.text("deals-status"), "Read 40 open deals from 40 rows.");
  assert.equal(page.get("open").value, "1469000");
  assert.equal(page.get("open").readOnly, true);
  assert.equal(page.text("card-gap"), "$620,000");
  assert.equal(page.text("card-have"), "2.0x");
  assert.equal(page.text("card-need"), "4.0x");
  assert.equal(page.text("card-landing"), "$778,050");
  assert.equal(page.get("measure-rows").children.length, 15);
  assert.equal(page.get("stage-rows").children.length, 5);
  assert.equal(page.get("stage-rows").children[3].textContent, "Negotiation7$304,000$304,00045%$136,800");
  assert.equal(page.get("stage-rate-rows").children.length, 5);
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => page.get("stage-rate-" + i).value), ["10", "15", "25", "45", "70"]);
  assert.equal(page.text("late-note"), "Left out of usable pipeline: 6 deals worth $225,000 with a close date after Mar 31, 2027.");
  assert.equal(page.get("flag-rows").children.length, 5);
  assert.equal(page.get("flag-rows").children[1].textContent, "11QualifiedAveryNoneMar 15, 2027No amount");
  assert.equal(page.get("owner-rows").children.length, 4);
  assert.equal(page.get("owner-results").hidden, false);
  assert.match(page.text("stage-rates-note"), /^These win rates are made-up examples\. Replace them with your own\./);
  assert.equal(
    page.get("chart").attributes["aria-label"],
    "Bar chart. Target: $1,000,000. Closed won: $380,000. Weighted pipeline: $398,050. Gap left: $221,950. The table below has the same figures."
  );
});

test("the chart's bars take their lengths from whole numbers between 0 and 100", () => {
  const page = openPage();
  page.click("load-example");
  const fills = page.made.filter((node) => node.tagName === "rect" && /^bar-fill /.test(node.attributes.class));
  assert.deepEqual(fills.slice(-4).map((node) => node.attributes.width), ["100", "38", "40", "22"]);
  assert.deepEqual(fills.slice(-4).map((node) => node.attributes.class), ["bar-fill bar-target", "bar-fill bar-closed", "bar-fill bar-weighted", "bar-fill bar-gap"]);
});

test("a stage win rate typed in the table changes the weighted pipeline, and a bad one falls back with a message", () => {
  const page = openPage();
  page.click("load-example");
  page.typeIn("stage-rate-0", "20");
  assert.equal(page.get("stage-rows").children[0].textContent, "Discovery9$251,000$134,00020%$26,800");
  assert.equal(page.text("card-landing"), "$791,450");
  page.typeIn("stage-rate-0", "abc");
  assert.equal(page.get("stage-rows").children[0].textContent, "Discovery9$251,000$134,00025% (overall)$33,500");
  assert.equal(page.get("stage-rates-error").hidden, false);
  page.typeIn("stage-rate-0", "");
  assert.equal(page.get("stage-rates-error").hidden, true);
  assert.equal(page.get("stage-rate-0").placeholder, "25");
});

test("the stage table is there as soon as deals are loaded, before any target is typed", () => {
  const page = openPage();
  page.click("load-example");
  page.type("target", "");
  page.pick("col-stage", page.get("col-stage").value);
  assert.equal(page.get("results-body").hidden, true);
  assert.equal(page.get("stage-rate-rows").children.length, 5);
  assert.equal(page.get("stage-rate-rows").children[0].textContent, "Discovery9$251,000Win rate for the stage Discovery, in percentPercent expected to push out for the stage Discovery");
  // A rate typed before the target is kept and used once the target is there.
  page.typeIn("stage-rate-0", "20");
  page.type("target", "1000000");
  assert.equal(page.get("stage-rate-0").value, "20");
  assert.equal(page.get("stage-rows").children[0].textContent, "Discovery9$251,000$134,00020%$26,800");

  const fresh = openPage();
  fresh.choose("Amount,Stage\n100,Open\n250,Later\n");
  assert.equal(fresh.text("verdict"), "Type a target to see where you stand.");
  assert.equal(fresh.get("stage-rate-rows").children.length, 2);
  assert.match(fresh.text("stage-rates-note"), /^A stage left blank uses your overall win rate\./);
});

test("an owner's own figure replaces their even share", () => {
  const page = openPage();
  page.click("load-example");
  assert.equal(page.get("owner-rows").children[0].textContent, "Priya10$321,000$105,400Amount still to close for Priya2.1x$49,600");
  assert.equal(page.get("owner-target-0").placeholder, "155000");
  assert.equal(page.text("owners-note"), "The $620,000 still to close is split evenly between the 4 owners in the file. Type an owner's own figure to replace their share.");
  page.typeIn("owner-target-0", "100,000");
  assert.equal(page.get("owner-rows").children[0].textContent, "Priya10$321,000$105,400Amount still to close for Priya3.2x$0");
  // The other three now share what is left: (620,000 - 100,000) / 3.
  assert.equal(page.get("owner-rows").children[1].textContent, "Avery10$330,000$111,500Amount still to close for Avery1.9x$61,833");
  assert.equal(page.get("owner-target-1").placeholder, "173333");
  assert.equal(page.text("owners-note"), "You typed $100,000 for 1 owner. The $520,000 that is left of the $620,000 still to close is split evenly between the other 3 owners: $173,333 each.");
});

test("one owner's figure above the others' share re-splits the rest, and figures over the gap are called out", () => {
  const page = openPage();
  page.click("load-example");
  page.typeIn("owner-target-0", "400000");
  assert.deepEqual([1, 2, 3].map((i) => page.get("owner-target-" + i).placeholder), ["73333", "73333", "73333"]);
  page.typeIn("owner-target-1", "300000");
  assert.deepEqual([2, 3].map((i) => page.get("owner-target-" + i).placeholder), ["0", "0"]);
  assert.equal(
    page.text("owners-note"),
    "You typed $700,000 for 2 owners. That is $80,000 more than the $620,000 still to close. Nothing is left to split, so the other 2 owners have $0 to close. Check the figures."
  );
});

test("clearing empties every field and takes the deals away", () => {
  const page = openPage();
  page.click("load-example");
  page.click("clear");
  ["target", "closed", "open", "winRate", "cycleDays", "daysLeft", "avgDeal"].forEach((id) => assert.equal(page.get(id).value, "", id));
  assert.equal(page.get("open").readOnly, false);
  assert.equal(page.get("deals-loaded").hidden, true);
  assert.equal(page.get("results-body").hidden, true);
  assert.equal(page.text("deals-status"), "");
  page.type("target", "5");
  assert.equal(page.get("deal-results").hidden, true);
});

test("removing the deals goes back to the quick numbers and lets the open pipeline be typed again", () => {
  const page = openPage();
  page.click("load-example");
  page.click("remove-deals");
  assert.equal(page.get("open").readOnly, false);
  assert.equal(page.get("open").value, "1469000");
  assert.equal(page.text("verdict"), "Short by $252,750. You need 29 more deals created by Feb 19, 2027.");
  assert.equal(page.get("deal-results").hidden, true);
});

test("the copied link holds the quick numbers and nothing from the deals, and opening it restores them", () => {
  const page = openPage();
  page.click("load-example");
  page.typeIn("owner-target-0", "123456");
  page.click("copy-link");
  assert.deepEqual(page.copied, [SITE + EXAMPLE_LINK + EXAMPLE_NEWER]);
  assert.doesNotMatch(page.copied[0], /Avery|Priya|Proposal|Discovery|123456|Example/);
  const opened = openPage(EXAMPLE_LINK);
  assert.equal(opened.get("target").value, "1000000");
  assert.equal(opened.get("open").value, "1469000");
  assert.equal(opened.get("asOf").value, "2027-02-15");
  assert.equal(opened.get("currency").value, "USD");
  assert.equal(opened.text("verdict"), "Short by $252,750. You need 29 more deals created by Feb 19, 2027.");
  assert.equal(opened.get("deal-results").hidden, true);
  // The numbers are taken out of the address once they are read.
  assert.deepEqual(opened.replaced, [SITE]);
  // A link made before the what-if leaves its fields empty and shows no what-if.
  ["slip", "periodDays", "nextTarget"].forEach((id) => assert.equal(opened.get(id).value, "", id));
  assert.equal(opened.get("slip-results").hidden, true);
});

test("a link pasted into a page that is already open replaces the numbers and drops the loaded deals", () => {
  const page = openPage();
  page.click("load-example");
  page.openLink("#v=1&t=500000&c=100000&o=800000&w=50");
  assert.equal(page.get("target").value, "500000");
  assert.equal(page.get("avgDeal").value, "");
  assert.equal(page.get("open").readOnly, false);
  assert.equal(page.get("deals-loaded").hidden, true);
  assert.equal(page.text("verdict"), "On pace. Expected landing is $500,000, which meets the target.");
});

for (const [name, fragment] of [
  ["a script tag", "#<script>alert(1)</script>"],
  ["a script tag as a value", "#v=1&t=<script>alert(document.domain)</script>"],
  ["an image with a handler as a currency", "#v=1&t=5&cur=<img src=x onerror=alert(1)>"],
  ["a javascript address", "#javascript:alert(1)"],
  ["a prototype key", "#v=1&__proto__=1&constructor=2"],
  ["a key twice", "#v=1&t=5&t=999999"],
  ["a negative number", "#v=1&t=-500000"],
  ["a win rate over 100", "#v=1&t=500000&w=250"],
  ["a megabyte of text", "#v=1&t=" + "1".repeat(1000000)],
  ["an ordinary anchor", "#results"],
]) {
  test(`a link with ${name} changes nothing on the page`, () => {
    const page = openPage(fragment);
    assert.equal(page.get("target").value, "");
    assert.equal(page.get("results-body").hidden, true);
    assert.deepEqual(page.replaced, []);
    // No part of the fragment was written anywhere.
    const marker = fragment.slice(1, 12);
    page.made.forEach((node) => {
      assert.ok(!node.text.includes(marker));
      assert.ok(!String(node.value).includes(marker));
      Object.keys(node.attributes).forEach((key) => assert.ok(!node.attributes[key].includes(marker)));
    });
    // The same link pasted into the open page, after typing, leaves the typing alone.
    page.type("target", "750000");
    page.openLink(fragment);
    assert.equal(page.get("target").value, "750000");
  });
}

// As long as a name may be, so none of it is cut off.
const HOSTILE = '=HYPERLINK("http://bad.example")<img onerror=a()>[x](y)';
const HOSTILE_CSV =
  'Amount,Stage,Owner,Close date,"<svg onload=alert(2)>"\n' +
  '100000,"' + HOSTILE.replace(/"/g, '""') + '","' + HOSTILE.replace(/"/g, '""') + '",2027-03-01,x\n' +
  "50000,__proto__,constructor,2027-03-02,y\n";

test("hostile text in a deals file only ever lands as plain text, escaped in Markdown and neutralized in the CSV", () => {
  const page = openPage();
  typeQuick(page);
  page.choose(HOSTILE_CSV);
  assert.equal(page.text("deals-status"), "Read 2 open deals from 2 rows.");
  // On the page the names are the text of table cells and of labels.
  assert.equal(page.get("stage-rows").children[0].children[0].textContent, HOSTILE);
  assert.equal(page.get("owner-rows").children[0].children[0].textContent, HOSTILE);
  // A header from the file is the text of an option, and its value is a position.
  const options = page.made.filter((node) => node.tagName === "option" && node.text === "<svg onload=alert(2)>");
  // One option in each of the seven column pickers.
  assert.equal(options.length, 7);
  options.forEach((option) => assert.equal(option.value, "4"));
  page.made.forEach((node) => {
    Object.keys(node.attributes).forEach((key) => {
      assert.ok(!node.attributes[key].includes("bad.example"), key);
      assert.ok(!/onerror|onload/.test(node.attributes[key]), key);
    });
    assert.ok(node.href === undefined || !String(node.href).includes("bad.example"));
    assert.ok(node.id === undefined || /^[a-zA-Z0-9-]+$/.test(node.id), String(node.id));
    assert.ok(!["script", "img", "iframe", "object", "embed", "style", "link"].includes(node.tagName), node.tagName);
    assert.ok(!/onerror|onload/.test(node.className));
  });
  // The file's own name is never shown or used.
  assert.ok(page.made.every((node) => !node.text.includes(".csv") || node.text.includes("pipeline-coverage-results.csv")));

  page.click("copy-summary");
  assert.match(page.copied[0], /\| =HYPERLINK\("http\\:\/\/bad\.example"\)&lt;img onerror=a\(\)&gt;\\\[x\\\]\(y\) \| 1 \| \$100,000 \|/);
  assert.match(page.copied[0], /\| \\_\\_proto\\_\\_ \| 1 \| \$50,000 \|/);
  assert.doesNotMatch(page.copied[0], /<img|<svg/);

  page.click("save-csv");
  assert.deepEqual(page.downloads.map((file) => file.name), ["pipeline-coverage-results.csv"]);
  const lines = page.downloads[0].text.split("\r\n");
  assert.ok(lines[0].startsWith("\ufeffSection,Item,"));
  assert.equal(lines.filter((line) => line.startsWith('Stage,"\'=HYPERLINK(""http://bad.example"")')).length, 1);
  assert.equal(lines.filter((line) => line.startsWith('Owner,"\'=HYPERLINK(""http://bad.example"")')).length, 1);
  lines.forEach((line) => assert.doesNotMatch(line, /(^|,)"?[=+@]/, line));

  // The link still holds numbers only.
  page.click("copy-link");
  assert.equal(page.copied[1], SITE + "#v=1&cur=USD&on=2027-02-15&t=1000000&c=380000&o=150000&w=25&s=40&d=44&a=25000");
  assert.equal({}.polluted, undefined);
});

test("a file with rows that cannot be read says how many were skipped and why, and still gives a result", () => {
  const page = openPage();
  typeQuick(page);
  page.choose(
    "Stage,Amount,Close date,Created date\n" +
      "Proposal,100000,03/31/2027,01/05/2027\n" +
      "Proposal,abc,03/31/2027,01/05/2027\n" +
      "Proposal,500,someday,01/05/2027\n" +
      "Proposal,500,03/31/2027,last week\n" +
      "Closed Won,900,03/01/2027,01/05/2027\n" +
      "Discovery,,04/15/2027,02/14/2027\n"
  );
  assert.equal(
    page.text("deals-status"),
    "Read 2 open deals from 6 rows. Skipped 3 rows that could not be read: 1 for the amount, 1 for the close date, 1 for the created date. Left out 1 row in a closed, won or lost stage."
  );
  assert.equal(page.get("deals-error").hidden, true);
  assert.equal(page.get("open").value, "100000");
  assert.equal(page.text("late-note"), "Left out of usable pipeline: 1 deal worth $0 with a close date after Mar 31, 2027.");
});

test("dates that could be read either way are read month first, and the page says so", () => {
  const page = openPage();
  typeQuick(page);
  page.paste("Amount,Close date\n100,03/04/2027\n");
  assert.match(page.text("deals-status"), /Dates such as 03\/04\/2027 were read as month first\. Change the date order if that is wrong\.$/);
  page.pick("date-order", "dmy");
  assert.equal(page.text("late-note"), "Left out of usable pipeline: 1 deal worth $100 with a close date after Mar 31, 2027.");
  assert.doesNotMatch(page.text("deals-status"), /month first/);
});

for (const [name, text, size, message] of [
  ["a file over 5 MB", "Amount\n1\n", 5 * 1024 * 1024 + 1, "That file is over 5 MB. Export open deals only, with fewer columns, and try again."],
  ["text over 5 MB", "Amount\n" + "1\n".repeat(2700000), 10, "That is over 5 MB. Export open deals only, with fewer columns, and try again."],
  ["an empty file", "", 0, "That file is empty."],
  ["a header with no rows", "Amount,Stage\n", undefined, "That file has a header row but no records."],
  ["a file that is not text", "PK\u0003\u0004\u0000\u0000", undefined, "That does not look like a CSV file. Export your open deals as CSV and try again."],
  ["a file with no amount column", "Name,Stage\nx,Proposal\n", undefined, "Pick the column that holds the deal amount."],
  ["a file where no row can be read", "Amount\nabc\nxyz\n", undefined, "No open deals could be read from that. Check the columns picked below."],
]) {
  test(`${name} is refused with a plain message and leaves the results as they were`, () => {
    const page = openPage();
    typeQuick(page);
    page.choose(text, size);
    assert.equal(page.text("deals-error"), message);
    assert.equal(page.get("deals-error").hidden, false);
    assert.equal(page.text("verdict"), "Short by $320,000. You need 52 more deals created by Feb 19, 2027.");
    assert.equal(page.get("deal-results").hidden, true);
    assert.equal(page.get("open").readOnly, false);
  });
}

test("a file of 20,001 rows is cut to 20,000 and the page says so", () => {
  const page = openPage();
  typeQuick(page);
  page.choose("Amount\n" + "10\n".repeat(20001));
  assert.equal(page.text("deals-status"), "Read 20,000 open deals from 20,000 rows. Only the first 20,000 rows were read.");
  assert.equal(page.get("open").value, "200000");
});

test("pasting nothing asks for rows, and picking another column reads the file again", () => {
  const page = openPage();
  typeQuick(page);
  page.paste("   ");
  assert.equal(page.text("deals-error"), "Paste the rows first, with the header row on top.");
  page.paste("Value;Phase;Extra\n100000;Proposal;7\n50000;Discovery;9\n");
  assert.equal(page.text("deals-status"), "Read 2 open deals from 2 rows.");
  assert.equal(page.get("col-amount").value, "0");
  assert.equal(page.get("col-stage").value, "1");
  assert.equal(page.get("col-owner").value, "-1");
  assert.equal(page.get("owner-results").hidden, true);
  page.pick("col-amount", "2");
  assert.equal(page.get("open").value, "16");
  page.pick("col-amount", "<script>");
  assert.equal(page.text("deals-error"), "Pick the column that holds the deal amount.");
});

test("the example built into the page is loaded without any request", () => {
  const app = read("app.js");
  assert.match(app, /loadText\(Sample\.CSV, true, false\);/);
  assert.match(app, /loadText\(Sample\.CSV_EARLIER, true, true\);/);
  assert.equal(typeof Sample.CSV, "string");
  assert.equal(typeof Sample.CSV_EARLIER, "string");
});

// The numbers and links in the docs are checked against the code, so the
// docs cannot drift from what the page does.
const readme = read("README.md");
const TOOLS = [
  "speed-to-lead-calculator", "crm-dedupe-auditor", "rev-share-payout-calculator", "dedupe-cli", "gtm-agent-skills",
  "gtm-mcp-server", "revops-plugin", "awesome-gtm-engineering", "agent-guardrail-starter", "gtm-systems-scorecard",
  "icp-account-scorer", "reverse-funnel-calculator", "account-research-brief", "call-transcript-to-crm-notes",
  "sales-capacity-planner", "cac-payback-ltv-calculator", "sales-commission-calculator",
  "discount-impact-calculator", "outbound-math-calculator",
];

test("the README lists the other tools in the series and links only known places", () => {
  const start = readme.indexOf("## More free GTM tools");
  const table = readme.slice(start, readme.indexOf("## Contributing"));
  const rows = table.split("\n").filter((line) => /^\| \[/.test(line));
  assert.equal(rows.length, TOOLS.length);
  const sites = rows.map((row) => row.match(/\]\((https:\/\/seankhenry\.com\/tools\/[a-z-]+)\)/)[1]);
  assert.deepEqual(sites, TOOLS.map((id) => "https://seankhenry.com/tools/" + id));
  rows.forEach((row) => assert.match(row, /\[Source\]\(https:\/\/github\.com\/shenrydev\/[A-Za-z-]+\) \|$/));
  assert.doesNotMatch(table, /pipeline-coverage-calculator/);
  const links = [...readme.matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map((m) => m[1]);
  links.forEach((url) =>
    assert.match(url, /^https:\/\/(seankhenry\.com(\/tools\/[a-z-]+)?|github\.com\/shenrydev\/[A-Za-z-]+(\/actions\/workflows\/test\.yml(\/badge\.svg)?)?|shenrydev\.github\.io\/pipeline-coverage-calculator\/)$/, url)
  );
});

test("the README's example figures match a real run of the page", () => {
  const page = openPage();
  page.click("load-example");
  assert.ok(readme.includes("> " + EXAMPLE_VERDICT));
  page.get("measure-rows").children.forEach((row) => {
    const label = row.children[0].textContent;
    const value = row.children[1].textContent;
    assert.ok(readme.includes(`| ${label} | ${value} |`), `${label}: ${value}`);
  });
  page.get("stage-rows").children.forEach((row) => {
    assert.ok(readme.includes("| " + row.children.map((cell) => cell.textContent).join(" | ") + " |"), row.textContent);
  });
});

test("the README's limits match the code", () => {
  assert.ok(readme.includes("5 MB"));
  assert.ok(readme.includes("20,000 rows"));
  assert.ok(readme.includes("30 different stages"));
  assert.ok(readme.includes("50 owners"));
  assert.ok(readme.includes("first 25"));
});

test("the README shows the screenshot, and the file is a real PNG 1280 wide", () => {
  assert.match(readme, /\]\(screenshot\.png\)\]\(https:\/\/shenrydev\.github\.io\/pipeline-coverage-calculator\/\)/);
  const png = fs.readFileSync(path.join(root, "screenshot.png"));
  assert.equal(png.subarray(1, 4).toString("latin1"), "PNG");
  // The width is stored as four bytes at offset 16.
  assert.equal(png.readUInt32BE(16), 1280);
});

test("the README's file table names every file the page loads and every test file", () => {
  ["index.html", "style.css", "sample-deals.csv", "sample-deals-earlier.csv"].concat(scripts, files.filter((name) => name.startsWith("test/"))).forEach((name) => {
    assert.ok(readme.includes("| `" + name + "` |"), name);
  });
});

test("SECURITY.md names every script the page loads, and the count it gives is right", () => {
  const security = read("SECURITY.md");
  ["index.html"].concat(scripts).forEach((name) => assert.ok(security.includes("`" + name + "`"), name));
  assert.match(security, /It is eleven small files/);
  assert.equal(scripts.length + 1, 11);
});

// The slippage what-if and the next period view.
const SLIP_VERDICT = "Short by $301,560. You need 35 more deals created by Feb 19, 2027.";
const rowTexts = (page, id) => page.get(id).children.map((row) => row.children.map((cell) => cell.textContent));

test("the page has no what-if and no next period until they are asked for", () => {
  const page = openPage();
  typeQuick(page);
  assert.equal(page.get("slip-results").hidden, true);
  assert.equal(page.get("slip").value, "");
  assert.equal(page.get("periodDays").value, "");
  assert.equal(page.get("nextTarget").value, "");
  assert.equal(page.text("periodDays-help"), "The next period starts the day after this one ends and runs this many days.");
});

test("typing a push out percent shows both answers side by side and leaves the short answer alone", () => {
  const page = openPage();
  typeQuick(page);
  const before = page.text("verdict");
  page.type("slip", "20");
  assert.equal(page.get("slip-results").hidden, false);
  assert.equal(page.text("verdict"), before);
  assert.equal(page.text("slip-before"), before);
  assert.equal(page.text("slip-after"), "Short by $380,000. You need 61 more deals created by Feb 19, 2027.");
  assert.equal(page.text("slip-after-label"), "With 20% pushed out");
  assert.equal(page.text("slip-heading"), "With 20% pushed out");
  assert.match(page.text("slip-note"), /^Your own assumption: 20% of open pipeline, by amount, pushes out of this period\. That is \$240,000\./);
  assert.match(page.text("slip-note"), /not a measured rate/);
  assert.deepEqual(rowTexts(page, "slip-rows"), [
    ["Pipeline pushed out of the period", "$0", "$240,000 (20%)"],
    ["Open pipeline", "$1,200,000", "$960,000"],
    ["Coverage you have", "1.9x", "1.5x"],
    ["Weighted pipeline", "$300,000", "$240,000"],
    ["Expected landing", "$680,000", "$620,000"],
    ["Short of target by", "$320,000", "$380,000"],
    ["New pipeline needed", "$1,280,000", "$1,520,000"],
    ["New deals needed", "52", "61"],
  ]);
  assert.equal(page.get("slip-stage-wrap").hidden, true);
  // The cards and the chart still show the figures as they stand.
  assert.equal(page.text("card-landing"), "$680,000");
  page.type("slip", "");
  assert.equal(page.get("slip-results").hidden, true);
  page.type("slip", "0");
  assert.equal(page.get("slip-results").hidden, true);
});

for (const [value, message] of [["150", "Use a percent from 0 to 100."], ["-20", "Use a number of zero or more."], ["<script>alert(1)</script>", "Use a number of zero or more."], ["twenty", "Use a number of zero or more."]]) {
  test(`typing ${JSON.stringify(value)} as the push out percent shows a plain message and no what-if`, () => {
    const page = openPage();
    typeQuick(page);
    page.type("slip", value);
    assert.equal(page.text("slip-error"), message);
    assert.equal(page.get("slip-error").hidden, false);
    assert.equal(page.get("slip-results").hidden, true);
    page.made.forEach((node) => assert.ok(!node.text.includes("<script>")));
  });
}

test("the example shows the what-if for its made-up 20 percent, stage by stage", () => {
  const page = openPage();
  page.click("load-example");
  assert.equal(page.get("slip").value, "20");
  assert.equal(page.text("verdict"), EXAMPLE_VERDICT);
  assert.equal(page.text("slip-before"), EXAMPLE_VERDICT);
  assert.equal(page.text("slip-after"), SLIP_VERDICT);
  assert.equal(page.get("slip-stage-wrap").hidden, false);
  assert.deepEqual(rowTexts(page, "slip-stage-rows")[3], ["Negotiation", "$304,000", "$60,800 (20%)", "$243,200", "$109,440"]);
  assert.equal(page.get("slip-rows").children.length, 8);
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => page.get("stage-slip-" + i).placeholder), ["20", "20", "20", "20", "20"]);
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => page.get("stage-slip-" + i).value), ["", "", "", "", ""]);
  assert.match(page.text("stage-rates-note"), /The push out column is your own what-if\./);
});

test("a push out percent typed for one stage replaces the overall one there, and a bad one falls back with a message", () => {
  const page = openPage();
  page.click("load-example");
  page.typeIn("stage-slip-3", "50");
  assert.deepEqual(rowTexts(page, "slip-stage-rows")[3], ["Negotiation", "$304,000", "$152,000 (50%)", "$152,000", "$68,400"]);
  assert.deepEqual(rowTexts(page, "slip-stage-rows")[0], ["Discovery", "$134,000", "$26,800 (20%)", "$107,200", "$10,720"]);
  assert.equal(page.text("slip-heading"), "With your stage percents pushed out");
  assert.match(page.text("slip-note"), /^Your own assumption: each stage loses the push out percent you typed for it, and 20% for a stage left blank\./);
  // The table of this period's stages is not touched by the what-if.
  assert.equal(page.get("stage-rows").children[3].textContent, "Negotiation7$304,000$304,00045%$136,800");
  page.typeIn("stage-slip-3", "500");
  assert.equal(page.get("stage-rates-error").hidden, false);
  assert.match(page.text("stage-rates-error"), /A stage push out percent must be from 0 to 100\./);
  assert.deepEqual(rowTexts(page, "slip-stage-rows")[3], ["Negotiation", "$304,000", "$60,800 (20%)", "$243,200", "$109,440"]);
  page.typeIn("stage-slip-3", "");
  assert.equal(page.get("stage-rates-error").hidden, true);
  // With the overall percent gone, one stage's percent keeps the what-if on.
  page.typeIn("stage-slip-0", "100");
  page.type("slip", "");
  assert.equal(page.get("slip-results").hidden, false);
  assert.deepEqual(rowTexts(page, "slip-stage-rows").map((row) => row[2]), ["$134,000 (100%)", "$0 (0%)", "$0 (0%)", "$0 (0%)", "$0 (0%)"]);
  assert.equal(page.get("stage-slip-1").placeholder, "0");
});

test("the example shows what the next period starts with", () => {
  const page = openPage();
  page.click("load-example");
  assert.equal(page.text("periodDays-help"), "The next period runs from Apr 1, 2027 to Jun 29, 2027.");
  assert.equal(
    page.text("next-note"),
    "The next period runs from Apr 1, 2027 to Jun 29, 2027. 6 deals worth $225,000 cannot close in this period and have a close date inside it. That is its starting pipeline."
  );
  assert.equal(page.get("next-wrap").hidden, false);
  assert.deepEqual(rowTexts(page, "next-rows"), [
    ["Next period starts", "Apr 1, 2027"],
    ["Next period ends", "Jun 29, 2027"],
    ["Starting pipeline", "$225,000 in 6 deals"],
    ["Target for the next period", "$1,100,000"],
    ["Coverage at the start (starting pipeline / target)", "0.2x"],
    ["Coverage you need (1 / win rate)", "4.0x"],
    ["Weighted starting pipeline (by stage)", "$31,100"],
  ]);
  assert.deepEqual(rowTexts(page, "next-stage-rows"), [
    ["Discovery", "3", "$117,000", "10%", "$11,700"],
    ["Qualified", "2", "$76,000", "15%", "$11,400"],
    ["Proposal", "1", "$32,000", "25%", "$8,000"],
  ]);
});

test("the next period asks for what it is missing, and a shorter period leaves later deals out", () => {
  const page = openPage();
  page.click("load-example");
  page.type("nextTarget", "");
  assert.equal(rowTexts(page, "next-rows")[3][1], "Type a target for the next period");
  assert.equal(rowTexts(page, "next-rows")[4][1], "Type a target for the next period");
  assert.equal(rowTexts(page, "next-rows")[2][1], "$225,000 in 6 deals");
  page.type("periodDays", "");
  assert.equal(page.get("next-wrap").hidden, true);
  assert.equal(page.text("next-note"), "Type the days in a full period to see what the next period starts with.");
  page.type("periodDays", "14");
  assert.equal(page.get("next-wrap").hidden, false);
  assert.match(page.text("next-note"), /^The next period runs from Apr 1, 2027 to Apr 14, 2027\. /);
  assert.match(page.text("next-note"), /more deals? worth \$[\d,]+ cannot close in this period and ha(s|ve) no close date inside the next one, so (it is|they are) left out\.$/);
  page.type("periodDays", "<img src=x onerror=alert(1)>");
  assert.equal(page.get("next-wrap").hidden, true);
  assert.equal(page.text("periodDays-error"), "Use a number of zero or more.");
  page.type("daysLeft", "");
  assert.equal(page.text("next-note"), "Type the days left in the period and the days in a full period to see what the next period starts with.");
});

test("the next period needs deals: quick numbers alone show nothing for it", () => {
  const page = openPage();
  typeQuick(page);
  page.type("periodDays", "90");
  page.type("nextTarget", "1100000");
  assert.equal(page.get("deal-results").hidden, true);
  assert.equal(page.text("periodDays-help"), "The next period runs from Apr 1, 2027 to Jun 29, 2027.");
});

test("the what-if and the next period are in the Markdown summary and the CSV download", () => {
  const page = openPage();
  page.click("load-example");
  page.click("copy-summary");
  const summary = page.copied[0];
  assert.ok(summary.includes("### What if some pipeline pushes out"));
  assert.ok(summary.includes("| The short answer | " + EXAMPLE_VERDICT + " | " + SLIP_VERDICT + " |"));
  assert.ok(summary.includes("| Measure | As it stands | With 20% pushed out |"));
  assert.ok(summary.includes("Your own assumption: 20% of usable pipeline, by amount, pushes out of this period."));
  assert.ok(summary.includes("### Next period, from the same deals"));
  assert.ok(summary.includes("| Starting pipeline | $225,000 in 6 deals |"));
  assert.ok(summary.indexOf("**" + EXAMPLE_VERDICT + "**") < summary.indexOf("### What if"));
  page.click("save-csv");
  const lines = page.downloads[0].text.split("\r\n");
  assert.ok(lines.includes('"Slippage what-if, with pipeline pushed out",Expected landing,698440,,,,,,,,'));
  assert.ok(lines.includes('"Slippage what-if, as it stands",Expected landing,778050,,,,,,,,'));
  assert.ok(lines.includes("Next period,Starting pipeline,225000,,,,,,,,"));
  assert.ok(lines.includes("Next period stage,Discovery,,3,117000,,10,11700,,,"));
  // Every row still has the same eleven columns.
  assert.ok(lines[0].endsWith("Coverage,Expected gap"));
});

test("clearing empties the what-if fields, and removing the deals keeps the typed percent", () => {
  const page = openPage();
  page.click("load-example");
  page.typeIn("stage-slip-0", "90");
  page.click("remove-deals");
  assert.equal(page.get("slip").value, "20");
  assert.equal(page.get("slip-results").hidden, false);
  assert.equal(page.get("slip-stage-wrap").hidden, true);
  page.click("load-example");
  // A stage percent typed for the old deals does not carry over.
  assert.equal(page.get("stage-slip-0").value, "");
  page.click("clear");
  ["slip", "periodDays", "nextTarget"].forEach((id) => assert.equal(page.get(id).value, "", id));
  page.type("target", "5");
  assert.equal(page.get("slip-results").hidden, true);
});

test("the copied link carries the push out percent, the period length and the next target, and nothing typed for a stage", () => {
  const page = openPage();
  page.click("load-example");
  page.typeIn("stage-slip-2", "77");
  page.click("copy-link");
  assert.equal(page.copied[0], SITE + EXAMPLE_LINK + EXAMPLE_NEWER);
  assert.doesNotMatch(page.copied[0], /77|Proposal|225000|31100/);
  const opened = openPage(EXAMPLE_LINK + EXAMPLE_NEWER);
  assert.equal(opened.get("slip").value, "20");
  assert.equal(opened.get("periodDays").value, "90");
  assert.equal(opened.get("nextTarget").value, "1100000");
  assert.equal(opened.get("slip-results").hidden, false);
  assert.equal(opened.text("slip-before"), "Short by $252,750. You need 29 more deals created by Feb 19, 2027.");
  assert.equal(opened.text("slip-after"), "Short by $326,200. You need 38 more deals created by Feb 19, 2027.");
  // Deals never travel, so the opened page has no next period view.
  assert.equal(opened.get("deal-results").hidden, true);
  assert.deepEqual(opened.replaced, [SITE]);
});

test("a link that only has a push out percent loads it and nothing else", () => {
  const page = openPage("#v=1&sl=35");
  assert.equal(page.get("slip").value, "35");
  assert.equal(page.get("target").value, "");
  assert.equal(page.get("results-body").hidden, true);
});

for (const [name, fragment] of [
  ["a push out percent over 100", "#v=1&t=500000&sl=250"],
  ["a push out percent that is markup", "#v=1&t=500000&sl=<img src=x onerror=alert(1)>"],
  ["the push out percent twice", "#v=1&t=500000&sl=10&sl=90"],
  ["a next target that is a script", "#v=1&t=500000&nt=<script>alert(1)</script>"],
  ["a period length with an exponent", "#v=1&t=500000&pd=1e3"],
  ["a stage name smuggled in", "#v=1&t=500000&sl=20&stage=Proposal"],
]) {
  test(`a link with ${name} changes nothing on the page`, () => {
    const page = openPage(fragment);
    ["target", "slip", "periodDays", "nextTarget"].forEach((id) => assert.equal(page.get(id).value, "", id));
    assert.equal(page.get("results-body").hidden, true);
    assert.deepEqual(page.replaced, []);
    page.made.forEach((node) => {
      assert.ok(!node.text.includes("onerror") && !node.text.includes("alert("));
      assert.ok(!String(node.value).includes("onerror") && !String(node.value).includes("alert("));
    });
  });
}

test("hostile stage names in the what-if and the next period only ever land as plain text", () => {
  const page = openPage();
  typeQuick(page);
  page.type("slip", "20");
  page.type("periodDays", "90");
  page.type("nextTarget", "400000");
  page.choose(
    "Amount,Stage,Owner,Close date\n" +
      '100000,"' + HOSTILE.replace(/"/g, '""') + '",Avery,2027-03-01\n' +
      '70000,"' + HOSTILE.replace(/"/g, '""') + '",Avery,2027-04-20\n' +
      "50000,__proto__,constructor,2027-05-02\n"
  );
  assert.equal(page.get("slip-stage-rows").children[0].children[0].textContent, HOSTILE);
  assert.equal(page.get("next-stage-rows").children[0].children[0].textContent, HOSTILE);
  assert.equal(page.get("next-stage-rows").children[1].children[0].textContent, "__proto__");
  assert.equal(rowTexts(page, "next-rows")[2][1], "$120,000 in 2 deals");
  // The label of the stage's push out field is plain text too, and its id is a position.
  const labels = page.made.filter((node) => node.tagName === "label" && node.text.startsWith("Percent expected to push out for the stage "));
  assert.equal(labels.length, 2);
  labels.forEach((label) => assert.match(label.attributes.for, /^stage-slip-\d+$/));
  page.made.forEach((node) => {
    Object.keys(node.attributes).forEach((key) => {
      assert.ok(!node.attributes[key].includes("bad.example"), key);
      assert.ok(!/onerror|onload/.test(node.attributes[key]), key);
    });
    assert.ok(node.id === undefined || /^[a-zA-Z0-9-]+$/.test(node.id), String(node.id));
    assert.ok(!["script", "img", "iframe", "object", "embed", "style", "link"].includes(node.tagName), node.tagName);
  });
  page.click("copy-summary");
  const summary = page.copied[0];
  const escaped = '=HYPERLINK("http\\://bad.example")&lt;img onerror=a()&gt;\\[x\\](y)';
  assert.ok(summary.includes("| " + escaped + " | $100,000 | $20,000 (20%) | $80,000 | $20,000 |"));
  assert.ok(summary.includes("| " + escaped + " | 1 | $70,000 | 25% | $17,500 |"));
  assert.ok(summary.includes("| \\_\\_proto\\_\\_ | 1 | $50,000 | 25% | $12,500 |"));
  assert.doesNotMatch(summary, /<img|<svg/);
  page.click("save-csv");
  const lines = page.downloads[0].text.split("\r\n");
  assert.equal(lines.filter((line) => line.startsWith('Next period stage,"\'=HYPERLINK(""http://bad.example"")')).length, 1);
  assert.equal(lines.filter((line) => line.startsWith('Slippage percent by stage,"\'=HYPERLINK(""http://bad.example"")')).length, 1);
  assert.equal(lines.filter((line) => line.startsWith('"Slippage by stage, amount pushed out","\'=HYPERLINK(""http://bad.example"")')).length, 1);
  lines.forEach((line) => assert.doesNotMatch(line, /(^|,)"?[=+@]/, line));
  page.click("copy-link");
  assert.equal(page.copied[1], SITE + "#v=1&cur=USD&on=2027-02-15&t=1000000&c=380000&o=220000&w=25&s=40&d=44&a=25000&sl=20&pd=90&nt=400000");
  assert.equal({}.polluted, undefined);
});

test("the page says whose number the push out percent is, and that it is not a benchmark", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /The percent is your own assumption, not a benchmark\./);
  assert.match(flat, /Neither is a push out percent typed for one stage\./);
  assert.match(read("report.js"), /It is a what-if, not a measured rate/);
});

test("the what-if and the next period are worked out in the open, on the page and in the README", () => {
  for (const text of [html.replace(/\s+/g, " "), readme]) {
    assert.match(text, /Slippage what-if/);
    assert.match(text, /usable pipeline x \(1 - the push out percent\)/);
    assert.match(text, /starting pipeline \/ the next period's target/);
  }
});

test("the README's what-if and next period figures match a real run of the page", () => {
  const page = openPage();
  page.click("load-example");
  assert.ok(readme.includes("| The short answer | " + page.text("slip-before") + " | " + page.text("slip-after") + " |"));
  rowTexts(page, "slip-rows").concat(rowTexts(page, "slip-stage-rows"), rowTexts(page, "next-rows"), rowTexts(page, "next-stage-rows")).forEach((cells) => {
    assert.ok(readme.includes("| " + cells.join(" | ") + " |"), cells.join(" | "));
  });
  assert.ok(readme.includes("> " + page.text("next-note")));
});

// Grouping by any column of the deals file.
test("the example groups its deals by the made-up Segment column, with made-up figures for three of the four groups", () => {
  const page = openPage();
  page.click("load-example");
  assert.equal(page.get("col-group").value, "6");
  assert.equal(page.get("group-results").hidden, false);
  assert.equal(page.text("groups-title"), "By Segment");
  assert.equal(page.text("group-heading"), "Segment");
  assert.deepEqual(page.get("group-rows").children.map((row) => row.textContent), [
    "Enterprise11$559,000$207,450Amount still to close for Enterprise1.9x$92,550",
    "Mid-market15$460,000$140,600Amount still to close for Mid-market2.1x$79,400",
    "Small business11$194,000$42,250Amount still to close for Small business1.9x$57,750",
    "(unassigned)3$31,000$7,750Amount still to close for (unassigned)",
  ]);
  assert.deepEqual([0, 1, 2, 3].map((i) => page.get("group-target-" + i).value), ["300000", "220000", "100000", ""]);
  assert.equal(
    page.text("groups-note"),
    "You typed $620,000 for 3 groups. That adds up to the $620,000 still to close. The 1 group with no figure shows no coverage and no gap, because the gap is never split between groups."
  );
  // Grouping changes nothing above it.
  assert.equal(page.text("verdict"), EXAMPLE_VERDICT);
  assert.equal(page.get("owner-rows").children[0].textContent, "Priya10$321,000$105,400Amount still to close for Priya2.1x$49,600");
});

test("a group has no coverage and no gap until its own figure is typed, and a bad figure counts as none", () => {
  const page = openPage();
  page.click("load-example");
  page.typeIn("group-target-3", "20,000");
  assert.equal(page.get("group-rows").children[3].textContent, "(unassigned)3$31,000$7,750Amount still to close for (unassigned)1.6x$12,250");
  assert.equal(page.text("groups-note"), "You typed $640,000 for 4 groups. That is $20,000 more than the $620,000 still to close. Check the figures.");
  page.typeIn("group-target-3", "<b>lots</b>");
  assert.equal(page.get("group-rows").children[3].textContent, "(unassigned)3$31,000$7,750Amount still to close for (unassigned)");
  page.typeIn("group-target-0", "");
  assert.equal(page.get("group-rows").children[0].textContent, "Enterprise11$559,000$207,450Amount still to close for Enterprise");
  assert.equal(
    page.text("groups-note"),
    "You typed $320,000 for 2 groups. That leaves $300,000 of the $620,000 still to close with no group. The 2 groups with no figure show no coverage and no gap, because the gap is never split between groups."
  );
  // Nothing typed for a group moves the short answer or the owners.
  assert.equal(page.text("verdict"), EXAMPLE_VERDICT);
});

test("any column can be the grouping, picking none hides the table, and the stage rates typed are kept", () => {
  const page = openPage();
  page.click("load-example");
  page.pick("col-group", "1");
  assert.equal(page.text("groups-title"), "By Owner");
  assert.deepEqual(page.get("group-rows").children.map((row) => row.children[0].textContent), ["Priya", "Avery", "Mateo", "Jordan"]);
  // The figures typed for the segments are gone, and no group has a share.
  assert.deepEqual([0, 1, 2, 3].map((i) => page.get("group-target-" + i).value), ["", "", "", ""]);
  assert.match(page.text("groups-note"), /^Usable and weighted pipeline for each value in the column Owner\. The \$620,000 still to close is not split between them/);
  // The same deals by owner give the same pipeline figures as the owner table.
  const owners = new Map(page.get("owner-rows").children.map((row) => [row.children[0].textContent, row.children.slice(1, 4).map((cell) => cell.textContent)]));
  page.get("group-rows").children.forEach((row) => assert.deepEqual(row.children.slice(1, 4).map((cell) => cell.textContent), owners.get(row.children[0].textContent)));
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => page.get("stage-rate-" + i).value), ["10", "15", "25", "45", "70"]);
  assert.equal(page.text("verdict"), EXAMPLE_VERDICT);
  page.pick("col-group", "0");
  assert.equal(page.get("group-rows").children.length, 40);
  page.pick("col-group", "-1");
  assert.equal(page.get("group-results").hidden, true);
  assert.equal(page.text("verdict"), EXAMPLE_VERDICT);
});

test("a file with no column that looks like a grouping shows no group table until one is picked", () => {
  const page = openPage();
  typeQuick(page);
  page.choose("Amount,Stage,Notes\n100000,Proposal,north\n50000,Proposal,\n25000,Discovery,north\n");
  assert.equal(page.get("col-group").value, "-1");
  assert.equal(page.get("group-results").hidden, true);
  page.pick("col-group", "2");
  assert.equal(page.get("group-results").hidden, false);
  assert.equal(page.text("groups-title"), "By Notes");
  assert.deepEqual(page.get("group-rows").children.map((row) => row.textContent), [
    "north2$125,000$31,250Amount still to close for north",
    "(unassigned)1$50,000$12,500Amount still to close for (unassigned)",
  ]);
  page.click("remove-deals");
  assert.equal(page.get("deal-results").hidden, true);
});

test("the group table is in the Markdown summary and the CSV download, and never in the link", () => {
  const page = openPage();
  page.click("load-example");
  page.click("copy-summary");
  assert.match(page.copied[0], /### By Segment\n\nYou typed \$620,000 for 3 groups\./);
  assert.match(page.copied[0], /\| Enterprise \| 11 \| \$559,000 \| \$207,450 \| \$300,000 \| 1\.9x \| \$92,550 \|/);
  page.click("save-csv");
  const lines = page.downloads[0].text.split("\r\n");
  assert.ok(lines.includes("Group by,Column,Segment,,,,,,,,"));
  assert.ok(lines.includes("Group,Enterprise,,11,619000,559000,,207450,300000,1.86,92550"));
  assert.ok(lines.includes("Group,(unassigned),,3,81000,31000,,7750,,,"));
  page.click("copy-link");
  assert.equal(page.copied[1], SITE + EXAMPLE_LINK + EXAMPLE_NEWER);
  assert.doesNotMatch(page.copied[1], /Segment|Enterprise|300000|group/i);
});

test("a link made before grouping existed opens to the same answer, with no group table", () => {
  const page = openPage(EXAMPLE_LINK);
  assert.equal(page.text("verdict"), "Short by $252,750. You need 29 more deals created by Feb 19, 2027.");
  assert.equal(page.get("deal-results").hidden, true);
  assert.equal(page.get("group-results").hidden, true);
  assert.equal(page.get("group-rows").children.length, 0);
});

test("a hostile column name and hostile group names only ever land as plain text", () => {
  const page = openPage();
  typeQuick(page);
  const header = '<svg onload=alert(2)>';
  page.choose('Amount,Stage,"' + header + '"\n100000,Proposal,"' + HOSTILE.replace(/"/g, '""') + '"\n50000,Proposal,__proto__\n1,Proposal,constructor\n');
  page.pick("col-group", "2");
  assert.equal(page.text("groups-title"), "By " + header);
  assert.equal(page.text("group-heading"), header);
  assert.equal(page.get("group-rows").children[0].children[0].textContent, HOSTILE);
  assert.deepEqual(page.get("group-rows").children.map((row) => row.children[0].textContent).slice(1), ["__proto__", "constructor"]);
  page.typeIn("group-target-1", "1000");
  assert.equal(page.get("group-rows").children[1].textContent, "__proto__1$50,000$12,500Amount still to close for __proto__50.0x$0");
  page.made.forEach((node) => {
    Object.keys(node.attributes).forEach((key) => {
      assert.ok(!node.attributes[key].includes("bad.example"), key);
      assert.ok(!/onerror|onload/.test(node.attributes[key]), key);
    });
    assert.ok(node.id === undefined || /^[a-zA-Z0-9-]+$/.test(node.id), String(node.id));
    assert.ok(!["script", "img", "iframe", "object", "embed", "style", "link"].includes(node.tagName), node.tagName);
  });
  page.click("copy-summary");
  assert.match(page.copied[0], /### By &lt;svg onload=alert\(2\)&gt;\n/);
  assert.doesNotMatch(page.copied[0], /<img|<svg/);
  page.click("save-csv");
  const lines = page.downloads[0].text.split("\r\n");
  assert.equal(lines.filter((line) => line.startsWith('Group,"\'=HYPERLINK(""http://bad.example"")')).length, 1);
  lines.forEach((line) => assert.doesNotMatch(line, /(^|,)"?[=+@]/, line));
  assert.equal({}.polluted, undefined);
});

test("the page says that the gap is not split between groups, in the open and in the README", () => {
  for (const text of [html.replace(/\s+/g, " "), readme.replace(/\s+/g, " ")]) {
    assert.match(text, /The gap is not split between groups, because nothing in the file says how your target divides\./);
    assert.match(text, /\(unassigned\)/);
  }
  assert.match(html.replace(/\s+/g, " "), /Group names and group figures stay out of it too\./);
});

// Coverage needed, worked backwards from the person's own win rate.
const headTexts = (page) => page.get("needed-head").children.map((cell) => cell.textContent);

test("the worked backwards table is hidden until there is a target and a win rate, and then shows the arithmetic", () => {
  const page = openPage();
  assert.equal(page.get("needed-wrap").hidden, true);
  assert.equal(page.text("needed-note"), "");
  page.type("target", "1000000");
  page.type("closed", "380000");
  assert.equal(page.get("needed-wrap").hidden, true);
  assert.equal(page.text("needed-note"), "Type a win rate to see how much open pipeline the gap takes.");
  typeQuick(page);
  assert.equal(page.get("needed-wrap").hidden, false);
  assert.deepEqual(headTexts(page), ["Measure", "From your overall win rate"]);
  page.get("needed-head").children.forEach((cell) => assert.equal(cell.attributes.scope, "col"));
  assert.deepEqual(rowTexts(page, "needed-rows"), [
    ["Gap to target (target - closed won)", "$1,000,000 - $380,000 = $620,000"],
    ["Win rate used", "25%, your overall win rate"],
    ["Open pipeline needed (gap / win rate)", "$620,000 / 0.25 = $2,480,000"],
    ["Coverage needed (pipeline needed / gap)", "$2,480,000 / $620,000 = 4.0x"],
    ["Pipeline you have (open)", "$1,200,000, which is 1.9x the gap"],
    ["Pipeline short of what is needed (needed - have)", "$2,480,000 - $1,200,000 = $1,280,000 short"],
  ]);
  assert.equal(page.text("card-need"), "4.0x");
  page.type("closed", "1200000");
  assert.equal(page.get("needed-wrap").hidden, true);
  assert.equal(page.text("needed-note"), "The target is met, so no more open pipeline is needed.");
});

test("the example works the pipeline needed from the overall rate and from the stage rates, side by side", () => {
  const page = openPage();
  page.click("load-example");
  assert.deepEqual(headTexts(page), ["Measure", "From your overall win rate", "From your stage win rates"]);
  const rows = rowTexts(page, "needed-rows");
  assert.equal(rows.length, 6);
  assert.deepEqual(rows[2], ["Open pipeline needed (gap / win rate)", "$620,000 / 0.25 = $2,480,000", "$620,000 x $1,244,000 / $398,050 = $1,937,646"]);
  assert.deepEqual(rows[3], ["Coverage needed (pipeline needed / gap)", "$2,480,000 / $620,000 = 4.0x", "$1,937,646 / $620,000 = 3.1x"]);
  assert.match(page.text("needed-note"), /It assumes more pipeline would sit in the same mix of stages\./);
  // The short answer and the four figures are the ones from before.
  assert.equal(page.text("verdict"), EXAMPLE_VERDICT);
  assert.equal(page.text("card-need"), "4.0x");
  // With every stage rate cleared, only the overall column is left.
  [0, 1, 2, 3, 4].forEach((i) => page.typeIn("stage-rate-" + i, ""));
  assert.deepEqual(headTexts(page), ["Measure", "From your overall win rate"]);
  assert.match(page.text("needed-note"), /Type a win rate for a stage to see the same figures worked from your stage rates\.$/);
  page.typeIn("stage-rate-4", "70");
  assert.equal(headTexts(page).length, 3);
});

test("a link made before this table existed opens to the same answer, with the table worked from its numbers", () => {
  const page = openPage(EXAMPLE_LINK);
  assert.equal(page.text("verdict"), "Short by $252,750. You need 29 more deals created by Feb 19, 2027.");
  assert.equal(page.text("card-gap"), "$620,000");
  assert.equal(page.text("card-have"), "2.4x");
  assert.equal(page.text("card-need"), "4.0x");
  assert.equal(page.text("card-landing"), "$747,250");
  assert.equal(page.get("measure-rows").children.length, 13);
  assert.deepEqual(headTexts(page), ["Measure", "From your overall win rate"]);
  assert.deepEqual(rowTexts(page, "needed-rows")[5], ["Pipeline short of what is needed (needed - have)", "$2,480,000 - $1,469,000 = $1,011,000 short"]);
  const newer = openPage(EXAMPLE_LINK + EXAMPLE_NEWER);
  assert.equal(newer.text("verdict"), "Short by $252,750. You need 29 more deals created by Feb 19, 2027.");
  assert.equal(newer.text("slip-after"), "Short by $326,200. You need 38 more deals created by Feb 19, 2027.");
});

test("a win rate far below one percent is written out on the page, never as zero", () => {
  const page = openPage();
  typeQuick(page);
  page.type("winRate", "0.04");
  assert.match(page.text("coverage-note"), /^The coverage you need is 1 divided by your win rate: 1 \/ 0\.0004 = 2500\.0x\./);
  assert.equal(rowTexts(page, "needed-rows")[1][1], "0.04%, your overall win rate");
  assert.equal(page.text("card-need"), "2500.0x");
});

test("the worked backwards table is in the Markdown summary and the CSV download", () => {
  const page = openPage();
  page.click("load-example");
  page.click("copy-summary");
  assert.match(page.copied[0], /### Coverage needed, worked backwards\n\nWorked backwards from your own numbers/);
  assert.match(page.copied[0], /\| Open pipeline needed \(gap \/ win rate\) \| \$620,000 \/ 0\.25 = \$2,480,000 \| \$620,000 x \$1,244,000 \/ \$398,050 = \$1,937,646 \|/);
  page.click("save-csv");
  const lines = page.downloads[0].text.split("\r\n");
  assert.ok(lines.includes("\"Coverage needed, from your overall win rate\",Open pipeline needed (gap / win rate),2480000,,,,,,,,"));
  assert.ok(lines.includes("\"Coverage needed, from your stage win rates\",Open pipeline needed (gap / win rate),1937646.02,,,,,,,,"));
});

test("the pipeline needed is worked out in the open, with no rule of thumb offered as an answer", () => {
  for (const text of [html.replace(/\s+/g, " "), readme.replace(/\s+/g, " ")]) {
    assert.match(text, /gap to target \/ win rate/);
    assert.match(text, /weighted pipeline \/ usable pipeline/);
    assert.match(text, /same mix of stages/);
  }
  // The one multiple named anywhere is "3x", and only to say when it is wrong.
  for (const name of ["index.html", "README.md", "report.js", "app.js", "coverage.js"]) {
    const multiples = read(name).match(/(^|[^.\d\w])\d+x\b/g) || [];
    multiples.forEach((found) => assert.match(found, /3x$/, name + ": " + found));
  }
});

test("the README's worked backwards and group figures match a real run of the page", () => {
  const page = openPage();
  page.click("load-example");
  assert.ok(readme.includes("| " + headTexts(page).join(" | ") + " |"));
  rowTexts(page, "needed-rows").forEach((cells) => assert.ok(readme.includes("| " + cells.join(" | ") + " |"), cells.join(" | ")));
  page.click("copy-summary");
  const summary = page.copied[0];
  const groups = summary.slice(summary.indexOf("### By Segment"), summary.indexOf("### Usable pipeline by close month")).trim().split("\n").filter((line) => line.startsWith("| ") && !line.startsWith("| ---"));
  assert.equal(groups.length, 5);
  groups.forEach((line) => assert.ok(readme.includes(line), line));
  assert.ok(readme.includes("> " + page.text("groups-note")));
});

// The three newer views: usable pipeline by close month, deal aging, and
// what changed since an earlier file of the same deals.
const checksum = (text) => {
  let sum = 5381;
  for (let i = 0; i < text.length; i++) sum = ((sum * 33) ^ text.charCodeAt(i)) >>> 0;
  return sum;
};
const NEWER_HEADING = "\n### Usable pipeline by close month\n";
const SMALL_NOW = "Deal ID,Stage,Amount,Close date,Created date\nD-1,Proposal,100000,2027-03-10,2026-12-01\nD-2,Discovery,50000,2027-03-20,2027-02-01\nD-3,Proposal,70000,2027-04-20,2027-01-10\n";
const SMALL_EARLIER = "Deal ID,Stage,Amount,Close date,Created date\nD-1,Discovery,80000,2027-02-24,2026-12-01\nD-3,Proposal,70000,2027-03-20,2027-01-10\nD-9,Proposal,40000,2027-03-01,2026-11-01\n";

test("what an earlier version wrote for the same inputs is still written, character for character, before anything newer", () => {
  // The lengths and checksums are of the summary and the CSV made by the
  // version before these views existed, for the quick numbers and the example.
  const quick = openPage();
  typeQuick(quick);
  quick.click("copy-summary");
  quick.click("save-csv");
  assert.deepEqual([quick.copied[0].length, checksum(quick.copied[0])], [1815, 1885217870]);
  assert.deepEqual([quick.downloads[0].text.length, checksum(quick.downloads[0].text.slice(1))], [1640, 2094566083]);

  const page = openPage();
  page.click("load-example");
  page.click("copy-summary");
  page.click("save-csv");
  const older = page.copied[0].slice(0, page.copied[0].indexOf(NEWER_HEADING));
  assert.deepEqual([older.length, checksum(older)], [6473, 3443510531]);
  const csv = page.downloads[0].text.slice(1);
  const olderCsv = csv.slice(0, csv.indexOf("\r\nClose month split,"));
  assert.deepEqual([olderCsv.length, checksum(olderCsv)], [6304, 1014783731]);
  assert.equal(csv.split("\r\n")[0], "Section,Item,Value,Deals,Open pipeline,Usable pipeline,Win rate %,Weighted,Still to close,Coverage,Expected gap");
});

test("a link made by an earlier version opens to the same figures, with none of the newer views", () => {
  const page = openPage(EXAMPLE_LINK + EXAMPLE_NEWER);
  assert.equal(page.text("verdict"), "Short by $252,750. You need 29 more deals created by Feb 19, 2027.");
  assert.equal(page.text("card-landing"), "$747,250");
  assert.equal(page.get("deal-results").hidden, true);
  assert.equal(page.get("compare-results").hidden, true);
  assert.equal(page.get("agingDays").value, "");
  assert.equal(page.get("earlierClosed").value, "");
  page.click("copy-summary");
  assert.doesNotMatch(page.copied[0], /close month|Deal aging|earlier file/);
});

test("the example shows usable pipeline by close month against its made-up month figures", () => {
  const page = openPage();
  page.click("load-example");
  assert.equal(page.get("months-wrap").hidden, false);
  assert.deepEqual(rowTexts(page, "month-rows").map((cells) => cells.join(" | ")), [
    "Close date has passed | 3 | $69,000 | $15,350 |  |  | ",
    "Feb 2027 (Feb 15 to Feb 28) | 3 | $113,000 | $79,100 | Amount still to close in Feb 2027 (Feb 15 to Feb 28) | 0.8x | $70,900",
    "Mar 2027 | 27 | $1,031,000 | $295,850 | Amount still to close in Mar 2027 | 2.2x | $174,150",
    "No close date | 1 | $31,000 | $7,750 |  |  | ",
  ]);
  assert.deepEqual([page.get("month-target-1").value, page.get("month-target-2").value], ["150000", "470000"]);
  assert.match(page.text("months-note"), /You typed \$620,000 for 2 months\. That adds up to the \$620,000 still to close\.$/);
  // The month rows add up to usable pipeline.
  assert.equal(69000 + 113000 + 1031000 + 31000, 1244000);
});

test("a month has no coverage until its own figure is typed, a bad figure counts as none, and nothing is split", () => {
  const page = openPage();
  typeQuick(page);
  page.choose(Sample.CSV);
  assert.deepEqual(rowTexts(page, "month-rows").map((cells) => cells.slice(5).join("|")), ["|", "|", "|", "|"]);
  assert.match(page.text("months-note"), /The \$620,000 still to close is not split between the months/);
  page.typeIn("month-target-2", "500000");
  assert.deepEqual(rowTexts(page, "month-rows")[2].slice(5), ["2.1x", "$242,250"]);
  assert.deepEqual(rowTexts(page, "month-rows")[1].slice(5), ["", ""]);
  assert.match(page.text("months-note"), /You typed \$500,000 for 1 month\. That leaves \$120,000 of the \$620,000 still to close with no month\./);
  for (const bad of ["abc", "-5", "<script>", "99999999999999"]) {
    page.typeIn("month-target-2", bad);
    assert.deepEqual(rowTexts(page, "month-rows")[2].slice(5), ["", ""], bad);
  }
  // The figure typed for a month is kept when the months are drawn again.
  page.typeIn("month-target-2", "500000");
  page.type("daysLeft", "80");
  assert.equal(rowTexts(page, "month-rows").length, 6);
  assert.equal(page.get("month-target-2").value, "500000");
  page.type("daysLeft", "");
  assert.equal(page.get("months-wrap").hidden, true);
  assert.equal(page.text("months-note"), "Type the days left in the period to see usable pipeline by close month.");
  page.type("daysLeft", "3000");
  assert.equal(page.get("months-wrap").hidden, true);
  assert.match(page.text("months-note"), /more than 24 months/);
});

test("the example shows days open by stage and deal by deal, against its own cycle length", () => {
  const page = openPage();
  page.click("load-example");
  assert.match(page.text("aging-note"), /^Days open is the as of date, Feb 15, 2027, less the created date\. The 40 deals with a created date have been open 52 days on average, and 112 days at most\. 21 deals worth \$890,000 have been open longer than 40 days, your average sales cycle\./);
  assert.deepEqual(rowTexts(page, "aging-stage-rows")[3], ["Negotiation", "7", "82", "98", "7", "$304,000"]);
  assert.equal(rowTexts(page, "aging-deal-rows").length, 25);
  assert.deepEqual(rowTexts(page, "aging-deal-rows")[0], ["31", "Example deal 30", "Contract sent", "Priya", "$37,000", "Oct 26, 2026", "112", "Yes"]);
  assert.equal(page.text("aging-more"), "The 25 deals open longest are listed. 15 more deals are counted above and not listed.");
});

test("the aging threshold is the cycle length or the number typed, follows the as of date, and a bad number falls back with a message", () => {
  const page = openPage();
  page.click("load-example");
  page.typeIn("agingDays", "100");
  assert.match(page.text("aging-note"), /4 deals worth \$159,000 have been open longer than 100 days, the number of days you typed\./);
  for (const bad of ["abc", "-5", "<script>alert(1)</script>", "5000"]) {
    page.typeIn("agingDays", bad);
    assert.equal(page.get("agingDays-error").hidden, false, bad);
    assert.match(page.text("aging-note"), /longer than 40 days, your average sales cycle\./, bad);
  }
  page.typeIn("agingDays", "");
  assert.equal(page.get("agingDays-error").hidden, true);
  page.type("cycleDays", "");
  assert.match(page.text("aging-note"), /Type an average sales cycle, or a number of days for this table/);
  assert.doesNotMatch(page.text("aging-note"), /longer than \d/);
  page.type("cycleDays", "40");
  page.type("asOf", "2027-02-25");
  assert.match(page.text("aging-note"), /open 62 days on average, and 122 days at most/);
  // With no created date column there is nothing to age.
  page.pick("col-created", "-1");
  assert.equal(page.get("aging-wrap").hidden, true);
  assert.equal(page.text("aging-note"), "Pick a created date column to see how long each deal has been open.");
  // The link never carries the aging days.
  page.pick("col-created", "5");
  page.typeIn("agingDays", "77");
  page.click("copy-link");
  assert.doesNotMatch(page.copied[0], /77/);
});

test("the example compares its deals with the made-up earlier file", () => {
  const page = openPage();
  page.click("load-example");
  assert.equal(page.text("earlier-status"), "Read 37 open deals from 37 rows of the earlier file. The earlier file is made up too.");
  assert.equal(page.get("earlierClosed").value, "310000");
  assert.equal(page.get("compare-results").hidden, false);
  assert.equal(page.text("compare-note"), "Deals are matched by the column Deal. The earlier file has 37 open deals and the file loaded now has 40. 34 deals are in both. A stage counts as further along when the win rate typed for it is higher.");
  assert.deepEqual(rowTexts(page, "compare-total-rows").map((cells) => cells.join(" | ")), [
    "Open deals | 37 | 40 | +3",
    "Open pipeline | $1,345,000 | $1,469,000 | +$124,000",
    "Cannot close in time | $0 | $225,000 | +$225,000",
    "Usable pipeline | $1,345,000 | $1,244,000 | -$101,000",
    "Weighted pipeline (by stage) | $402,950 | $398,050 | -$4,900",
    "Gap to target | $690,000 | $620,000 | -$70,000",
    "Coverage you have (usable pipeline / gap) | 1.9x | 2.0x | +0.1x",
  ]);
  assert.deepEqual(rowTexts(page, "compare-kind-rows").map((cells) => cells.slice(0, 3).join(" | ")), [
    "Added: in the file now, not in the earlier one | 6 | $212,000",
    "Removed: in the earlier file, not in the file now | 3 | $85,000",
    "Amount went up | 2 | +$12,000",
    "Amount went down | 2 | -$15,000",
    "Stage moved forward | 5 | $207,000",
    "Stage moved back | 2 | $58,000",
    "Close date pushed out | 5 | $186,000",
    "Close date pulled in | 1 | $36,000",
  ]);
  assert.equal(rowTexts(page, "compare-kind-rows")[6][3], "By 17 days on average, and 28 days at most");
  assert.equal(rowTexts(page, "compare-deal-rows").length, 26);
  assert.deepEqual(rowTexts(page, "compare-deal-rows")[22], ["Example deal 27", "$32,000", "Close date pushed out by 28 days", "Mar 18, 2027", "Apr 15, 2027"]);
  // The short answer and the older figures do not move.
  assert.equal(page.text("verdict"), EXAMPLE_VERDICT);
  assert.equal(page.text("card-landing"), "$778,050");
});

test("two small files are compared by the ID column picked, and closed won for the earlier file changes only its own gap", () => {
  const page = openPage();
  typeQuick(page);
  page.choose(SMALL_NOW);
  assert.equal(page.get("col-id").value, "0");
  assert.equal(page.get("compare-results").hidden, true);
  page.chooseEarlier(SMALL_EARLIER);
  assert.equal(page.text("earlier-status"), "Read 3 open deals from 3 rows of the earlier file.");
  assert.deepEqual(rowTexts(page, "compare-kind-rows").map((cells) => cells.slice(0, 3).join(" | ")), [
    "Added: in the file now, not in the earlier one | 1 | $50,000",
    "Removed: in the earlier file, not in the file now | 1 | $40,000",
    "Amount went up | 1 | +$20,000",
    "Amount went down | 0 | $0",
    "Stage moved forward | 0 | $0",
    "Stage moved back | 0 | $0",
    "Stage changed, direction not known | 1 | $100,000",
    "Close date pushed out | 2 | $170,000",
    "Close date pulled in | 0 | $0",
  ]);
  assert.match(page.text("compare-note"), /Type a win rate for each stage to see which stage moves are forward and which are back\./);
  assert.deepEqual(rowTexts(page, "compare-total-rows")[3], ["Usable pipeline", "$190,000", "$150,000", "-$40,000"]);
  assert.deepEqual(rowTexts(page, "compare-total-rows")[5], ["Gap to target", "$620,000", "$620,000", "No change"]);
  assert.deepEqual(rowTexts(page, "compare-bridge-rows").map((cells) => cells[1]), ["$190,000", "+$50,000", "-$40,000", "+$20,000", "No change", "$220,000"]);
  // Stage rates give the move a direction.
  page.typeIn("stage-rate-0", "30");
  page.typeIn("stage-rate-1", "10");
  assert.deepEqual(rowTexts(page, "compare-kind-rows")[4].slice(0, 3), ["Stage moved forward", "1", "$100,000"]);
  assert.equal(rowTexts(page, "compare-kind-rows").length, 8);
  page.typeIn("earlierClosed", "300000");
  assert.deepEqual(rowTexts(page, "compare-total-rows")[5], ["Gap to target", "$700,000", "$620,000", "-$80,000"]);
  assert.match(page.text("compare-totals-note"), /from the \$300,000 closed won you typed for it\.$/);
  assert.equal(page.text("verdict"), "Short by $585,000. You need 94 more deals created by Feb 19, 2027.");
  for (const bad of ["abc", "-1", "<img src=x>"]) {
    page.typeIn("earlierClosed", bad);
    assert.equal(page.get("earlierClosed-error").hidden, false);
    assert.deepEqual(rowTexts(page, "compare-total-rows")[5][1], "$620,000");
  }
  page.click("remove-earlier");
  assert.equal(page.get("compare-results").hidden, true);
  assert.equal(page.text("earlier-status"), "");
  assert.equal(page.get("earlierClosed").value, "");
  assert.equal(page.get("deal-results").hidden, false);
});

test("the earlier file can be pasted, needs the ID column and the same headers, and says what it could not compare", () => {
  const page = openPage();
  typeQuick(page);
  page.choose(SMALL_NOW);
  page.get("earlier-paste").value = "  ";
  page.click("use-earlier-paste");
  assert.equal(page.text("earlier-error"), "Paste the earlier rows first, with the header row on top.");
  page.get("earlier-paste").value = SMALL_EARLIER.replace("Deal ID,Stage", " deal id ,Phase").replace("Created date", "Made");
  page.click("use-earlier-paste");
  assert.equal(page.get("compare-results").hidden, false);
  assert.equal(page.text("earlier-status"), "Read 3 open deals from 3 rows of the earlier file. It has no column named Stage, or Created date, so nothing is compared by that.");
  assert.match(page.text("compare-note"), /Stage moves are not shown, because one of the files has no stage column\./);
  assert.equal(rowTexts(page, "compare-kind-rows").length, 6);

  page.pick("col-id", "-1");
  assert.equal(page.text("earlier-error"), "Pick the Deal ID column above. The deals in the two files are matched by it.");
  assert.equal(page.get("compare-results").hidden, true);
  page.pick("col-id", "0");
  assert.equal(page.get("compare-results").hidden, false);

  page.chooseEarlier("Name,Amount\nx,5\n");
  assert.equal(page.text("earlier-error"), "The earlier file needs the same headers as the file loaded now. It has no column named Deal ID, or Stage, or Close date, or Created date.");
  assert.equal(page.get("compare-results").hidden, true);
  // The deals loaded now are untouched by a bad earlier file.
  assert.equal(page.text("deals-status"), "Read 3 open deals from 3 rows.");
  assert.equal(page.get("deal-results").hidden, false);
});

for (const [name, text, size, message] of [
  ["an earlier file over 5 MB", "Deal ID,Amount\nD-1,1\n", 5 * 1024 * 1024 + 1, "That file is over 5 MB. Export open deals only, with fewer columns, and try again."],
  ["earlier text over 5 MB", "Deal ID,Amount\n" + "D,1\n".repeat(1400000), 10, "That is over 5 MB. Export open deals only, with fewer columns, and try again."],
  ["an empty earlier file", "", 0, "That file is empty."],
  ["an earlier file that is not text", "PK\u0003\u0004\u0000\u0000", undefined, "That does not look like a CSV file. Export your open deals as CSV and try again."],
  ["an earlier file where no row can be read", "Deal ID,Amount\nD-1,abc\n", undefined, "No open deals could be read from the earlier file."],
]) {
  test(`${name} is refused with a plain message and leaves everything else as it was`, () => {
    const page = openPage();
    typeQuick(page);
    page.choose(SMALL_NOW);
    const before = page.text("verdict");
    page.chooseEarlier(text, size);
    assert.equal(page.text("earlier-error"), message);
    assert.equal(page.get("earlier-error").hidden, false);
    assert.equal(page.get("compare-results").hidden, true);
    assert.equal(page.text("verdict"), before);
    assert.equal(page.text("deals-error"), "");
    assert.equal(page.get("deal-results").hidden, false);
  });
}

test("duplicate and blank IDs are left out of the changes and counted, and a deal now in a closed stage says so", () => {
  const page = openPage();
  typeQuick(page);
  page.choose("Deal ID,Stage,Amount\nD-1,Proposal,100\nD-2,Proposal,200\nD-2,Proposal,300\n,Proposal,50\nD-7,Closed Won,900\n");
  page.chooseEarlier("Deal ID,Stage,Amount\nD-1,Proposal,100\nD-2,Proposal,200\nD-7,Proposal,900\nD-8,Proposal,10\n");
  assert.match(page.text("compare-note"), /1 deal is in both\. 4 rows could not be matched and are left out of the changes: 1 with no ID, and 3 with an ID that a file holds more than once\./);
  assert.deepEqual(rowTexts(page, "compare-kind-rows")[1], ["Removed: in the earlier file, not in the file now", "2", "$910", "1 deal is in a closed, won or lost stage in the file loaded now"]);
  assert.deepEqual(rowTexts(page, "compare-deal-rows"), [
    ["D-7", "$900", "Removed", "Proposal", "In the stage Closed Won, which is not open pipeline"],
    ["D-8", "$10", "Removed", "Proposal", "Not in the file"],
  ]);
  assert.deepEqual(rowTexts(page, "compare-bridge-rows").map((cells) => cells.join(" | ")), [
    "Open pipeline in the earlier file | $1,210", "Deals added | No change", "Deals removed | -$910", "Amounts that went up | No change",
    "Amounts that went down | No change", "Rows that could not be matched, net | +$350", "Open pipeline now | $650",
  ]);
});

test("the newer views are in the Markdown summary and the CSV download, and never in the link", () => {
  const page = openPage();
  page.click("load-example");
  page.click("copy-summary");
  const summary = page.copied[0];
  assert.deepEqual(summary.match(/^### .*$/gm).slice(-3), ["### Usable pipeline by close month", "### Deal aging", "### What changed since the earlier file"]);
  assert.match(summary, /\| Usable pipeline \| \$1,345,000 \| \$1,244,000 \| -\$101,000 \|/);
  page.click("save-csv");
  const lines = page.downloads[0].text.split("\r\n");
  assert.ok(lines.includes("Close month,Mar 2027,2027-03,27,,1031000,,295850,470000,2.19,174150"));
  assert.ok(lines.includes("Deal aging,Open too long,,21,890000,,,,,,"));
  assert.ok(lines.includes('Earlier file and now,"Usable pipeline, change",-101000,,,,,,,,'));
  assert.ok(lines.includes("Changes since the earlier file,Close date pushed out,186000,5,,,,,,,"));
  page.click("copy-link");
  assert.equal(page.copied[1], SITE + EXAMPLE_LINK + EXAMPLE_NEWER);
  assert.doesNotMatch(page.copied[1], /310000|150000|470000|Example|earlier/i);
});

test("clearing, removing the deals and opening a link each drop the earlier file, the month figures and the aging days", () => {
  for (const act of [(page) => page.click("clear"), (page) => page.click("remove-deals"), (page) => page.openLink(EXAMPLE_LINK)]) {
    const page = openPage();
    page.click("load-example");
    page.typeIn("agingDays", "55");
    act(page);
    assert.equal(page.get("agingDays").value, "");
    assert.equal(page.get("earlierClosed").value, "");
    assert.equal(page.text("earlier-status"), "");
    // Loading the same deals again brings none of it back.
    typeQuick(page);
    page.choose(Sample.CSV);
    assert.equal(page.get("month-rows").children.length, 4);
    assert.equal(page.get("compare-results").hidden, true);
    assert.equal(page.get("month-target-2").value, "");
    assert.match(page.text("months-note"), /is not split between the months/);
  }
});

test("hostile text in an earlier file, in deal IDs and in the ID header only ever lands as plain text", () => {
  const bad = '=HYPERLINK("http://bad.example")<img onerror=a()>[x](y)';
  const header = "<svg onload=alert(2)>";
  const now = `${header},Stage,Amount,Close date,Created date\n"${bad.replace(/"/g, '""')}",__proto__,100000,2027-03-10,2026-10-01\n@SUM(1),constructor,50000,2027-03-12,2026-12-01\n`;
  const earlier = `${header},Stage,Amount,Close date,Created date\n"${bad.replace(/"/g, '""')}","${bad.replace(/"/g, '""')}",80000,2027-03-01,2026-10-01\n-9+1,<script>x</script>,10,2027-03-01,2026-10-01\n`;
  const page = openPage();
  typeQuick(page);
  page.choose(now);
  page.pick("col-id", "0");
  page.chooseEarlier(earlier);
  assert.equal(page.get("compare-results").hidden, false);
  assert.equal(page.text("compare-note").includes("Deals are matched by the column " + header + "."), true);
  const changed = rowTexts(page, "compare-deal-rows");
  assert.deepEqual(changed.find((cells) => cells[2] === "Stage changed"), [bad, "$100,000", "Stage changed", bad, "__proto__"]);
  assert.deepEqual(changed.find((cells) => cells[2] === "Removed"), ["-9+1", "$10", "Removed", "<script>x</script>", "Not in the file"]);
  assert.equal(rowTexts(page, "aging-deal-rows")[0][1], bad);
  page.made.forEach((node) => {
    Object.keys(node.attributes).forEach((key) => {
      assert.ok(!node.attributes[key].includes("bad.example"), key);
      assert.ok(!/onerror|onload|script/.test(node.attributes[key]), key);
    });
    assert.ok(node.href === undefined || !String(node.href).includes("bad.example"));
    assert.ok(node.id === undefined || /^[a-zA-Z0-9-]+$/.test(node.id), String(node.id));
    assert.ok(!["script", "img", "iframe", "object", "embed", "style", "link"].includes(node.tagName), node.tagName);
    assert.ok(!/onerror|onload/.test(node.className));
  });
  assert.ok(page.made.every((node) => !node.text.includes(".csv") || node.text.includes("pipeline-coverage-results.csv")));

  page.click("copy-summary");
  assert.doesNotMatch(page.copied[0], /<img|<svg|<script/);
  assert.match(page.copied[0], /Deals are matched by the column &lt;svg onload=alert\(2\)&gt;\./);
  page.click("save-csv");
  const lines = page.downloads[0].text.split("\r\n");
  lines.forEach((line) => assert.doesNotMatch(line, /(^|,)"?[=+@]/, line));
  lines.forEach((line) => assert.doesNotMatch(line, /(^|,)"?-(?!\d+(\.\d+)?(,|$))/, line));
  assert.equal(lines.filter((line) => line.startsWith('Changed deal,"\'=HYPERLINK(')).length, 3);
  assert.equal(lines.filter((line) => line.startsWith("Changed deal,'-9+1,")).length, 1);
  assert.equal(lines.filter((line) => line.startsWith('Earlier file,Deals matched by the column,<svg onload=alert(2)>')).length, 1);
  page.click("copy-link");
  assert.equal(page.copied[1], SITE + "#v=1&cur=USD&on=2027-02-15&t=1000000&c=380000&o=150000&w=25&s=40&d=44&a=25000");
  assert.equal({}.polluted, undefined);
});

test("the earlier file is read by the same guarded path as the deals, and the two views it feeds use no clock and no storage", () => {
  const app = read("app.js");
  // One reader, one parser, one size check each: the earlier file adds none.
  assert.match(app, /byId\("earlier-file"\)\.addEventListener\("change", function \(event\) \{\s*var file = event\.target\.files && event\.target\.files\[0\];\s*loadFile\(file, true\);/);
  assert.match(app, /else loadText\(text, false, true\);/);
  assert.equal(app.match(/new Date\(\)/g).length, 1);
  assert.match(app, /function today\(\) \{\s*var now = new Date\(\);/);
  for (const name of ["coverage.js", "report.js", "deals.js"]) assert.doesNotMatch(read(name), /Date\.now|new Date\(\)/, name);
  // Deal IDs are kept in Maps and Sets, never as keys of a plain object.
  const coverage = read("coverage.js");
  assert.match(coverage, /var out = \{ map: new Map\(\), repeated: new Set\(\)/);
  assert.match(coverage, /var closedNow = new Map\(\);/);
  assert.doesNotMatch(coverage, /\[id\]|\[deal\.id\]|\[entry\.id\]/);
  assert.match(app, /monthTargets: new Map\(\),/);
});

test("the page says what the three newer views do and do not do, in the open and in the README", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /It is never uploaded, stored or put in a link\. <\/p> <div class="field"> <label for="earlier-file">/);
  assert.match(flat, /An earlier file, the month figures and the aging days are never in it either\./);
  for (const text of [flat, readme.replace(/\s+/g, " ")]) {
    assert.match(text, /days open = the as of date - the created date/i);
    assert.match(text, /A target is never split between months/);
    assert.match(text, /Open pipeline in the earlier file \+ added - removed \+ amounts up - amounts down = open pipeline now/i);
    assert.doesNotMatch(text, /\bstale\b/i);
  }
});

test("the README's month, aging and earlier file figures match a real run of the page", () => {
  const page = openPage();
  page.click("load-example");
  page.click("copy-summary");
  const summary = page.copied[0];
  const newer = summary.slice(summary.indexOf(NEWER_HEADING));
  const tableLines = newer.split("\n").filter((line) => line.startsWith("| ") && !line.startsWith("| ---"));
  // The aging list is long, so the README shows its first five deals.
  const agingList = tableLines.filter((line) => /^\| \d+ \| Example deal/.test(line));
  assert.equal(agingList.length, 25);
  tableLines.filter((line) => !agingList.slice(5).includes(line)).forEach((line) => assert.ok(readme.includes(line), line));
  for (const id of ["months-note", "aging-note", "compare-note", "compare-totals-note"]) assert.ok(readme.includes("> " + page.text(id)), id);
});
