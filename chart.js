// Draws the target, closed won, weighted pipeline and gap as bars, in plain
// SVG. No library. Each bar's length is a number set as an SVG attribute, and
// its name and amount are written beside it as text. Colors come from classes
// in style.css.
(function (root) {
  "use strict";

  var SVG = "http://www.w3.org/2000/svg";
  var KINDS = ["bar-target", "bar-closed", "bar-weighted", "bar-gap"];

  function el(name, attrs) {
    var node = document.createElementNS(SVG, name);
    Object.keys(attrs || {}).forEach(function (key) {
      node.setAttribute(key, attrs[key]);
    });
    return node;
  }

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // A whole number from 0 to 100, whatever was passed in.
  function clamp(percent) {
    var value = Math.round(Number(percent));
    return isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
  }

  // `rows` is the list from chartRows() in report.js: { label, value, text }.
  // The longest bar fills the width and the others are drawn to the same scale.
  function draw(container, rows) {
    while (container.firstChild) container.removeChild(container.firstChild);
    var top = 0;
    rows.forEach(function (row) {
      if (row.value !== null && row.value > top) top = row.value;
    });
    var words = [];
    rows.forEach(function (row, index) {
      var line = make("div", "bar-row");
      line.appendChild(make("span", "bar-name", row.label));
      var svg = el("svg", { class: "bar", viewBox: "0 0 100 10", preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false" });
      svg.appendChild(el("rect", { class: "bar-track", x: 0, y: 0, width: 100, height: 10 }));
      if (row.value !== null && top > 0)
        svg.appendChild(el("rect", { class: "bar-fill " + KINDS[index % KINDS.length], x: 0, y: 0, width: clamp((row.value / top) * 100), height: 10 }));
      line.appendChild(svg);
      line.appendChild(make("span", "bar-value", row.text));
      container.appendChild(line);
      words.push(row.label + ": " + row.text);
    });
    container.setAttribute("aria-label", "Bar chart. " + words.join(". ") + ". The table below has the same figures.");
  }

  var api = { draw: draw };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PipelineCoverageChart = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
